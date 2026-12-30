import express from 'express';
import { db, logAudit } from '../db';
import { getAuthToken, isMinorsCareFlagEnabled, resolveProfile, sendError, validateAndTouchSession } from '../middleware';
import { assertCareAccess, bumpConsentEpoch, getConsentEpoch, runInSqliteTx } from '../security/core';
import { decJson, encJson, strArr, strVal, v2Id } from './v2Helpers';

export const duoV2Router = express.Router();
export const careV2Router = express.Router();
export const bridgeV2Router = express.Router();

// ---------- DEEP DUO 2.0 (relationship development, mutual initiatives, consented shared scenarios) ----------
function requirePairMember(pairId: string, profileId: string) {
  const pair = db
    .prepare("SELECT id, participant_a_id, participant_b_id, status FROM v1_pairs WHERE id = ? AND status = 'active'")
    .get(pairId) as { id: string; participant_a_id: string; participant_b_id: string | null; status: string } | undefined;
  if (!pair || !pair.participant_b_id || (pair.participant_a_id !== profileId && pair.participant_b_id !== profileId)) {
    return null;
  }
  return pair;
}

duoV2Router.get('/:pairId/initiatives', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePairMember(req.params.pairId, profile.id)) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Ресурс недоступен.' });
      return;
    }
    const rows = db
      .prepare('SELECT * FROM v2_duo_initiatives WHERE pair_id = ? ORDER BY updated_at DESC')
      .all(req.params.pairId) as Array<Record<string, unknown>>;
    res.json({
      items: rows
        // Shared future scenarios only unlock detail for partner after explicit dual consent
        .map((r) => {
          const isProposer = String(r.proposer_profile_id) === profile.id;
          const consented = Boolean(r.partner_consented);
          const p = decJson<{ title?: string; description?: string; agreementTerms?: string; boundaryNote?: string }>(r.payload_enc, {});
          return {
            id: String(r.id),
            kind: String(r.kind),
            status: String(r.status),
            isMine: isProposer,
            partnerConsented: consented,
            title: p.title || '',
            description: r.kind === 'shared_scenario' && !isProposer && !consented ? '[Ожидает отдельного согласия на сравнение]' : p.description || '',
            agreementTerms: p.agreementTerms || '',
            boundaryNote: p.boundaryNote || '',
            createdAt: String(r.created_at),
          };
        }),
      compatibilityScoresProvided: false,
      note: 'DEEP DUO 2.0 не выставляет рейтинги совместимости и сохраняет Safety Boundary.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки инициатив DUO 2.0.');
  }
});

duoV2Router.post('/:pairId/initiatives', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePairMember(req.params.pairId, profile.id)) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Ресурс недоступен.' });
      return;
    }
    const b = req.body || {};
    const kind = ['concern', 'change_proposal', 'agreement', 'conversation_request', 'shared_scenario', 'relationship_care', 'shared_memory'].includes(b.kind)
      ? b.kind
      : 'change_proposal';
    const title = strVal(b.title, 200);
    if (!title) {
      res.status(400).json({ code: 'TITLE_REQUIRED', message: 'Укажите тему инициативы.' });
      return;
    }
    const id = v2Id('d2i');
    const now = new Date().toISOString();
    const payload = {
      title,
      description: strVal(b.description, 2500),
      agreementTerms: strVal(b.agreementTerms, 1500),
      boundaryNote: strVal(b.boundaryNote, 800),
    };
    db.prepare(`
      INSERT INTO v2_duo_initiatives (id, pair_id, proposer_profile_id, kind, status, partner_consented, payload_enc, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'proposed', 0, ?, ?, ?)
    `).run(id, req.params.pairId, profile.id, kind, encJson(payload), now, now);
    res.status(201).json({ id, pairId: req.params.pairId, kind, status: 'proposed', partnerConsented: false, ...payload, createdAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка создания инициативы DUO 2.0.');
  }
});

duoV2Router.patch('/:pairId/initiatives/:id', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePairMember(req.params.pairId, profile.id)) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Ресурс недоступен.' });
      return;
    }
    const row = db
      .prepare('SELECT proposer_profile_id, payload_enc FROM v2_duo_initiatives WHERE id = ? AND pair_id = ?')
      .get(req.params.id, req.params.pairId) as { proposer_profile_id: string; payload_enc: string } | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Инициатива не найдена.' });
      return;
    }
    if (row.proposer_profile_id !== profile.id) {
      res.status(403).json({ code: 'AUTHOR_ONLY', message: 'Редактировать черновик может только его автор.' });
      return;
    }
    const cur = decJson<Record<string, string>>(row.payload_enc, {});
    const b = req.body || {};
    const next = {
      title: strVal(b.title, 200) || cur.title || '',
      description: typeof b.description === 'string' ? strVal(b.description, 2500) : cur.description || '',
      agreementTerms: typeof b.agreementTerms === 'string' ? strVal(b.agreementTerms, 1500) : cur.agreementTerms || '',
      boundaryNote: typeof b.boundaryNote === 'string' ? strVal(b.boundaryNote, 800) : cur.boundaryNote || '',
    };
    // Editing after approval ALWAYS invalidates prior consent!
    db.prepare("UPDATE v2_duo_initiatives SET partner_consented = 0, status = 'proposed', payload_enc = ?, updated_at = ? WHERE id = ? AND pair_id = ?").run(
      encJson(next),
      new Date().toISOString(),
      req.params.id,
      req.params.pairId
    );
    res.json({ id: req.params.id, status: 'proposed', partnerConsented: false, approvalInvalidated: true, ...next });
  } catch (err) {
    sendError(res, err, 'Ошибка обновления инициативы DUO 2.0.');
  }
});

duoV2Router.post('/:pairId/initiatives/:id/consent', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePairMember(req.params.pairId, profile.id)) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Ресурс недоступен.' });
      return;
    }
    const row = db
      .prepare('SELECT proposer_profile_id FROM v2_duo_initiatives WHERE id = ? AND pair_id = ?')
      .get(req.params.id, req.params.pairId) as { proposer_profile_id: string } | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Инициатива не найдена.' });
      return;
    }
    if (row.proposer_profile_id === profile.id) {
      res.status(409).json({ code: 'SECOND_PARTICIPANT_REQUIRED', message: 'Согласие должен подтвердить второй участник.' });
      return;
    }
    const consent = req.body?.consent === true;
    db.prepare('UPDATE v2_duo_initiatives SET partner_consented = ?, status = ?, updated_at = ? WHERE id = ? AND pair_id = ?').run(
      consent ? 1 : 0,
      consent ? 'mutually_agreed' : 'declined',
      new Date().toISOString(),
      req.params.id,
      req.params.pairId
    );
    res.json({ id: req.params.id, partnerConsented: consent, status: consent ? 'mutually_agreed' : 'declined' });
  } catch (err) {
    sendError(res, err, 'Ошибка подтверждения инициативы DUO 2.0.');
  }
});

duoV2Router.delete('/:pairId/initiatives/:id', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePairMember(req.params.pairId, profile.id)) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Ресурс недоступен.' });
      return;
    }
    const row = db
      .prepare('SELECT proposer_profile_id, status FROM v2_duo_initiatives WHERE id = ? AND pair_id = ?')
      .get(req.params.id, req.params.pairId) as { proposer_profile_id: string; status: string } | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Инициатива не найдена.' });
      return;
    }
    if (row.status === 'mutually_agreed') {
      db.prepare("UPDATE v2_duo_initiatives SET status = 'terminated', partner_consented = 0, updated_at = ? WHERE id = ? AND pair_id = ?").run(
        new Date().toISOString(),
        req.params.id,
        req.params.pairId
      );
      res.json({ id: req.params.id, status: 'terminated', deleted: false });
      return;
    }
    if (row.proposer_profile_id !== profile.id) {
      res.status(403).json({ code: 'AUTHOR_ONLY', message: 'Удалить черновик может только его автор.' });
      return;
    }
    db.prepare('DELETE FROM v2_duo_initiatives WHERE id = ? AND pair_id = ?').run(req.params.id, req.params.pairId);
    res.json({ id: req.params.id, deleted: true });
  } catch (err) {
    sendError(res, err, 'Ошибка удаления/прекращения инициативы DUO 2.0.');
  }
});

// ---------- DEEP CARE 2.0 (RBAC, CareDelegation, AI draft separated from clinician conclusion) ----------
careV2Router.get('/cases', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (profile.mode !== 'care') {
      res.status(403).json({ code: 'CARE_PROFILE_REQUIRED', message: 'Выберите профиль режима DEEP CARE.' });
      return;
    }
    if (profile.ageGroup !== 'adult' && !isMinorsCareFlagEnabled()) {
      res.status(403).json({ code: 'CARE_MINORS_DISABLED', message: 'Режим для несовершеннолетних заблокирован (CARE_MINORS_ENABLED=false).' });
      return;
    }
    const auth = validateAndTouchSession(getAuthToken(req));
    const access = assertCareAccess(auth, profile, 'timeline');
    const isSpecialist = access.role === 'specialist';
    const rows = db.prepare('SELECT * FROM v2_care_cases WHERE ward_profile_id = ? ORDER BY updated_at DESC').all(profile.id) as Array<Record<string, unknown>>;
    res.json({
      items: rows.map((r) => ({
        id: String(r.id),
        wardProfileId: String(r.ward_profile_id),
        specialistAccountId: String(r.specialist_account_id),
        status: String(r.status),
        version: Number(r.version),
        ...decJson(r.payload_enc, { title: '', sessionPrep: '', observations: '', carePlan: '', followUp: '' }),
        // Unsigned internal AI drafts are visible only to delegated specialists
        aiAssistedDraft: isSpecialist && r.ai_draft_enc ? decJson(r.ai_draft_enc, null) : null,
        professionalConclusion: r.professional_conclusion_enc ? decJson(r.professional_conclusion_enc, null) : null,
        signedByAccountId: r.signed_by_account_id ? String(r.signed_by_account_id) : null,
        signedAt: r.signed_at ? String(r.signed_at) : null,
        aiDiagnosesAllowed: false,
        createdAt: String(r.created_at),
      })),
    });
  } catch (err) {
    sendError(res, err, 'Ошибка доступа к кейсам DEEP CARE 2.0.');
  }
});

careV2Router.post('/cases', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (profile.mode !== 'care') {
      res.status(403).json({ code: 'CARE_PROFILE_REQUIRED', message: 'Выберите профиль режима DEEP CARE.' });
      return;
    }
    if (profile.ageGroup !== 'adult' && !isMinorsCareFlagEnabled()) {
      res.status(403).json({ code: 'CARE_MINORS_DISABLED', message: 'Режим для несовершеннолетних заблокирован (CARE_MINORS_ENABLED=false).' });
      return;
    }
    const auth = validateAndTouchSession(getAuthToken(req));
    assertCareAccess(auth, profile, 'internal_notes');
    const b = req.body || {};
    const title = strVal(b.title, 200);
    if (!title) {
      res.status(400).json({ code: 'TITLE_REQUIRED', message: 'Укажите название кейса.' });
      return;
    }
    const id = v2Id('cc');
    const now = new Date().toISOString();
    const specialistId = auth.accountId || 'local-dev-specialist';
    const payload = {
      title,
      sessionPrep: strVal(b.sessionPrep, 2000),
      observations: strVal(b.observations, 2500),
      carePlan: strVal(b.carePlan, 2500),
      followUp: strVal(b.followUp, 1200),
    };
    const profConclusion = b.professionalConclusion
      ? { text: strVal(b.professionalConclusion, 2500), authorAccountId: specialistId, authoredAt: now }
      : null;
    db.prepare(`
      INSERT INTO v2_care_cases (id, ward_profile_id, specialist_account_id, status, version, payload_enc, ai_draft_enc, professional_conclusion_enc, signed_by_account_id, signed_at, created_at, updated_at)
      VALUES (?, ?, ?, 'open', 1, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      profile.id,
      specialistId,
      encJson(payload),
      b.aiAssistedDraft ? encJson({ text: strVal(b.aiAssistedDraft, 2500), origin: 'ai_draft_not_diagnosis', createdAt: now }) : null,
      profConclusion ? encJson(profConclusion) : null,
      profConclusion ? specialistId : null,
      profConclusion ? now : null,
      now,
      now
    );
    logAudit(profile.id, 'web', 'CARE_CASE_CREATED', `id=${id};by=${specialistId}`);
    res.status(201).json({ id, wardProfileId: profile.id, specialistAccountId: specialistId, status: 'open', version: 1, ...payload, aiDiagnosesAllowed: false, createdAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка создания кейса DEEP CARE 2.0.');
  }
});

careV2Router.patch('/cases/:id', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (profile.mode !== 'care') {
      res.status(403).json({ code: 'CARE_PROFILE_REQUIRED', message: 'Выберите профиль режима DEEP CARE.' });
      return;
    }
    if (profile.ageGroup !== 'adult' && !isMinorsCareFlagEnabled()) {
      res.status(403).json({ code: 'CARE_MINORS_DISABLED', message: 'Режим для несовершеннолетних заблокирован (CARE_MINORS_ENABLED=false).' });
      return;
    }
    const auth = validateAndTouchSession(getAuthToken(req));
    assertCareAccess(auth, profile, 'internal_notes');
    const row = db
      .prepare('SELECT * FROM v2_care_cases WHERE id = ? AND ward_profile_id = ?')
      .get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Кейс не найден.' });
      return;
    }
    const b = req.body || {};
    const curVer = Number(row.version || 1);
    if (b.expectedVersion !== undefined && Number(b.expectedVersion) !== curVer) {
      res.status(409).json({ code: 'VERSION_CONFLICT', message: `Конфликт версий кейса: ожидалась ${Number(b.expectedVersion)}, актуальная ${curVer}.` });
      return;
    }
    const curP = decJson<Record<string, string>>(row.payload_enc, {});
    const nextP = {
      title: strVal(b.title, 200) || curP.title || '',
      sessionPrep: typeof b.sessionPrep === 'string' ? strVal(b.sessionPrep, 2000) : curP.sessionPrep || '',
      observations: typeof b.observations === 'string' ? strVal(b.observations, 2500) : curP.observations || '',
      carePlan: typeof b.carePlan === 'string' ? strVal(b.carePlan, 2500) : curP.carePlan || '',
      followUp: typeof b.followUp === 'string' ? strVal(b.followUp, 1200) : curP.followUp || '',
    };
    const nextStatus = ['open', 'in_progress', 'closed', 'archived'].includes(b.status) ? b.status : String(row.status);
    const now = new Date().toISOString();
    const specialistId = auth.accountId || String(row.specialist_account_id);
    const nextConclusionEnc =
      typeof b.professionalConclusion === 'string' && b.professionalConclusion.trim()
        ? encJson({ text: strVal(b.professionalConclusion, 2500), authorAccountId: specialistId, authoredAt: now })
        : (row.professional_conclusion_enc as string | null);
    const signedBy =
      b.signConclusion === true || (typeof b.professionalConclusion === 'string' && b.professionalConclusion.trim())
        ? specialistId
        : (row.signed_by_account_id as string | null);
    const signedAt =
      b.signConclusion === true || (typeof b.professionalConclusion === 'string' && b.professionalConclusion.trim())
        ? now
        : (row.signed_at as string | null);
    const nextVer = curVer + 1;
    db.prepare(`
      UPDATE v2_care_cases
      SET status = ?, version = ?, payload_enc = ?, professional_conclusion_enc = ?, signed_by_account_id = ?, signed_at = ?, updated_at = ?
      WHERE id = ? AND ward_profile_id = ?
    `).run(nextStatus, nextVer, encJson(nextP), nextConclusionEnc, signedBy, signedAt, now, req.params.id, profile.id);
    logAudit(profile.id, 'web', 'CARE_CASE_UPDATED', `id=${req.params.id};v=${nextVer};status=${nextStatus}`);
    res.json({ id: req.params.id, status: nextStatus, version: nextVer, ...nextP, signedByAccountId: signedBy, signedAt, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка обновления кейса DEEP CARE 2.0.');
  }
});

careV2Router.delete('/cases/:id', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (profile.mode !== 'care') {
      res.status(403).json({ code: 'CARE_PROFILE_REQUIRED', message: 'Выберите профиль режима DEEP CARE.' });
      return;
    }
    if (profile.ageGroup !== 'adult' && !isMinorsCareFlagEnabled()) {
      res.status(403).json({ code: 'CARE_MINORS_DISABLED', message: 'Режим для несовершеннолетних заблокирован (CARE_MINORS_ENABLED=false).' });
      return;
    }
    const auth = validateAndTouchSession(getAuthToken(req));
    assertCareAccess(auth, profile, 'internal_notes');
    const info = db.prepare('DELETE FROM v2_care_cases WHERE id = ? AND ward_profile_id = ?').run(req.params.id, profile.id);
    if (!info.changes) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Кейс не найден.' });
      return;
    }
    logAudit(profile.id, 'web', 'CARE_CASE_DELETED', `id=${req.params.id}`);
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    sendError(res, err, 'Ошибка удаления кейса DEEP CARE 2.0.');
  }
});

// ---------- DEEP BRIDGE 2.0 (internal purpose-limited transfer contracts) ----------
bridgeV2Router.get('/transfers', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const rows = db
      .prepare('SELECT * FROM v2_bridge_transfers WHERE owner_profile_id = ? ORDER BY created_at DESC')
      .all(profile.id) as Array<Record<string, unknown>>;
    res.json({
      items: rows.map((r) => ({
        id: String(r.id),
        recipientScope: String(r.recipient_scope),
        sourceSpace: String(r.source_space),
        destinationSpace: String(r.destination_space),
        purpose: String(r.purpose),
        dataCategories: JSON.parse(String(r.data_categories_json || '[]')),
        exactContentIds: JSON.parse(String(r.exact_content_ids_json || '[]')),
        operation: String(r.operation),
        consentVersion: Number(r.consent_version),
        consentEpoch: Number(r.consent_epoch),
        status: String(r.status),
        expiresAt: String(r.expires_at),
        revokedAt: r.revoked_at ? String(r.revoked_at) : null,
        createdAt: String(r.created_at),
      })),
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки контрактов DEEP BRIDGE 2.0.');
  }
});

bridgeV2Router.post('/transfers', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const b = req.body || {};
    const purpose = strVal(b.purpose, 200);
    const recipientScope = strVal(b.recipientScope, 120);
    const sourceSpace = ['SOLO', 'DUO', 'CARE'].includes(b.sourceSpace) ? b.sourceSpace : 'SOLO';
    const destinationSpace = ['SOLO', 'DUO', 'CARE', 'SOLO_LEGACY', 'EXTERNAL'].includes(b.destinationSpace) ? b.destinationSpace : '';
    const ALLOWED_DIRECTIONS = new Set([
      'SOLO->DUO',
      'SOLO->CARE',
      'DUO->CARE',
      'CARE->SOLO',
      'DUO->SOLO_LEGACY',
      'SOLO->EXTERNAL',
      'CARE->EXTERNAL',
    ]);
    const exactContentIds = strArr(b.exactContentIds, 50, 120);
    if (!purpose || !recipientScope || !destinationSpace || exactContentIds.length === 0) {
      res.status(400).json({
        code: 'INVALID_TRANSFER_CONTRACT',
        message: 'Контракт BRIDGE 2.0 требует purpose, recipientScope, destinationSpace и exactContentIds.',
      });
      return;
    }
    if (!ALLOWED_DIRECTIONS.has(`${sourceSpace}->${destinationSpace}`)) {
      res.status(400).json({
        code: 'INVALID_TRANSFER_DIRECTION',
        message: `Недопустимое направление передачи: ${sourceSpace} -> ${destinationSpace}.`,
      });
      return;
    }
    const id = v2Id('br2');
    const now = new Date();
    const ttlHours = Math.max(1, Math.min(720, Number(b.ttlHours || 24)));
    const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();
    const epoch = getConsentEpoch(profile.id);
    db.prepare(`
      INSERT INTO v2_bridge_transfers (id, owner_profile_id, recipient_scope, source_space, destination_space, purpose, data_categories_json, exact_content_ids_json, operation, consent_version, consent_epoch, provenance_enc, status, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'active', ?, ?)
    `).run(
      id,
      profile.id,
      recipientScope,
      sourceSpace,
      destinationSpace,
      purpose,
      JSON.stringify(strArr(b.dataCategories, 20, 60)),
      JSON.stringify(exactContentIds),
      strVal(b.operation, 40) || 'share_snapshot',
      epoch,
      encJson({ createdBy: profile.id, note: strVal(b.provenanceNote, 300) }),
      expiresAt,
      now.toISOString()
    );
    logAudit(profile.id, 'web', 'BRIDGE_V2_CONTRACT_CREATED', `src=${sourceSpace};dest=${destinationSpace};purpose=${purpose};items=${exactContentIds.length}`);
    res.status(201).json({ id, recipientScope, sourceSpace, destinationSpace, purpose, exactContentIds, consentEpoch: epoch, status: 'active', expiresAt });
  } catch (err) {
    sendError(res, err, 'Ошибка создания контракта DEEP BRIDGE 2.0.');
  }
});

bridgeV2Router.get('/transfers/:id/preview', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const row = db
      .prepare('SELECT * FROM v2_bridge_transfers WHERE id = ? AND owner_profile_id = ?')
      .get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Контракт передачи не найден.' });
      return;
    }
    const now = new Date().toISOString();
    const curEpoch = getConsentEpoch(profile.id);
    const isExpired = String(row.expires_at) < now;
    const isEpochValid = Number(row.consent_epoch) === curEpoch;
    res.json({
      id: String(row.id),
      ownerProfileId: String(row.owner_profile_id),
      recipientScope: String(row.recipient_scope),
      sourceSpace: String(row.source_space),
      destinationSpace: String(row.destination_space),
      purpose: String(row.purpose),
      dataCategories: JSON.parse(String(row.data_categories_json || '[]')),
      exactContentIds: JSON.parse(String(row.exact_content_ids_json || '[]')),
      operation: String(row.operation),
      consentVersion: Number(row.consent_version),
      consentEpoch: Number(row.consent_epoch),
      currentConsentEpoch: curEpoch,
      status: String(row.status),
      expiresAt: String(row.expires_at),
      isExpired,
      isEpochValid,
      canExecute: String(row.status) === 'approved' && !isExpired && isEpochValid,
      provenance: decJson(row.provenance_enc, {}),
    });
  } catch (err) {
    sendError(res, err, 'Ошибка предпросмотра контракта BRIDGE 2.0.');
  }
});

bridgeV2Router.post('/transfers/:id/approve', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const row = db
      .prepare('SELECT status, expires_at, consent_epoch FROM v2_bridge_transfers WHERE id = ? AND owner_profile_id = ?')
      .get(req.params.id, profile.id) as { status: string; expires_at: string; consent_epoch: number } | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Контракт передачи не найден.' });
      return;
    }
    if (row.status === 'revoked' || row.expires_at < new Date().toISOString()) {
      res.status(409).json({ code: 'TRANSFER_INACTIVE', message: 'Контракт отозван или истёк.' });
      return;
    }
    if (Number(row.consent_epoch) !== getConsentEpoch(profile.id)) {
      res.status(409).json({ code: 'CONSENT_EPOCH_STALE', message: 'Контракт устарел после отзыва согласия.' });
      return;
    }
    db.prepare("UPDATE v2_bridge_transfers SET status = 'approved' WHERE id = ? AND owner_profile_id = ?").run(req.params.id, profile.id);
    logAudit(profile.id, 'web', 'BRIDGE_V2_CONTRACT_APPROVED', `id=${req.params.id}`);
    res.json({ id: req.params.id, status: 'approved' });
  } catch (err) {
    sendError(res, err, 'Ошибка утверждения контракта BRIDGE 2.0.');
  }
});

bridgeV2Router.post('/transfers/:id/execute', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const row = db
      .prepare('SELECT * FROM v2_bridge_transfers WHERE id = ? AND owner_profile_id = ?')
      .get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Контракт передачи не найден.' });
      return;
    }
    const now = new Date().toISOString();
    const curEpoch = getConsentEpoch(profile.id);
    if (String(row.status) !== 'approved') {
      res.status(403).json({ code: 'APPROVAL_REQUIRED', message: 'Перед выполнением необходимо явно подтвердить контракт передачи.' });
      return;
    }
    if (String(row.expires_at) < now) {
      res.status(409).json({ code: 'TRANSFER_EXPIRED', message: 'Срок действия контракта истёк.' });
      return;
    }
    if (Number(row.consent_epoch) !== curEpoch) {
      res.status(409).json({ code: 'CONSENT_EPOCH_STALE', message: 'Согласие устарело после отзыва (epoch изменён). Создайте новый контракт.' });
      return;
    }
    const ids = JSON.parse(String(row.exact_content_ids_json || '[]')) as string[];
    const execId = v2Id('brx');
    const executed = runInSqliteTx(() => {
      const upd = db
        .prepare("UPDATE v2_bridge_transfers SET status = 'executed' WHERE id = ? AND owner_profile_id = ? AND status = 'approved'")
        .run(req.params.id, profile.id);
      if (!upd.changes) return false;
      db.prepare('INSERT INTO v2_bridge_executions (id, transfer_id, owner_profile_id, destination_space, object_count, status, note, executed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
        execId,
        req.params.id,
        profile.id,
        String(row.destination_space),
        ids.length,
        'executed',
        'Выполнено в пределах указанного purpose и exactContentIds',
        now
      );
      return true;
    });
    if (!executed) {
      res.status(409).json({ code: 'TRANSFER_ALREADY_EXECUTED', message: 'Контракт передачи уже выполнен или изменён параллельным запросом.' });
      return;
    }
    logAudit(profile.id, 'web', 'BRIDGE_V2_CONTRACT_EXECUTED', `id=${req.params.id};exec=${execId};count=${ids.length}`);
    res.json({ id: req.params.id, executionId: execId, status: 'executed', objectCount: ids.length, executedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка выполнения контракта BRIDGE 2.0.');
  }
});

bridgeV2Router.post('/transfers/:id/revoke', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const now = new Date().toISOString();
    const info = db
      .prepare("UPDATE v2_bridge_transfers SET status = 'revoked', revoked_at = ? WHERE id = ? AND owner_profile_id = ?")
      .run(now, req.params.id, profile.id);
    if (!info.changes) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Контракт передачи не найден.' });
      return;
    }
    const newEpoch = bumpConsentEpoch(profile.id);
    db.prepare('INSERT INTO v2_bridge_executions (id, transfer_id, owner_profile_id, destination_space, object_count, status, note, executed_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?)').run(
      v2Id('brx'),
      req.params.id,
      profile.id,
      'REVOKED',
      'cancelled_by_revocation',
      'Отзыв отменяет дальнейшую обработку; уже просмотренные внешние копии удалить технически невозможно.',
      now
    );
    logAudit(profile.id, 'web', 'BRIDGE_V2_CONTRACT_REVOKED', `id=${req.params.id};epoch=${newEpoch}`);
    res.json({
      id: req.params.id,
      status: 'revoked',
      revokedAt: now,
      consentEpoch: newEpoch,
      limitation: 'Дальнейшее использование заблокировано. Уже просмотренные или сохранённые вне системы копии не могут быть удалены удалённо.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка отзыва контракта DEEP BRIDGE 2.0.');
  }
});
