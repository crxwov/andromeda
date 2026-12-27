import express from 'express';
import type {
  ConsentScope,
  DataProvenanceRecord,
  DisclosureGrantRecord,
  DisclosureLevel,
  GranularConsentRecord,
  ProvenanceSourceKind,
} from '../../shared/types';
import { decryptSensitive, encryptSensitive } from '../crypto';
import { db, logAudit, setConsent } from '../db';
import { getProfileFromLocalsOrThrow } from '../middleware';
import { bumpConsentEpoch, resolveDisclosureAccess } from '../security/core';

export function isMinorsCareEnabled(): boolean {
  return process.env.CARE_MINORS_ENABLED === 'true';
}

export const CONSENT_SCOPE_META: Record<
  ConsentScope,
  { title: string; purpose: string; recipient: string; retentionNote: string }
> = {
  ai_dialogue: {
    title: 'Диалог и ИИ-структурирование ответов',
    purpose: 'Анализ запросов и ответов с помощью выбранного ИИ-провайдера.',
    recipient: 'Серверный ИИ-провайдер (без обучения и сохранения на стороне провайдера)',
    retentionNote: 'До отзыва пользователем или удаления профиля',
  },
  memory_extraction: {
    title: 'Извлечение долгосрочной памяти и гипотез',
    purpose: 'Выявление повторяющихся тем, паттернов и проверяемых гипотез между сессиями.',
    recipient: 'Локальная зашифрованная память DEEP CORE',
    retentionNote: 'Версионируется с возможностью оспорить или удалить',
  },
  proactive_checkin: {
    title: 'Проактивные возвращения ИИ-компаньона',
    purpose: 'Мягкие вопросы и напоминания о ранее отмеченных важных событиях.',
    recipient: 'Веб / Android / Telegram (нейтральные уведомления)',
    retentionNote: 'По расписанию тихих часов и частоте пользователя',
  },
  solo_to_duo_bridge: {
    title: 'Передача формулировок через мост SOLO → DUO',
    purpose: 'Подготовка и предпросмотр согласованных сообщений и резюме для партнёра/друга.',
    recipient: 'Участник конкретного пространства DEEP DUO только после явного подтверждения',
    retentionNote: 'С возможностью независимого отзыва',
  },
  solo_to_care_bridge: {
    title: 'Передача сводки специалисту SOLO → CARE',
    purpose: 'Подготовка структурированных материалов для психолога/психотерапевта/психиатра.',
    recipient: 'Уполномоченный специалист DEEP CARE только после ручной премодерации',
    retentionNote: 'По каждой подготовленной сводке отдельно',
  },
  media_vault: {
    title: 'Медиа-хранилище воспоминаний (фото / видео / документы)',
    purpose: 'Шифрованное хранение выбранных пользователем фото, видео и документов (без голосового интерфейса).',
    recipient: 'Локальное зашифрованное файловое хранилище профиля',
    retentionNote: 'Без автоматического сканирования галереи устройства',
  },
  wear_telemetry: {
    title: 'Контекст носимых устройств и физиологии',
    purpose: 'Учёт сна, активности, пульса и восстановления без медицинских диагнозов.',
    recipient: 'Модуль DEEP WEAR и аналитика паттернов',
    retentionNote: 'Управляется по категориям и срокам',
  },
};

export const ALL_CONSENT_SCOPES = Object.keys(CONSENT_SCOPE_META) as ConsentScope[];

export function listGranularConsents(profileId: string): GranularConsentRecord[] {
  const rows = db.prepare('SELECT * FROM granular_consents WHERE profile_id = ?').all(profileId) as Array<
    Record<string, unknown>
  >;
  const byScope = new Map<ConsentScope, GranularConsentRecord>();
  for (const r of rows) {
    const scope = String(r.scope) as ConsentScope;
    const meta = CONSENT_SCOPE_META[scope];
    if (!meta) continue;
    byScope.set(scope, {
      profileId,
      scope,
      title: meta.title,
      granted: Boolean(r.granted),
      purpose: String(r.purpose || meta.purpose),
      recipient: String(r.recipient || meta.recipient),
      retentionNote: String(r.retention_note || meta.retentionNote),
      grantedAt: r.granted_at ? String(r.granted_at) : null,
      revokedAt: r.revoked_at ? String(r.revoked_at) : null,
      updatedAt: String(r.updated_at),
    });
  }

  return ALL_CONSENT_SCOPES.map((scope) => {
    const existing = byScope.get(scope);
    if (existing) return existing;
    const meta = CONSENT_SCOPE_META[scope];
    return {
      profileId,
      scope,
      title: meta.title,
      granted: false,
      purpose: meta.purpose,
      recipient: meta.recipient,
      retentionNote: meta.retentionNote,
      grantedAt: null,
      revokedAt: null,
      updatedAt: '',
    };
  });
}

export function hasGranularConsent(profileId: string, scope: ConsentScope): boolean {
  const row = db
    .prepare('SELECT granted FROM granular_consents WHERE profile_id = ? AND scope = ?')
    .get(profileId, scope) as { granted: number } | undefined;
  return Boolean(row?.granted);
}

export function setGranularConsent(profileId: string, scope: ConsentScope, granted: boolean): GranularConsentRecord {
  const meta = CONSENT_SCOPE_META[scope];
  if (!meta) {
    throw new Error(`Unknown consent scope: ${scope}`);
  }
  const now = new Date().toISOString();
  const prev = db
    .prepare('SELECT granted_at FROM granular_consents WHERE profile_id = ? AND scope = ?')
    .get(profileId, scope) as { granted_at: string | null } | undefined;
  const grantedAt = granted ? now : prev?.granted_at ?? null;
  const revokedAt = granted ? null : now;

  db.prepare(`
    INSERT INTO granular_consents (
      profile_id, scope, granted, purpose, recipient, retention_note, granted_at, revoked_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(profile_id, scope) DO UPDATE SET
      granted = excluded.granted,
      granted_at = excluded.granted_at,
      revoked_at = excluded.revoked_at,
      updated_at = excluded.updated_at
  `).run(profileId, scope, granted ? 1 : 0, meta.purpose, meta.recipient, meta.retentionNote, grantedAt, revokedAt, now);

  if (scope === 'ai_dialogue') {
    // Keep legacy consents table synchronized transparently
    db.prepare(`
      INSERT INTO consents (profile_id, granted, granted_at, revoked_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(profile_id) DO UPDATE SET
        granted = excluded.granted,
        granted_at = excluded.granted_at,
        revoked_at = excluded.revoked_at
    `).run(profileId, granted ? 1 : 0, grantedAt, revokedAt);
  }

  if (scope === 'wear_telemetry' && !granted) {
    db.prepare(`
      INSERT INTO wear_consents (profile_id, payload_json) VALUES (?, ?)
      ON CONFLICT(profile_id) DO UPDATE SET payload_json = excluded.payload_json
    `).run(
      profileId,
      JSON.stringify({
        profileId,
        sleep: false,
        activity: false,
        heartRate: false,
        recovery: false,
        sourceLabel: 'Согласие wear_telemetry отозвано пользователем',
        updatedAt: now,
      })
    );
  }

  logAudit(profileId, 'web', 'GRANULAR_CONSENT_UPDATED', `Область ${scope}: ${granted ? 'разрешено' : 'отозвано'}`);
  bumpConsentEpoch(profileId);
  return listGranularConsents(profileId).find((c) => c.scope === scope)!;
}

export function listDisclosureGrants(relationshipId: string, ownerProfileId: string): DisclosureGrantRecord[] {
  const rows = db
    .prepare('SELECT * FROM disclosure_grants WHERE relationship_id = ? AND owner_profile_id = ? ORDER BY created_at DESC')
    .all(relationshipId, ownerProfileId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    relationshipId: String(r.relationship_id),
    ownerProfileId: String(r.owner_profile_id),
    targetScope: String(r.target_scope),
    itemRefId: String(r.item_ref_id),
    level: Number(r.level) as DisclosureLevel,
    granted: Boolean(r.granted),
    createdAt: String(r.created_at),
    revokedAt: r.revoked_at ? String(r.revoked_at) : null,
  }));
}

export function setDisclosureGrant(input: {
  id?: string;
  relationshipId: string;
  ownerProfileId: string;
  targetScope: string;
  itemRefId?: string;
  level: DisclosureLevel;
  granted: boolean;
}): DisclosureGrantRecord {
  const id = input.id || `${input.relationshipId}:${input.ownerProfileId}:${input.targetScope}:${input.itemRefId || '*'}:L${input.level}`;
  const now = new Date().toISOString();
  const revokedAt = input.granted ? null : now;
  db.prepare(`
    INSERT INTO disclosure_grants (
      id, relationship_id, owner_profile_id, target_scope, item_ref_id, level, granted, created_at, revoked_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      level = excluded.level,
      granted = excluded.granted,
      revoked_at = excluded.revoked_at
  `).run(
    id,
    input.relationshipId,
    input.ownerProfileId,
    input.targetScope,
    input.itemRefId || '*',
    input.level,
    input.granted ? 1 : 0,
    now,
    revokedAt
  );
  logAudit(
    input.ownerProfileId,
    'web',
    'DISCLOSURE_GRANT_UPDATED',
    `Уровень ${input.level} (${input.targetScope}/${input.itemRefId || '*'}): ${input.granted ? 'активен' : 'отозван'}`
  );
  bumpConsentEpoch(input.ownerProfileId);
  return {
    id,
    relationshipId: input.relationshipId,
    ownerProfileId: input.ownerProfileId,
    targetScope: input.targetScope,
    itemRefId: input.itemRefId || '*',
    level: input.level,
    granted: input.granted,
    createdAt: now,
    revokedAt,
  };
}

export function isContextDisclosed(
  relationshipId: string,
  ownerProfileId: string,
  targetScope: string,
  itemRefId: string,
  level: DisclosureLevel,
  expectedEpoch?: number
): boolean {
  if (level === 1) return false; // Level 1 = Full Privacy
  return resolveDisclosureAccess({
    relationshipId,
    ownerProfileId,
    targetScope,
    itemRefId,
    minLevel: level,
    expectedEpoch,
  }).allowed;
}

export function recordProvenance(input: {
  id?: string;
  profileId: string;
  entityType: string;
  entityId: string;
  sourceKind: ProvenanceSourceKind;
  confidence?: string;
  userConfirmed?: boolean;
  validUntil?: string | null;
  payloadNote?: string;
}): DataProvenanceRecord {
  const id = input.id || `prov_${input.entityType}_${input.entityId}_${Date.now()}`;
  const now = new Date().toISOString();
  const payloadEnc = input.payloadNote ? encryptSensitive(input.payloadNote) : null;
  db.prepare(`
    INSERT INTO data_provenance (
      id, profile_id, entity_type, entity_id, source_kind, confidence,
      user_confirmed, disputed_by_user, valid_until, version, payload_enc, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 1, ?, ?, ?)
  `).run(
    id,
    input.profileId,
    input.entityType,
    input.entityId,
    input.sourceKind,
    input.confidence || 'unspecified',
    input.userConfirmed ? 1 : 0,
    input.validUntil ?? null,
    payloadEnc,
    now,
    now
  );
  return listProvenance(input.profileId).find((p) => p.id === id)!;
}

export function listProvenance(profileId: string): DataProvenanceRecord[] {
  const rows = db
    .prepare('SELECT * FROM data_provenance WHERE profile_id = ? ORDER BY updated_at DESC LIMIT 200')
    .all(profileId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    profileId: String(r.profile_id),
    entityType: String(r.entity_type),
    entityId: String(r.entity_id),
    sourceKind: String(r.source_kind) as ProvenanceSourceKind,
    confidence: String(r.confidence),
    userConfirmed: Boolean(r.user_confirmed),
    disputedByUser: Boolean(r.disputed_by_user),
    disputedReason: r.disputed_reason ? decryptSensitive(String(r.disputed_reason)) : null,
    validUntil: r.valid_until ? String(r.valid_until) : null,
    version: Number(r.version || 1),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));
}

export const governanceRouter = express.Router();

governanceRouter.get('/consents/granular', (req, res) => {
  const profile = getProfileFromLocalsOrThrow(req, res);
  res.json(listGranularConsents(profile.id));
});

governanceRouter.put('/consents/granular/:scope', (req, res) => {
  const profile = getProfileFromLocalsOrThrow(req, res);
  const scope = req.params.scope as ConsentScope;
  if (!ALL_CONSENT_SCOPES.includes(scope)) {
    res.status(400).json({ code: 'INVALID_CONSENT_SCOPE', message: 'Неизвестная область согласия.' });
    return;
  }
  const granted = Boolean((req.body || {}).granted);
  if (scope === 'ai_dialogue') {
    setConsent(profile.id, granted);
  }
  res.json(setGranularConsent(profile.id, scope, granted));
});

governanceRouter.get('/disclosure/:relId', (req, res) => {
  const profile = getProfileFromLocalsOrThrow(req, res);
  if (profile.mode !== 'personal') {
    res.status(403).json({ code: 'CARE_MODE_ISOLATED', message: 'Уровни раскрытия DUO недоступны в CARE MODE.' });
    return;
  }
  const isMember = db
    .prepare('SELECT 1 FROM relationship_members WHERE relationship_id = ? AND profile_id = ?')
    .get(req.params.relId, profile.id);
  if (!isMember) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа к этому пространству.' });
    return;
  }
  res.json(listDisclosureGrants(req.params.relId, profile.id));
});

governanceRouter.put('/disclosure/:relId', (req, res) => {
  const profile = getProfileFromLocalsOrThrow(req, res);
  if (profile.mode !== 'personal') {
    res.status(403).json({ code: 'CARE_MODE_ISOLATED', message: 'Уровни раскрытия DUO недоступны в CARE MODE.' });
    return;
  }
  const isMember = db
    .prepare('SELECT 1 FROM relationship_members WHERE relationship_id = ? AND profile_id = ?')
    .get(req.params.relId, profile.id);
  if (!isMember) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа к этому пространству.' });
    return;
  }
  const { targetScope, itemRefId, level, granted } = (req.body || {}) as {
    targetScope?: string;
    itemRefId?: string;
    level?: DisclosureLevel;
    granted?: boolean;
  };
  if (!targetScope?.trim() || ![1, 2, 3, 4, 5].includes(Number(level))) {
    res.status(400).json({ code: 'INVALID_DISCLOSURE', message: 'Укажите область раскрытия и уровень от 1 до 5.' });
    return;
  }
  const rec = setDisclosureGrant({
    relationshipId: req.params.relId,
    ownerProfileId: profile.id,
    targetScope: targetScope.trim(),
    itemRefId: itemRefId?.trim() || '*',
    level: Number(level) as DisclosureLevel,
    granted: level === 1 ? false : Boolean(granted),
  });
  res.json(rec);
});

governanceRouter.post('/disclosure/:relId/revoke', (req, res) => {
  const profile = getProfileFromLocalsOrThrow(req, res);
  const { id } = (req.body || {}) as { id?: string };
  if (!id?.trim()) {
    res.status(400).json({ code: 'MISSING_GRANT_ID', message: 'Укажите идентификатор разрешения.' });
    return;
  }
  const now = new Date().toISOString();
  const info = db
    .prepare('UPDATE disclosure_grants SET granted = 0, revoked_at = ? WHERE id = ? AND relationship_id = ? AND owner_profile_id = ?')
    .run(now, id.trim(), req.params.relId, profile.id);
  if (info.changes === 0) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Разрешение не найдено или не принадлежит вам.' });
    return;
  }
  const epoch = bumpConsentEpoch(profile.id);
  logAudit(profile.id, 'web', 'DISCLOSURE_REVOKED', `Отозвано разрешение раскрытия ${id.trim()}`);
  res.json({ ok: true, id: id.trim(), revokedAt: now, consentEpoch: epoch });
});

governanceRouter.get('/provenance', (req, res) => {
  const profile = getProfileFromLocalsOrThrow(req, res);
  res.json(listProvenance(profile.id));
});

governanceRouter.post('/provenance/:id/confirm', (req, res) => {
  const profile = getProfileFromLocalsOrThrow(req, res);
  const now = new Date().toISOString();
  const info = db
    .prepare(
      'UPDATE data_provenance SET user_confirmed = 1, disputed_by_user = 0, version = version + 1, updated_at = ? WHERE id = ? AND profile_id = ?'
    )
    .run(now, req.params.id, profile.id);
  if (info.changes === 0) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Запись происхождения не найдена.' });
    return;
  }
  logAudit(profile.id, 'web', 'PROVENANCE_CONFIRMED', `Подтверждена запись ${req.params.id}`);
  res.json({ ok: true });
});

governanceRouter.post('/provenance/:id/dispute', (req, res) => {
  const profile = getProfileFromLocalsOrThrow(req, res);
  const { reason } = (req.body || {}) as { reason?: string };
  const now = new Date().toISOString();
  const encReason = encryptSensitive((reason || 'Оспорено пользователем').trim()) || '';
  const info = db
    .prepare(
      'UPDATE data_provenance SET user_confirmed = 0, disputed_by_user = 1, disputed_reason = ?, version = version + 1, updated_at = ? WHERE id = ? AND profile_id = ?'
    )
    .run(encReason, now, req.params.id, profile.id);
  if (info.changes === 0) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Запись происхождения не найдена.' });
    return;
  }
  logAudit(profile.id, 'web', 'PROVENANCE_DISPUTED', `Оспорена интерпретация ${req.params.id}`);
  res.json({ ok: true });
});
