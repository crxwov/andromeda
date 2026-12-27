import express from 'express';
import {
  DIGITAL_TWIN_MODELS_17,
  DT_STATE_CLASSES,
  DT_VERIFICATION_STATUSES,
  type DigitalTwinDimensionRecord,
  type DigitalTwinModelKey,
  type DtStateClass,
  type DtVerificationStatus,
} from '../../shared/v2Types';
import { db, logAudit } from '../db';
import { sendError } from '../middleware';
import { decJson, encJson, requireSoloProfile, sha256Hex, strArr, strVal, v2Id } from './v2Helpers';

export const digitalTwinRouter = express.Router();

interface DtPayload {
  title: string;
  summary: string;
  supportingEvidence: string[];
  contradictingEvidence: string[];
  alternativeExplanations: string[];
  confidenceLevel: 'low' | 'moderate' | 'high' | 'unspecified';
  provenance: string;
  timeRange: string;
  reviewCondition: string;
}

function getSettings(profileId: string) {
  const row = db.prepare('SELECT updates_frozen, hidden_models_json, updated_at FROM dt_settings WHERE profile_id = ?').get(profileId) as
    | { updates_frozen: number; hidden_models_json: string; updated_at: string }
    | undefined;
  return {
    updatesFrozen: Boolean(row?.updates_frozen),
    hiddenModels: row ? (JSON.parse(row.hidden_models_json || '[]') as string[]) : [],
    updatedAt: row?.updated_at || null,
  };
}

function mapDimension(row: Record<string, unknown>): DigitalTwinDimensionRecord {
  const p = decJson<DtPayload>(row.payload_enc, {
    title: '',
    summary: '',
    supportingEvidence: [],
    contradictingEvidence: [],
    alternativeExplanations: [],
    confidenceLevel: 'unspecified',
    provenance: 'user_entry',
    timeRange: '',
    reviewCondition: '',
  });
  return {
    id: String(row.id),
    profileId: String(row.profile_id),
    modelKey: String(row.model_key) as DigitalTwinModelKey,
    title: p.title,
    summary: p.summary,
    stateClass: String(row.state_class) as DtStateClass,
    verificationStatus: String(row.verification_status) as DtVerificationStatus,
    confidenceLevel: (row.confidence_level as DtPayload['confidenceLevel']) || p.confidenceLevel || 'unspecified',
    isHidden: Boolean(row.is_hidden),
    version: Number(row.version || 1),
    supportingEvidence: p.supportingEvidence || [],
    contradictingEvidence: p.contradictingEvidence || [],
    alternativeExplanations: p.alternativeExplanations || [],
    provenance: p.provenance || 'user_entry',
    timeRange: p.timeRange || '',
    reviewCondition: p.reviewCondition || '',
    reviewAfter: row.review_after ? String(row.review_after) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

digitalTwinRouter.get('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const includeHidden = req.query.includeHidden === 'true';
    const settings = getSettings(profile.id);
    const rows = db
      .prepare('SELECT * FROM dt_dimensions WHERE profile_id = ? ORDER BY model_key, updated_at DESC')
      .all(profile.id) as Array<Record<string, unknown>>;
    const dimensions = rows
      .map(mapDimension)
      .filter((d) => includeHidden || (!d.isHidden && !settings.hiddenModels.includes(d.modelKey)));

    const snapshots = (
      db
        .prepare('SELECT id, label, sha256, created_at FROM dt_snapshots WHERE profile_id = ? ORDER BY created_at DESC LIMIT 20')
        .all(profile.id) as Array<Record<string, unknown>>
    ).map((s) => ({ id: String(s.id), label: String(s.label), sha256: String(s.sha256), createdAt: String(s.created_at) }));

    const nowIso = new Date().toISOString();
    const summary = {
      totalDimensions: dimensions.length,
      hypothesisCount: dimensions.filter((d) => d.verificationStatus === 'HYPOTHESIS').length,
      confirmedCount: dimensions.filter((d) => d.verificationStatus === 'USER_CONFIRMED').length,
      contradictionCount: dimensions.filter((d) => d.contradictingEvidence.length > 0).length,
      staleReviewCount: dimensions.filter((d) => Boolean(d.reviewAfter && d.reviewAfter < nowIso)).length,
    };

    res.json({
      profileId: profile.id,
      models: DIGITAL_TWIN_MODELS_17,
      stateClasses: DT_STATE_CLASSES,
      verificationStatuses: DT_VERIFICATION_STATUSES,
      settings,
      summary,
      dimensions,
      snapshots,
      disclaimer: 'Цифровой двойник — пересматриваемая модель, не диагноз и не фиксированный ярлык.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки Digital Twin.');
  }
});

digitalTwinRouter.put('/settings', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const body = req.body || {};
    const cur = getSettings(profile.id);
    const updatesFrozen = typeof body.updatesFrozen === 'boolean' ? (body.updatesFrozen ? 1 : 0) : cur.updatesFrozen ? 1 : 0;
    const hiddenModels = Array.isArray(body.hiddenModels)
      ? body.hiddenModels.filter((m: unknown) => typeof m === 'string' && DIGITAL_TWIN_MODELS_17.includes(m as DigitalTwinModelKey))
      : cur.hiddenModels;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO dt_settings (profile_id, updates_frozen, hidden_models_json, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(profile_id) DO UPDATE SET updates_frozen = excluded.updates_frozen, hidden_models_json = excluded.hidden_models_json, updated_at = excluded.updated_at
    `).run(profile.id, updatesFrozen, JSON.stringify(hiddenModels), now);
    logAudit(profile.id, 'web', 'DIGITAL_TWIN_SETTINGS_UPDATED', `frozen=${Boolean(updatesFrozen)}`);
    res.json({ updatesFrozen: Boolean(updatesFrozen), hiddenModels, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения настроек Digital Twin.');
  }
});

digitalTwinRouter.post('/dimensions', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    if (getSettings(profile.id).updatesFrozen) {
      res.status(409).json({ code: 'DIGITAL_TWIN_FROZEN', message: 'Обновления Digital Twin заморожены пользователем.' });
      return;
    }
    const b = req.body || {};
    const modelKey = strVal(b.modelKey, 64) as DigitalTwinModelKey;
    if (!DIGITAL_TWIN_MODELS_17.includes(modelKey)) {
      res.status(400).json({ code: 'INVALID_MODEL_KEY', message: 'Укажите корректную модель (1 из 17).' });
      return;
    }
    const title = strVal(b.title, 200);
    if (!title) {
      res.status(400).json({ code: 'TITLE_REQUIRED', message: 'Укажите заголовок записи модели.' });
      return;
    }
    const stateClass = DT_STATE_CLASSES.includes(b.stateClass) ? b.stateClass : 'hypothesis';
    // AI origin entries MUST default to HYPOTHESIS and can NEVER be auto-created as USER_REPORTED, USER_CONFIRMED, or PROFESSIONALLY_VERIFIED
    const requestedStatus = DT_VERIFICATION_STATUSES.includes(b.verificationStatus)
      ? b.verificationStatus
      : b.origin === 'ai'
      ? 'HYPOTHESIS'
      : 'USER_REPORTED';
    const verificationStatus: DtVerificationStatus =
      b.origin === 'ai' &&
      (requestedStatus === 'USER_REPORTED' ||
        requestedStatus === 'USER_CONFIRMED' ||
        requestedStatus === 'PROFESSIONALLY_VERIFIED')
        ? 'HYPOTHESIS'
        : requestedStatus;
    const confidence = ['low', 'moderate', 'high', 'unspecified'].includes(b.confidenceLevel) ? b.confidenceLevel : 'moderate';
    const payload: DtPayload = {
      title,
      summary: strVal(b.summary, 3000),
      supportingEvidence: strArr(b.supportingEvidence),
      contradictingEvidence: strArr(b.contradictingEvidence),
      alternativeExplanations: strArr(b.alternativeExplanations),
      confidenceLevel: confidence,
      provenance: strVal(b.provenance, 200) || (b.origin === 'ai' ? 'ai_suggestion' : 'user_reported'),
      timeRange: strVal(b.timeRange, 120),
      reviewCondition: strVal(b.reviewCondition, 300),
    };
    const id = v2Id('dt');
    const now = new Date().toISOString();
    const reviewAfter = strVal(b.reviewAfter, 40) || null;
    db.prepare(`
      INSERT INTO dt_dimensions (id, profile_id, model_key, state_class, verification_status, confidence_level, is_hidden, version, payload_enc, review_after, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?, ?)
    `).run(id, profile.id, modelKey, stateClass, verificationStatus, confidence, encJson(payload), reviewAfter, now, now);
    db.prepare(`
      INSERT INTO dt_revisions (id, dimension_id, profile_id, version, change_reason, verification_status, state_class, snapshot_enc, created_at)
      VALUES (?, ?, ?, 1, 'created', ?, ?, ?, ?)
    `).run(v2Id('dtr'), id, profile.id, verificationStatus, stateClass, encJson(payload), now);
    logAudit(profile.id, 'web', 'DIGITAL_TWIN_ITEM_CREATED', `model=${modelKey};status=${verificationStatus}`);
    const row = db.prepare('SELECT * FROM dt_dimensions WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json(mapDimension(row));
  } catch (err) {
    sendError(res, err, 'Ошибка создания записи Digital Twin.');
  }
});

digitalTwinRouter.patch('/dimensions/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    if (getSettings(profile.id).updatesFrozen && req.body?.action !== 'hide' && req.body?.action !== 'unhide') {
      res.status(409).json({ code: 'DIGITAL_TWIN_FROZEN', message: 'Обновления Digital Twin заморожены пользователем.' });
      return;
    }
    const existing = db
      .prepare('SELECT * FROM dt_dimensions WHERE id = ? AND profile_id = ?')
      .get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Запись модели не найдена.' });
      return;
    }
    const cur = mapDimension(existing);
    const b = req.body || {};
    let verificationStatus = DT_VERIFICATION_STATUSES.includes(b.verificationStatus)
      ? (b.verificationStatus as DtVerificationStatus)
      : cur.verificationStatus;
    let stateClass = DT_STATE_CLASSES.includes(b.stateClass) ? (b.stateClass as DtStateClass) : cur.stateClass;
    let isHidden = typeof b.isHidden === 'boolean' ? b.isHidden : cur.isHidden;
    if (b.action === 'confirm') verificationStatus = 'USER_CONFIRMED';
    if (b.action === 'reject') {
      verificationStatus = 'HYPOTHESIS';
      stateClass = 'outdated_assumption';
    }
    if (b.action === 'hide') isHidden = true;
    if (b.action === 'unhide') isHidden = false;
    // AI origin may NEVER self-promote a hypothesis to USER_CONFIRMED or PROFESSIONALLY_VERIFIED
    if (
      b.origin === 'ai' &&
      (verificationStatus === 'USER_CONFIRMED' || verificationStatus === 'PROFESSIONALLY_VERIFIED')
    ) {
      verificationStatus = cur.verificationStatus === 'USER_CONFIRMED' || cur.verificationStatus === 'PROFESSIONALLY_VERIFIED'
        ? cur.verificationStatus
        : 'HYPOTHESIS';
    }

    const confidence = ['low', 'moderate', 'high', 'unspecified'].includes(b.confidenceLevel)
      ? b.confidenceLevel
      : cur.confidenceLevel;
    const payload: DtPayload = {
      title: strVal(b.title, 200) || cur.title,
      summary: typeof b.summary === 'string' ? strVal(b.summary, 3000) : cur.summary,
      supportingEvidence: b.supportingEvidence !== undefined ? strArr(b.supportingEvidence) : cur.supportingEvidence,
      contradictingEvidence: b.contradictingEvidence !== undefined ? strArr(b.contradictingEvidence) : cur.contradictingEvidence,
      alternativeExplanations: b.alternativeExplanations !== undefined ? strArr(b.alternativeExplanations) : cur.alternativeExplanations,
      confidenceLevel: confidence,
      provenance: strVal(b.provenance, 200) || cur.provenance,
      timeRange: typeof b.timeRange === 'string' ? strVal(b.timeRange, 120) : cur.timeRange,
      reviewCondition: typeof b.reviewCondition === 'string' ? strVal(b.reviewCondition, 300) : cur.reviewCondition,
    };
    const now = new Date().toISOString();
    const nextVersion = cur.version + 1;
    const changeReason = typeof b.action === 'string' ? `action:${b.action}` : strVal(b.changeReason, 80) || 'edited';
    db.prepare(`
      UPDATE dt_dimensions
      SET state_class = ?, verification_status = ?, confidence_level = ?, is_hidden = ?, version = ?, payload_enc = ?, updated_at = ?
      WHERE id = ? AND profile_id = ?
    `).run(stateClass, verificationStatus, confidence, isHidden ? 1 : 0, nextVersion, encJson(payload), now, cur.id, profile.id);
    db.prepare(`
      INSERT INTO dt_revisions (id, dimension_id, profile_id, version, change_reason, verification_status, state_class, snapshot_enc, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(v2Id('dtr'), cur.id, profile.id, nextVersion, changeReason, verificationStatus, stateClass, encJson(payload), now);
    const updated = db.prepare('SELECT * FROM dt_dimensions WHERE id = ?').get(cur.id) as Record<string, unknown>;
    res.json(mapDimension(updated));
  } catch (err) {
    sendError(res, err, 'Ошибка обновления записи Digital Twin.');
  }
});

digitalTwinRouter.get('/dimensions/:id/revisions', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const owns = db.prepare('SELECT id FROM dt_dimensions WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id);
    if (!owns) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Запись модели не найдена.' });
      return;
    }
    const rows = db
      .prepare('SELECT * FROM dt_revisions WHERE dimension_id = ? AND profile_id = ? ORDER BY version DESC')
      .all(req.params.id, profile.id) as Array<Record<string, unknown>>;
    res.json({
      dimensionId: req.params.id,
      revisions: rows.map((r) => ({
        id: String(r.id),
        version: Number(r.version),
        changeReason: String(r.change_reason),
        verificationStatus: String(r.verification_status),
        stateClass: String(r.state_class),
        snapshot: decJson<DtPayload>(r.snapshot_enc, {
          title: '', summary: '', supportingEvidence: [], contradictingEvidence: [], alternativeExplanations: [], confidenceLevel: 'unspecified', provenance: '', timeRange: '', reviewCondition: '',
        }),
        createdAt: String(r.created_at),
      })),
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки истории ревизий Digital Twin.');
  }
});

digitalTwinRouter.post('/maintenance/expire', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const nowIso = new Date().toISOString();
    const info = db
      .prepare("UPDATE dt_dimensions SET state_class = 'outdated_assumption', updated_at = ? WHERE profile_id = ? AND review_after IS NOT NULL AND review_after < ? AND verification_status != 'USER_CONFIRMED' AND state_class != 'outdated_assumption'")
      .run(nowIso, profile.id, nowIso);
    res.json({ expiredCount: Number(info.changes || 0), checkedAt: nowIso });
  } catch (err) {
    sendError(res, err, 'Ошибка проверки сроков пересмотра.');
  }
});

digitalTwinRouter.delete('/dimensions/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const info = db.prepare('DELETE FROM dt_dimensions WHERE id = ? AND profile_id = ?').run(req.params.id, profile.id);
    db.prepare('DELETE FROM dt_revisions WHERE dimension_id = ? AND profile_id = ?').run(req.params.id, profile.id);
    if (info.changes === 0) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Запись модели не найдена.' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    sendError(res, err, 'Ошибка удаления записи Digital Twin.');
  }
});

digitalTwinRouter.post('/snapshots', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const label = strVal(req.body?.label, 120) || `Снимок ${new Date().toISOString().slice(0, 10)}`;
    const rows = db.prepare('SELECT * FROM dt_dimensions WHERE profile_id = ?').all(profile.id) as Array<Record<string, unknown>>;
    const dims = rows.map(mapDimension);
    const raw = JSON.stringify({ profileId: profile.id, label, dimensions: dims, capturedAt: new Date().toISOString() });
    const sha256 = sha256Hex(raw);
    const id = v2Id('dts');
    const now = new Date().toISOString();
    db.prepare('INSERT INTO dt_snapshots (id, profile_id, label, sha256, payload_enc, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      profile.id,
      label,
      sha256,
      encJson(JSON.parse(raw)),
      now
    );
    res.status(201).json({ id, label, sha256, dimensionCount: dims.length, createdAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка создания снимка Digital Twin.');
  }
});

digitalTwinRouter.get('/compare', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const fromId = strVal(req.query.from, 80);
    const toId = strVal(req.query.to, 80);
    const sFrom = db.prepare('SELECT * FROM dt_snapshots WHERE id = ? AND profile_id = ?').get(fromId, profile.id) as
      | Record<string, unknown>
      | undefined;
    const sTo = toId
      ? (db.prepare('SELECT * FROM dt_snapshots WHERE id = ? AND profile_id = ?').get(toId, profile.id) as
          | Record<string, unknown>
          | undefined)
      : undefined;
    if (!sFrom) {
      res.status(404).json({ code: 'SNAPSHOT_NOT_FOUND', message: 'Базовый снимок не найден.' });
      return;
    }
    const fromData = decJson<{ dimensions: DigitalTwinDimensionRecord[] }>(sFrom.payload_enc, { dimensions: [] });
    const toDims = sTo
      ? decJson<{ dimensions: DigitalTwinDimensionRecord[] }>(sTo.payload_enc, { dimensions: [] }).dimensions
      : (db.prepare('SELECT * FROM dt_dimensions WHERE profile_id = ?').all(profile.id) as Array<Record<string, unknown>>).map(mapDimension);

    const fromMap = new Map(fromData.dimensions.map((d) => [d.id, d]));
    const toMap = new Map(toDims.map((d) => [d.id, d]));
    const added = toDims.filter((d) => !fromMap.has(d.id)).map((d) => ({ id: d.id, modelKey: d.modelKey, title: d.title }));
    const removed = fromData.dimensions.filter((d) => !toMap.has(d.id)).map((d) => ({ id: d.id, modelKey: d.modelKey, title: d.title }));
    const changed = toDims
      .filter((d) => {
        const prev = fromMap.get(d.id);
        return prev && (prev.version !== d.version || prev.verificationStatus !== d.verificationStatus || prev.stateClass !== d.stateClass);
      })
      .map((d) => {
        const prev = fromMap.get(d.id)!;
        return {
          id: d.id,
          modelKey: d.modelKey,
          title: d.title,
          fromStatus: prev.verificationStatus,
          toStatus: d.verificationStatus,
          fromState: prev.stateClass,
          toState: d.stateClass,
        };
      });
    res.json({ fromId, toId: toId || 'current', added, removed, changed });
  } catch (err) {
    sendError(res, err, 'Ошибка сравнения снимков Digital Twin.');
  }
});

digitalTwinRouter.get('/export', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const rows = db.prepare('SELECT * FROM dt_dimensions WHERE profile_id = ?').all(profile.id) as Array<Record<string, unknown>>;
    const dimensions = rows.map(mapDimension);
    const settings = getSettings(profile.id);
    const bundle = { schema: 'deep-profile-digital-twin/2.0', exportedAt: new Date().toISOString(), profileId: profile.id, settings, dimensions };
    res.json({ ...bundle, sha256: sha256Hex(JSON.stringify(bundle)) });
  } catch (err) {
    sendError(res, err, 'Ошибка экспорта Digital Twin.');
  }
});
