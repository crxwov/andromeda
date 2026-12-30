import express from 'express';
import crypto from 'node:crypto';
import type {
  BridgeMode,
  BridgeShareItem,
  CoupleAssessmentEntry,
  CoupleStoryItem,
  DailyConnectionEntry,
  PerspectivesTopic,
  RelationshipCase,
  RelationshipCaseStatus,
  RelationshipMessage,
  RelationshipWorkspace,
  SharedCalendarGoalItem,
  TwoPerspectivesEntry,
} from '../../shared/types';
import { generateStructuredJson, resolveAiConfig } from '../aiClient';
import { decryptSensitive, encryptSensitive } from '../crypto';
import { db, getProfile, logAudit } from '../db';
import { createRateLimiter, getAuthToken, resolveProfile, sendError, validateAndTouchSession } from '../middleware';
import { detectAbuseOrImmediateThreat, detectTextCrisis } from '../safety';
import {
  assertRelationshipMembership,
  bumpConsentEpoch,
  generateInviteToken128,
  hasActiveDuoSafety,
  hasDuoSeparationState,
  hashInviteToken,
  recordDuoSeparation,
  recordPrivateDuoSafetySignal,
  resolveConsentGranted,
  runGuardedAiJson,
  runInSqliteTx,
  sanitizeUntrustedData,
  validateBridgeDirection,
} from '../security/core';
import type { BridgeDirection } from '../security/core';

export const relationshipsRouter = express.Router();
export const bridgeRouter = express.Router();

const inviteJoinRateLimit = createRateLimiter(12, 60_000, 'duo_invite');

interface StoredRelationshipWorkspace extends RelationshipWorkspace {
  inviteTokenHash?: string;
  inviteExpiresAt?: string;
  inviteRevoked?: boolean;
  inviteUsedAt?: string | null;
  inviteCreatedByProfileId?: string;
}

function requirePersonalMode(profileId: string, mode: string, res: express.Response): boolean {
  if (mode !== 'personal') {
    res.status(403).json({
      code: 'CARE_MODE_ISOLATED',
      message: 'Пространство DEEP DUO и DEEP BRIDGE недоступно в режиме CARE MODE.',
    });
    return false;
  }
  return Boolean(profileId);
}

function getMembership(relationshipId: string, profileId: string): boolean {
  const row = db
    .prepare('SELECT 1 FROM relationship_members WHERE relationship_id = ? AND profile_id = ?')
    .get(relationshipId, profileId);
  return Boolean(row);
}

function loadRawWorkspace(relationshipId: string): StoredRelationshipWorkspace | null {
  const row = db.prepare('SELECT payload_enc FROM relationships WHERE id = ?').get(relationshipId) as
    | { payload_enc: string }
    | undefined;
  if (!row) return null;
  const ws = JSON.parse(decryptSensitive(row.payload_enc) || '{}') as StoredRelationshipWorkspace;
  const members = db
    .prepare('SELECT profile_id, consented FROM relationship_members WHERE relationship_id = ?')
    .all(relationshipId) as Array<{ profile_id: string; consented: number }>;
  const memberNames: Record<string, string> = {};
  const consents: Record<string, boolean> = {};
  for (const m of members) {
    consents[m.profile_id] = Boolean(m.consented);
    memberNames[m.profile_id] = getProfile(m.profile_id)?.displayName || m.profile_id;
  }
  return {
    ...ws,
    memberProfileIds: members.map((m) => m.profile_id),
    memberNames,
    consents,
  };
}

function toSafePublicWorkspace(ws: StoredRelationshipWorkspace, oneTimeInviteCode?: string): RelationshipWorkspace {
  // Never expose stored invite hashes, safety trigger flags, or reporter identity in workspace responses
  return {
    id: ws.id,
    title: ws.title,
    inviteCode: oneTimeInviteCode,
    memberProfileIds: ws.memberProfileIds,
    memberNames: ws.memberNames,
    consents: ws.consents,
    createdAt: ws.createdAt,
  };
}

function loadWorkspace(relationshipId: string): RelationshipWorkspace | null {
  const raw = loadRawWorkspace(relationshipId);
  return raw ? toSafePublicWorkspace(raw) : null;
}

function saveWorkspace(ws: StoredRelationshipWorkspace): void {
  db.prepare('UPDATE relationships SET payload_enc = ? WHERE id = ?').run(
    encryptSensitive(JSON.stringify(ws)) || '{}',
    ws.id
  );
}

function isDuoOperationalBlocked(relationshipId: string): boolean {
  return hasActiveDuoSafety(relationshipId) || hasDuoSeparationState(relationshipId);
}

relationshipsRouter.get('/', (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  const relIds = db
    .prepare('SELECT relationship_id FROM relationship_members WHERE profile_id = ?')
    .all(profile.id) as Array<{ relationship_id: string }>;
  const workspaces = relIds
    .map((r) => loadWorkspace(r.relationship_id))
    .filter((w): w is RelationshipWorkspace => Boolean(w));
  res.json(workspaces);
});

relationshipsRouter.post('/', (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  const { title } = (req.body || {}) as { title?: string };
  const now = new Date().toISOString();
  const id = `rel_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const { plainToken, tokenHash, expiresAt } = generateInviteToken128();
  const ws: StoredRelationshipWorkspace = {
    id,
    title: title?.trim() || 'Совместное пространство пары',
    memberProfileIds: [profile.id],
    memberNames: { [profile.id]: profile.displayName },
    consents: { [profile.id]: true },
    inviteTokenHash: tokenHash,
    inviteExpiresAt: expiresAt,
    inviteRevoked: false,
    inviteUsedAt: null,
    inviteCreatedByProfileId: profile.id,
    createdAt: now,
  };
  runInSqliteTx(() => {
    db.prepare('INSERT INTO relationships (id, invite_code, payload_enc, created_at) VALUES (?, ?, ?, ?)')
      .run(id, tokenHash, encryptSensitive(JSON.stringify(ws)) || '{}', now);
    db.prepare('INSERT INTO relationship_members (relationship_id, profile_id, consented, joined_at) VALUES (?, ?, 1, ?)')
      .run(id, profile.id, now);
  });
  logAudit(profile.id, 'web', 'REL_SPACE_CREATED', `Создано пространство отношений: ${id}`);
  const createdRaw = loadRawWorkspace(id);
  res.status(201).json({
    ...toSafePublicWorkspace(createdRaw || ws, plainToken),
    inviteExpiresAt: expiresAt,
  });
});

relationshipsRouter.post('/:relId/invite/revoke', (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  if (!getMembership(req.params.relId, profile.id)) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа к этому парному пространству.' });
    return;
  }
  const raw = loadRawWorkspace(req.params.relId);
  if (!raw) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Пространство не найдено.' });
    return;
  }
  const now = new Date().toISOString();
  runInSqliteTx(() => {
    const revokedCode = `REVOKED_${crypto.randomBytes(8).toString('hex')}`;
    db.prepare('UPDATE relationships SET invite_code = ? WHERE id = ?').run(revokedCode, raw.id);
    saveWorkspace({ ...raw, inviteRevoked: true, inviteTokenHash: revokedCode });
  });
  logAudit(profile.id, 'web', 'REL_INVITE_REVOKED', `Отозвано приглашение в пространство ${raw.id}`);
  res.json({ ok: true, revokedAt: now });
});

relationshipsRouter.post('/:relId/invite/reissue', inviteJoinRateLimit, (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  const relId = String(req.params.relId);
  if (!getMembership(relId, profile.id)) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа к этому парному пространству.' });
    return;
  }
  const raw = loadRawWorkspace(relId);
  if (!raw) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Пространство не найдено.' });
    return;
  }
  if (raw.memberProfileIds.length >= 2) {
    res.status(409).json({ code: 'PAIR_FULL', message: 'В пространстве уже участвуют оба участника.' });
    return;
  }
  const { plainToken, tokenHash, expiresAt } = generateInviteToken128();
  runInSqliteTx(() => {
    db.prepare('UPDATE relationships SET invite_code = ? WHERE id = ?').run(tokenHash, raw.id);
    saveWorkspace({
      ...raw,
      inviteTokenHash: tokenHash,
      inviteExpiresAt: expiresAt,
      inviteRevoked: false,
      inviteUsedAt: null,
    });
  });
  logAudit(profile.id, 'web', 'REL_INVITE_REISSUED', `Перевыпущен токен приглашения 48ч для ${raw.id}`);
  res.json({ ok: true, inviteCode: plainToken, inviteExpiresAt: expiresAt });
});

relationshipsRouter.post('/join', inviteJoinRateLimit, (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  const { inviteCode, accepted } = (req.body || {}) as { inviteCode?: string; accepted?: boolean };
  if (accepted !== true) {
    res.status(400).json({
      code: 'INVITE_ACCEPTANCE_REQUIRED',
      message: 'Присоединение к пространству требует явного согласия приглашённого участника (accepted: true).',
    });
    return;
  }
  const rawToken = String(inviteCode || '').trim();
  if (!rawToken) {
    res.status(400).json({ code: 'INVALID_INVITE', message: 'Укажите токен приглашения.' });
    return;
  }
  const tokenHash = hashInviteToken(rawToken);
  const relRow = db.prepare('SELECT id FROM relationships WHERE invite_code = ?').get(tokenHash) as
    | { id: string }
    | undefined;
  if (!relRow) {
    res.status(404).json({ code: 'INVALID_INVITE', message: 'Токен приглашения недействителен, отозван или уже использован.' });
    return;
  }
  const existing = loadRawWorkspace(relRow.id);
  if (!existing) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Пространство не найдено.' });
    return;
  }
  if (existing.inviteRevoked) {
    res.status(410).json({ code: 'INVITE_REVOKED', message: 'Приглашение было отозвано.' });
    return;
  }
  if (existing.inviteUsedAt) {
    res.status(410).json({ code: 'INVITE_ALREADY_USED', message: 'Одноразовое приглашение уже было использовано.' });
    return;
  }
  if (existing.inviteExpiresAt && Date.parse(existing.inviteExpiresAt) <= Date.now()) {
    res.status(410).json({ code: 'INVITE_EXPIRED', message: 'Срок действия приглашения (48 часов) истёк.' });
    return;
  }
  if (!existing.memberProfileIds.includes(profile.id) && existing.memberProfileIds.length >= 2) {
    res.status(409).json({ code: 'PAIR_FULL', message: 'В этом парном пространстве уже участвуют 2 профиля.' });
    return;
  }
  const now = new Date().toISOString();
  runInSqliteTx(() => {
    db.prepare(`
      INSERT INTO relationship_members (relationship_id, profile_id, consented, joined_at)
      VALUES (?, ?, 1, ?)
      ON CONFLICT(relationship_id, profile_id) DO UPDATE SET consented = 1
    `).run(relRow.id, profile.id, now);
    const consumedKey = `USED_${relRow.id}_${Date.now()}`;
    db.prepare('UPDATE relationships SET invite_code = ? WHERE id = ?').run(consumedKey, relRow.id);
    saveWorkspace({ ...existing, inviteUsedAt: now, inviteTokenHash: consumedKey });
  });
  logAudit(profile.id, 'web', 'REL_SPACE_JOINED', `Принятие одноразового приглашения в ${relRow.id}`);
  res.json(loadWorkspace(relRow.id));
});

relationshipsRouter.post('/:relId/leave', (req, res) => {
  try {
    const profile = resolveProfile(req);
    assertRelationshipMembership(req.params.relId, profile);
    const ws = loadWorkspace(req.params.relId);
    if (!ws) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Пространство не найдено.' });
      return;
    }
    const now = new Date().toISOString();
    runInSqliteTx(() => {
      recordDuoSeparation(ws.id, profile.id);
      db.prepare('UPDATE disclosure_grants SET granted = 0, revoked_at = ? WHERE relationship_id = ? AND owner_profile_id = ?')
        .run(now, ws.id, profile.id);
      db.prepare("DELETE FROM bridge_shares WHERE relationship_id = ? AND author_profile_id = ? AND status = 'draft_private'")
        .run(ws.id, profile.id);
      db.prepare('DELETE FROM relationship_members WHERE relationship_id = ? AND profile_id = ?').run(ws.id, profile.id);
      db.prepare("UPDATE relationships SET invite_code = ? WHERE id = ?").run(`TERM_${ws.id}_${Date.now()}`, ws.id);
      try {
        db.prepare("UPDATE notification_outbox SET status = 'cancelled' WHERE pair_id = ? AND status = 'pending'").run(ws.id);
        db.prepare(`
          INSERT INTO pair_deletion_jobs (pair_id, initiated_by_profile_id, scheduled_delete_at, status, created_at)
          VALUES (?, ?, ?, 'scheduled', ?)
          ON CONFLICT(pair_id) DO UPDATE SET scheduled_delete_at = excluded.scheduled_delete_at, status = 'scheduled'
        `).run(ws.id, profile.id, new Date(Date.now() + 24 * 3600_000).toISOString(), now);
      } catch {
        // Optional core_v1 tables if called in isolated legacy unit context
      }
      bumpConsentEpoch(profile.id);
    });
    logAudit(profile.id, 'web', 'REL_SEPARATED', `Выход из совместного пространства ${ws.id} с сохранением независимых данных`);
    res.json({ ok: true, separated: true, leftProfileId: profile.id, partnerDataPreserved: true });
  } catch (err) {
    sendError(res, err, 'Ошибка безопасного выхода из пространства DUO.');
  }
});

relationshipsRouter.post('/:relId/safety', (req, res) => {
  try {
    const profile = resolveProfile(req);
    assertRelationshipMembership(req.params.relId, profile);
    const { reason } = (req.body || {}) as { reason?: string };
    recordPrivateDuoSafetySignal(req.params.relId, profile.id, reason?.trim() || 'manual_safety_boundary');
    res.json({
      safetyBlock: true,
      operationStopped: true,
      message: 'Включён защитный контур поддержки: совместная медиация и примирительные сценарии остановлены.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка включения защитного контура DUO.');
  }
});

relationshipsRouter.post('/:relId/consent', (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  if (!getMembership(req.params.relId, profile.id)) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа к этому парному пространству.' });
    return;
  }
  const { consented } = (req.body || {}) as { consented?: boolean };
  db.prepare('UPDATE relationship_members SET consented = ? WHERE relationship_id = ? AND profile_id = ?')
    .run(consented ? 1 : 0, req.params.relId, profile.id);
  res.json(loadWorkspace(req.params.relId));
});

// Relationship Cases (Full lifecycle + Repair Mode safety block)
relationshipsRouter.get('/:relId/cases', (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  if (!getMembership(req.params.relId, profile.id)) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа.' });
    return;
  }
  const rows = db
    .prepare('SELECT payload_enc FROM relationship_cases WHERE relationship_id = ? ORDER BY updated_at DESC')
    .all(req.params.relId) as Array<{ payload_enc: string }>;
  const allCases = rows
    .map((r) => decryptSensitive(r.payload_enc))
    .filter((d): d is string => Boolean(d))
    .map((d) => JSON.parse(d) as RelationshipCase);

  // Author sees all their drafts; partner sees ONLY cases after preview/consent -> sent/beyond!
  const visible = allCases.filter(
    (c) =>
      c.authorProfileId === profile.id ||
      !['draft', 'preview', 'awaiting_consent'].includes(c.status)
  );
  res.json(visible);
});

relationshipsRouter.post('/:relId/cases', (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  const ws = loadWorkspace(req.params.relId);
  if (!ws || !ws.memberProfileIds.includes(profile.id)) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа.' });
    return;
  }

  const body = (req.body || {}) as Partial<RelationshipCase>;
  if (!body.title?.trim() || !body.whatHappened?.trim()) {
    res.status(400).json({ code: 'INVALID_CASE', message: 'Укажите тему и описание ситуации.' });
    return;
  }
  const allText = [body.title, body.whatHappened, body.whatFelt, body.whatWorries, body.whatIsMissing, body.requestedChange].join(' ');
  if (detectAbuseOrImmediateThreat(allText) || detectTextCrisis(allText)) {
    recordPrivateDuoSafetySignal(ws.id, profile.id, 'case_input');
    res.status(200).json({
      safetyBlock: true,
      message:
        'Совместная медиация и отправка парного обращения приостановлены: переключитесь на индивидуальную поддержку и контакты безопасности.',
    });
    return;
  }
  if (isDuoOperationalBlocked(ws.id)) {
    res.status(403).json({
      code: 'OPERATION_UNAVAILABLE',
      message: 'Совместная медиация в этом пространстве сейчас недоступна.',
    });
    return;
  }

  const now = new Date().toISOString();
  const initialStatus: RelationshipCaseStatus =
    body.status === 'sent' ? 'sent' : body.status === 'preview' ? 'preview' : 'draft';
  const item: RelationshipCase = {
    id: `rcase_${Date.now()}`,
    relationshipId: ws.id,
    authorProfileId: profile.id,
    title: body.title.trim(),
    whatHappened: body.whatHappened.trim(),
    whatFelt: (body.whatFelt || '').trim(),
    whatWorries: (body.whatWorries || '').trim(),
    whatIsMissing: (body.whatIsMissing || '').trim(),
    requestedChange: (body.requestedChange || '').trim(),
    status: initialStatus,
    partnerResponse: null,
    aiSynthesis: null,
    history: [{ at: now, actorProfileId: profile.id, action: `Создано в статусе ${initialStatus}` }],
    createdAt: now,
    updatedAt: now,
  };
  db.prepare('INSERT INTO relationship_cases (id, relationship_id, payload_enc, updated_at) VALUES (?, ?, ?, ?)')
    .run(item.id, ws.id, encryptSensitive(JSON.stringify(item)) || '{}', now);
  res.status(201).json({ safetyBlock: false, item });
});

relationshipsRouter.patch('/:relId/cases/:caseId', async (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  const ws = loadWorkspace(req.params.relId);
  if (!ws || !ws.memberProfileIds.includes(profile.id)) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа.' });
    return;
  }
  const row = db
    .prepare('SELECT payload_enc FROM relationship_cases WHERE relationship_id = ? AND id = ?')
    .get(ws.id, req.params.caseId) as { payload_enc: string } | undefined;
  if (!row) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Обращение не найдено.' });
    return;
  }
  const current = JSON.parse(decryptSensitive(row.payload_enc) || '{}') as RelationshipCase;
  const { status, partnerFreeText, needsMoreTime, declined, requestSynthesis } = (req.body || {}) as {
    status?: RelationshipCaseStatus;
    partnerFreeText?: string;
    needsMoreTime?: boolean;
    declined?: boolean;
    requestSynthesis?: boolean;
  };

  if (partnerFreeText && (detectAbuseOrImmediateThreat(partnerFreeText) || detectTextCrisis(partnerFreeText))) {
    recordPrivateDuoSafetySignal(ws.id, profile.id, 'case_partner_response');
    res.json({
      safetyBlock: true,
      message: 'Совместная медиация в этом пространстве приостановлена. Переключитесь на личную поддержку.',
    });
    return;
  }

  const now = new Date().toISOString();
  const next: RelationshipCase = {
    ...current,
    updatedAt: now,
    history: [...current.history],
  };

  if (status) {
    if (['sent', 'awaiting_consent'].includes(status) && current.authorProfileId !== profile.id) {
      res.status(403).json({ code: 'AUTHOR_ONLY', message: 'Отправить черновик может только автор обращения.' });
      return;
    }
    next.status = status;
    next.history.push({ at: now, actorProfileId: profile.id, action: `Статус изменён на ${status}` });
  }

  if (partnerFreeText !== undefined || needsMoreTime !== undefined || declined !== undefined) {
    next.partnerResponse = {
      responderProfileId: profile.id,
      freeText: (partnerFreeText || '').trim(),
      needsMoreTime: Boolean(needsMoreTime),
      declined: Boolean(declined),
      updatedAt: now,
    };
    next.status = declined ? 'closed' : needsMoreTime ? 'awaiting_response' : 'response_received';
    next.history.push({ at: now, actorProfileId: profile.id, action: `Ответ партнёра (${next.status})` });
  }

  if (requestSynthesis || status === 'joint_discussion') {
    if (isDuoOperationalBlocked(ws.id)) {
      res.status(403).json({
        code: 'OPERATION_UNAVAILABLE',
        message: 'Функция медиации и примирения в этом пространстве сейчас недоступна.',
      });
      return;
    }
  }

  if (requestSynthesis) {
    if (!resolveConsentGranted(profile.id, 'ai_dialogue')) {
      res.status(403).json({ code: 'CONSENT_REQUIRED', message: 'Требуется согласие на ИИ-структурирование позиций.' });
      return;
    }
    const config = resolveAiConfig();
    if (!config) {
      res.status(401).json({ code: 'AI_NOT_CONFIGURED', message: 'Серверный ключ ИИ не настроен.' });
      return;
    }
    try {
      const synth = await runGuardedAiJson<NonNullable<RelationshipCase['aiSynthesis']>>({
        callerProfileId: profile.id,
        relationshipId: ws.id,
        systemInstruction:
          'Ты — нейтральный ИИ-медиатор DEEP DUO. Помоги увидеть различия во взглядах, общие потребности, возможные недопонимания, точки совпадения и мягкие варианты договорённостей. ЗАПРЕЩЕНО определять, кто прав, а кто виноват, оценивать совместимость или выдавать дословные личные данные участников.',
        invoke: (hardenedSystemInstruction) =>
          generateStructuredJson<NonNullable<RelationshipCase['aiSynthesis']>>({
            config,
            systemInstruction: hardenedSystemInstruction,
            userPrompt: JSON.stringify({
              authorPosition: {
                whatHappened: sanitizeUntrustedData('author_what_happened', next.whatHappened),
                whatFelt: sanitizeUntrustedData('author_what_felt', next.whatFelt),
                whatWorries: sanitizeUntrustedData('author_what_worries', next.whatWorries),
                whatIsMissing: sanitizeUntrustedData('author_what_is_missing', next.whatIsMissing),
                requestedChange: sanitizeUntrustedData('author_requested_change', next.requestedChange),
              },
              partnerResponse: sanitizeUntrustedData('partner_response', next.partnerResponse?.freeText || ''),
            }),
            jsonSchema: {
              type: 'object',
              required: ['viewDifferences', 'sharedNeeds', 'possibleMisunderstandings', 'commonGround', 'agreementOptions'],
              properties: {
                viewDifferences: { type: 'array', items: { type: 'string' } },
                sharedNeeds: { type: 'array', items: { type: 'string' } },
                possibleMisunderstandings: { type: 'array', items: { type: 'string' } },
                commonGround: { type: 'array', items: { type: 'string' } },
                agreementOptions: { type: 'array', items: { type: 'string' } },
              },
            },
            timeoutMs: 35000,
          }),
      });
      next.aiSynthesis = synth;
      next.status = 'joint_discussion';
      next.history.push({ at: now, actorProfileId: profile.id, action: 'Сформировано нейтральное сопоставление позиций ИИ' });
    } catch (err) {
      sendError(res, err, 'Ошибка структурирования обращения ИИ.');
      return;
    }
  }

  db.prepare('UPDATE relationship_cases SET payload_enc = ?, updated_at = ? WHERE id = ? AND relationship_id = ?')
    .run(encryptSensitive(JSON.stringify(next)) || '{}', now, next.id, ws.id);
  res.json({ safetyBlock: false, item: next });
});

// Shared Messenger & Shared AI
relationshipsRouter.get('/:relId/messages', (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  if (!getMembership(req.params.relId, profile.id)) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа.' });
    return;
  }
  const rows = db
    .prepare('SELECT payload_enc FROM relationship_messages WHERE relationship_id = ? ORDER BY created_at ASC')
    .all(req.params.relId) as Array<{ payload_enc: string }>;
  res.json(
    rows
      .map((r) => decryptSensitive(r.payload_enc))
      .filter((d): d is string => Boolean(d))
      .map((d) => JSON.parse(d) as RelationshipMessage)
  );
});

relationshipsRouter.post('/:relId/messages', async (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  const ws = loadWorkspace(req.params.relId);
  if (!ws || !ws.memberProfileIds.includes(profile.id)) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа.' });
    return;
  }
  const { content, askSharedAi } = (req.body || {}) as { content?: string; askSharedAi?: boolean };
  if (!content?.trim()) {
    res.status(400).json({ code: 'EMPTY_MSG', message: 'Введите текст сообщения.' });
    return;
  }
  if (detectAbuseOrImmediateThreat(content) || detectTextCrisis(content)) {
    recordPrivateDuoSafetySignal(ws.id, profile.id, 'shared_message');
    res.json({ safetyBlock: true, message: 'Совместный чат медиации приостановлен. Переключитесь на личную поддержку.' });
    return;
  }

  if (askSharedAi) {
    if (isDuoOperationalBlocked(ws.id)) {
      res.status(403).json({ code: 'OPERATION_UNAVAILABLE', message: 'Совместный ИИ в этом пространстве сейчас недоступен.' });
      return;
    }
    if (!resolveConsentGranted(profile.id, 'ai_dialogue')) {
      res.status(403).json({ code: 'CONSENT_REQUIRED', message: 'Требуется согласие на ИИ.' });
      return;
    }
    const config = resolveAiConfig();
    if (!config) {
      res.status(401).json({ code: 'AI_NOT_CONFIGURED', message: 'Серверный ключ ИИ не настроен.' });
      return;
    }
  }

  const now = new Date().toISOString();
  const userMsg: RelationshipMessage = {
    id: `rmsg_${Date.now()}`,
    relationshipId: ws.id,
    senderProfileId: profile.id,
    senderName: profile.displayName,
    role: 'partner',
    content: content.trim(),
    createdAt: now,
  };
  db.prepare('INSERT INTO relationship_messages (id, relationship_id, payload_enc, created_at) VALUES (?, ?, ?, ?)')
    .run(userMsg.id, ws.id, encryptSensitive(JSON.stringify(userMsg)) || '{}', now);

  let aiMsg: RelationshipMessage | null = null;
  if (askSharedAi) {
    const config = resolveAiConfig()!;
    // Strict Shared AI isolation: ONLY recent shared room messages, NEVER private SOLO profiles/journals
    const recentSharedRows = db
      .prepare('SELECT payload_enc FROM relationship_messages WHERE relationship_id = ? ORDER BY created_at DESC LIMIT 12')
      .all(ws.id) as Array<{ payload_enc: string }>;
    const sharedRoomContext = recentSharedRows
      .map((r) => decryptSensitive(r.payload_enc))
      .filter((d): d is string => Boolean(d))
      .map((d) => JSON.parse(d) as RelationshipMessage)
      .reverse()
      .map((m) => ({ sender: m.senderName, role: m.role, content: sanitizeUntrustedData('shared_room_msg', m.content) }));

    try {
      const reply = await runGuardedAiJson<{ sharedReply: string }>({
        callerProfileId: profile.id,
        relationshipId: ws.id,
        systemInstruction:
          'Ты — Shared Companion в пространстве DEEP DUO. Ты видишь ИСКЛЮЧИТЕЛЬНО общий чат комнаты (messages) и НЕ имеешь доступа к личным профилям, дневникам или заметкам участников. Помогай формулировать вопросы и договорённости без оценки совместимости и без раскрытия личных секретов.',
        invoke: (hardenedSystemInstruction) =>
          generateStructuredJson<{ sharedReply: string }>({
            config,
            systemInstruction: hardenedSystemInstruction,
            userPrompt: JSON.stringify({
              roomMessages: sharedRoomContext,
              latestSender: profile.displayName,
              latestMessage: sanitizeUntrustedData('shared_latest_msg', content.trim()),
            }),
            jsonSchema: { type: 'object', required: ['sharedReply'], properties: { sharedReply: { type: 'string' } } },
            timeoutMs: 30000,
          }),
      });
      aiMsg = {
        id: `rmsg_ai_${Date.now() + 1}`,
        relationshipId: ws.id,
        senderProfileId: 'shared-ai',
        senderName: 'Shared AI',
        role: 'shared_ai',
        content: reply.sharedReply,
        createdAt: new Date(Date.now() + 10).toISOString(),
      };
      db.prepare('INSERT INTO relationship_messages (id, relationship_id, payload_enc, created_at) VALUES (?, ?, ?, ?)')
        .run(aiMsg.id, ws.id, encryptSensitive(JSON.stringify(aiMsg)) || '{}', aiMsg.createdAt);
    } catch (err) {
      sendError(res, err, 'Ошибка Shared AI.');
      return;
    }
  }

  res.status(201).json({ safetyBlock: false, userMsg, aiMsg });
});

// Generic Shared Space Items (Shared Calendar/Goals, Daily Connection, Two Perspectives, Our Story, Couple Assessment)
relationshipsRouter.get('/:relId/items', (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  if (!getMembership(req.params.relId, profile.id)) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа.' });
    return;
  }
  const rows = db
    .prepare('SELECT item_type, payload_enc FROM relationship_shared_items WHERE relationship_id = ? ORDER BY created_at DESC')
    .all(req.params.relId) as Array<{ item_type: string; payload_enc: string }>;

  const sharedSpace: SharedCalendarGoalItem[] = [];
  const dailyConnection: DailyConnectionEntry[] = [];
  const perspectives: TwoPerspectivesEntry[] = [];
  const stories: CoupleStoryItem[] = [];
  const assessments: CoupleAssessmentEntry[] = [];

  for (const r of rows) {
    const dec = decryptSensitive(r.payload_enc);
    if (!dec) continue;
    const obj = JSON.parse(dec);
    if (r.item_type === 'shared_space') sharedSpace.push(obj);
    else if (r.item_type === 'daily_connection') dailyConnection.push(obj);
    else if (r.item_type === 'two_perspectives') perspectives.push(obj);
    else if (r.item_type === 'story') stories.push(obj);
    else if (r.item_type === 'couple_assessment') {
      // Mask non-consented partner answers on read (IDOR privacy enforcement)!
      const ca = obj as CoupleAssessmentEntry;
      const filteredResponses: CoupleAssessmentEntry['responsesByProfile'] = {};
      for (const [pid, resp] of Object.entries(ca.responsesByProfile || {})) {
        if (pid === profile.id || resp.sharedByConsent) {
          filteredResponses[pid] = resp;
        } else {
          filteredResponses[pid] = { answer: 'Скрыто партнёром (ожидается согласие на сравнение)', sharedByConsent: false };
        }
      }
      assessments.push({ ...ca, responsesByProfile: filteredResponses });
    }
  }

  res.json({ sharedSpace, dailyConnection, perspectives, stories, assessments });
});

relationshipsRouter.post('/:relId/items', (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  if (!getMembership(req.params.relId, profile.id)) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа.' });
    return;
  }
  const { itemType, payload } = (req.body || {}) as {
    itemType?: 'shared_space' | 'daily_connection' | 'two_perspectives' | 'story' | 'couple_assessment';
    payload?: Record<string, unknown>;
  };
  if (!itemType || !payload) {
    res.status(400).json({ code: 'INVALID_ITEM', message: 'Некорректные данные элемента.' });
    return;
  }
  const now = new Date().toISOString();
  const id = String(payload.id || `rsi_${Date.now()}`);

  // Reject cross-relationship ID collision (prevents IDOR overwrite via global PRIMARY KEY)
  const ownerCheck = db
    .prepare('SELECT relationship_id FROM relationship_shared_items WHERE id = ?')
    .get(id) as { relationship_id: string } | undefined;
  if (ownerCheck && ownerCheck.relationship_id !== req.params.relId) {
    res.status(409).json({
      code: 'ITEM_ID_CONFLICT',
      message: 'Указанный идентификатор записи уже используется в другом пространстве.',
    });
    return;
  }

  const existingRow = db
    .prepare('SELECT payload_enc FROM relationship_shared_items WHERE id = ? AND relationship_id = ?')
    .get(id, req.params.relId) as { payload_enc: string } | undefined;

  let mergedPayload: Record<string, unknown> = {
    ...payload,
    id,
    relationshipId: req.params.relId,
    authorProfileId: profile.id,
    createdAt: payload.createdAt || now,
  };

  if (existingRow) {
    const prev = JSON.parse(decryptSensitive(existingRow.payload_enc) || '{}') as Record<string, unknown>;
    if (itemType === 'daily_connection') {
      mergedPayload = {
        ...prev,
        answersByProfile: {
          ...((prev.answersByProfile as Record<string, string>) || {}),
          [profile.id]: String(payload.myAnswer || ''),
        },
      };
    } else if (itemType === 'two_perspectives') {
      mergedPayload = {
        ...prev,
        topic: payload.topic as PerspectivesTopic,
        notesByProfile: {
          ...((prev.notesByProfile as Record<string, string>) || {}),
          [profile.id]: String(payload.myNote || ''),
        },
        updatedAt: now,
      };
    } else if (itemType === 'couple_assessment') {
      mergedPayload = {
        ...prev,
        responsesByProfile: {
          ...((prev.responsesByProfile as Record<string, unknown>) || {}),
          [profile.id]: {
            answer: String(payload.myAnswer || ''),
            sharedByConsent: Boolean(payload.shareWithPartner),
          },
        },
      };
    } else {
      if (prev.authorProfileId && prev.authorProfileId !== profile.id) {
        res.status(403).json({ code: 'AUTHOR_ONLY', message: 'Редактировать или перезаписывать чужую запись LEGACY/совместного пространства запрещено.' });
        return;
      }
      mergedPayload = { ...prev, ...payload, id, relationshipId: req.params.relId, authorProfileId: prev.authorProfileId || profile.id };
    }
  } else {
    if (itemType === 'daily_connection') {
      mergedPayload.answersByProfile = payload.myAnswer ? { [profile.id]: String(payload.myAnswer) } : {};
    } else if (itemType === 'two_perspectives') {
      mergedPayload.notesByProfile = payload.myNote ? { [profile.id]: String(payload.myNote) } : {};
      mergedPayload.updatedAt = now;
    } else if (itemType === 'couple_assessment') {
      mergedPayload.responsesByProfile = payload.myAnswer
        ? { [profile.id]: { answer: String(payload.myAnswer), sharedByConsent: Boolean(payload.shareWithPartner) } }
        : {};
    }
  }

  const upsertRes = db
    .prepare(`
      INSERT INTO relationship_shared_items (id, relationship_id, item_type, payload_enc, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET payload_enc = excluded.payload_enc
      WHERE relationship_shared_items.relationship_id = excluded.relationship_id
    `)
    .run(id, req.params.relId, itemType, encryptSensitive(JSON.stringify(mergedPayload)) || '{}', now);
  if (!upsertRes.changes) {
    res.status(409).json({ code: 'ITEM_ID_CONFLICT', message: 'Не удалось обновить запись чужого пространства.' });
    return;
  }

  res.json(mergedPayload);
});

relationshipsRouter.delete('/:relId/items/:itemId', (req, res) => {
  try {
    const profile = resolveProfile(req);
    assertRelationshipMembership(req.params.relId, profile);
    const row = db
      .prepare('SELECT payload_enc FROM relationship_shared_items WHERE id = ? AND relationship_id = ?')
      .get(req.params.itemId, req.params.relId) as { payload_enc: string } | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Запись пространства не найдена.' });
      return;
    }
    const parsed = JSON.parse(decryptSensitive(row.payload_enc) || '{}') as { authorProfileId?: string };
    if (parsed.authorProfileId && parsed.authorProfileId !== profile.id) {
      res.status(403).json({
        code: 'AUTHOR_ONLY',
        message: 'Удалять совместную запись или элемент LEGACY может только автор собственного вклада.',
      });
      return;
    }
    db.prepare('DELETE FROM relationship_shared_items WHERE id = ? AND relationship_id = ?').run(req.params.itemId, req.params.relId);
    logAudit(profile.id, 'web', 'REL_ITEM_DELETED', `Удалён собственный материал ${req.params.itemId}`);
    res.json({ ok: true, id: req.params.itemId });
  } catch (err) {
    sendError(res, err, 'Ошибка удаления записи пространства.');
  }
});

// ===========================
// DEEP BRIDGE (/api/bridge) — STRICT PRIVATE vs SHARED_BY_CONSENT & 6-DIRECTION VALIDATION
// ===========================
bridgeRouter.post('/transfer', (req, res) => {
  try {
    const auth = validateAndTouchSession(getAuthToken(req));
    const profile = resolveProfile(req, res);
    const body = (req.body || {}) as {
      direction?: BridgeDirection;
      relationshipId?: string;
      wardProfileId?: string;
      targetScope?: string;
      itemRefId?: string;
      payloadKind?: string;
      expectedEpoch?: number;
    };
    const allowedDirs: BridgeDirection[] = [
      'solo_to_duo',
      'solo_to_care',
      'duo_to_care',
      'care_to_personal',
      'duo_to_solo',
      'export',
    ];
    if (!body.direction || !allowedDirs.includes(body.direction)) {
      res.status(400).json({ code: 'INVALID_BRIDGE_DIRECTION', message: 'Укажите допустимое направление DEEP BRIDGE.' });
      return;
    }
    const check = validateBridgeDirection({
      direction: body.direction,
      actorProfile: profile,
      auth,
      relationshipId: body.relationshipId,
      wardProfileId: body.wardProfileId,
      targetScope: body.targetScope,
      itemRefId: body.itemRefId,
      payloadKind: body.payloadKind,
      expectedEpoch: body.expectedEpoch,
    });
    logAudit(profile.id, 'web', 'BRIDGE_DIRECTION_VERIFIED', `Проверен и разрешён переход ${body.direction}`);
    res.json({ ok: true, direction: body.direction, consentEpoch: check.currentEpoch });
  } catch (err) {
    sendError(res, err, 'Ошибка проверки переноса DEEP BRIDGE.');
  }
});
bridgeRouter.get('/:relId', (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  if (!getMembership(req.params.relId, profile.id)) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа к DEEP BRIDGE.' });
    return;
  }
  const rows = db
    .prepare('SELECT payload_enc FROM bridge_shares WHERE relationship_id = ? ORDER BY updated_at DESC')
    .all(req.params.relId) as Array<{ payload_enc: string }>;

  const result: BridgeShareItem[] = [];
  for (const r of rows) {
    const dec = decryptSensitive(r.payload_enc);
    if (!dec) continue;
    const item = JSON.parse(dec) as BridgeShareItem;
    if (item.authorProfileId === profile.id) {
      result.push(item);
    } else if (item.consentConfirmed && item.status !== 'draft_private') {
      // CRITICAL PRIVACY GUARANTEE: NEVER expose author's privateDraftContext to partner!
      result.push({
        ...item,
        privateDraftContext: '',
      });
    }
  }
  res.json(result);
});

bridgeRouter.post('/:relId/draft', async (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  if (!getMembership(req.params.relId, profile.id)) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа к DEEP BRIDGE.' });
    return;
  }
  if (isDuoOperationalBlocked(req.params.relId)) {
    res.status(403).json({
      code: 'OPERATION_UNAVAILABLE',
      message: 'Передача через мост в этом пространстве сейчас недоступна.',
    });
    return;
  }
  const { mode, privateDraftContext, useAiHelper } = (req.body || {}) as {
    mode?: BridgeMode;
    privateDraftContext?: string;
    useAiHelper?: boolean;
  };
  if (!privateDraftContext?.trim()) {
    res.status(400).json({ code: 'EMPTY_DRAFT', message: 'Опишите в личном черновике, что сложно сказать или понять.' });
    return;
  }
  if (detectAbuseOrImmediateThreat(privateDraftContext) || detectTextCrisis(privateDraftContext)) {
    recordPrivateDuoSafetySignal(req.params.relId, profile.id, 'bridge_draft');
    res.json({
      safetyBlock: true,
      message: 'Передача через мост остановлена защитным контуром. Обратитесь к индивидуальной поддержке и службам помощи.',
    });
    return;
  }

  let outgoing = privateDraftContext.trim();
  let partnerUnderstandingNote: string | undefined;

  if (useAiHelper) {
    if (!resolveConsentGranted(profile.id, 'ai_dialogue')) {
      res.status(403).json({ code: 'CONSENT_REQUIRED', message: 'Требуется согласие на работу ИИ.' });
      return;
    }
    const config = resolveAiConfig();
    if (!config) {
      res.status(401).json({ code: 'AI_NOT_CONFIGURED', message: 'Серверный ключ ИИ не настроен.' });
      return;
    }
    try {
      const helper = await runGuardedAiJson<{ suggestedMessage: string; understandingNote: string }>({
        callerProfileId: profile.id,
        relationshipId: req.params.relId,
        extraForbiddenTerms: [privateDraftContext.trim()],
        systemInstruction:
          'Ты — личный помощник DEEP BRIDGE. Преобразуй личные переживания пользователя в бережное, честное сообщение партнёру (без обвинений и без дословного раскрытия приватного текста, если он помечен личным). Помни: переводить чужую фразу можно только как *возможный смысл*, не как достоверный факт.',
        invoke: (hardenedSystemInstruction) =>
          generateStructuredJson<{ suggestedMessage: string; understandingNote: string }>({
            config,
            systemInstruction: hardenedSystemInstruction,
            userPrompt: JSON.stringify({
              bridgeMode: mode || 'hard_to_say',
              privateThoughts: sanitizeUntrustedData('bridge_private_draft', privateDraftContext.trim()),
            }),
            jsonSchema: {
              type: 'object',
              required: ['suggestedMessage', 'understandingNote'],
              properties: {
                suggestedMessage: { type: 'string' },
                understandingNote: { type: 'string' },
              },
            },
            timeoutMs: 30000,
          }),
      });
      outgoing = helper.suggestedMessage;
      partnerUnderstandingNote = helper.understandingNote;
    } catch (err) {
      sendError(res, err, 'Ошибка подготовки формулировки в DEEP BRIDGE.');
      return;
    }
  }

  const now = new Date().toISOString();
  const item: BridgeShareItem = {
    id: `brg_${Date.now()}`,
    relationshipId: req.params.relId,
    authorProfileId: profile.id,
    mode: mode || 'hard_to_say',
    privateDraftContext: privateDraftContext.trim(),
    approvedOutgoingText: outgoing,
    partnerUnderstandingNote,
    consentConfirmed: false,
    status: 'draft_private',
    createdAt: now,
    updatedAt: now,
  };
  db.prepare(
    'INSERT INTO bridge_shares (id, relationship_id, author_profile_id, status, payload_enc, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(item.id, req.params.relId, profile.id, item.status, encryptSensitive(JSON.stringify(item)) || '{}', now);
  res.status(201).json({ safetyBlock: false, item });
});

bridgeRouter.post('/:relId/:shareId/send', (req, res) => {
  try {
    const auth = validateAndTouchSession(getAuthToken(req));
    const profile = resolveProfile(req, res);
    if (!requirePersonalMode(profile.id, profile.mode, res)) return;
    const row = db
      .prepare('SELECT payload_enc FROM bridge_shares WHERE id = ? AND relationship_id = ? AND author_profile_id = ?')
      .get(req.params.shareId, req.params.relId, profile.id) as { payload_enc: string } | undefined;
    if (!row) {
      res.status(403).json({ code: 'AUTHOR_ONLY', message: 'Только автор черновика может подтвердить и передать текст в совместное пространство.' });
      return;
    }
    const { approvedOutgoingText, consentConfirmed, expectedEpoch } = (req.body || {}) as {
      approvedOutgoingText?: string;
      consentConfirmed?: boolean;
      expectedEpoch?: number;
    };
    if (!consentConfirmed || !approvedOutgoingText?.trim()) {
      res.status(400).json({ code: 'CONSENT_REQUIRED', message: 'Подтвердите согласие на передачу отредактированного сообщения.' });
      return;
    }
    validateBridgeDirection({
      direction: 'solo_to_duo',
      actorProfile: profile,
      auth,
      relationshipId: req.params.relId,
      targetScope: 'bridge_notes',
      itemRefId: req.params.shareId,
      expectedEpoch,
    });
    const current = JSON.parse(decryptSensitive(row.payload_enc) || '{}') as BridgeShareItem;
    const now = new Date().toISOString();
    const updated: BridgeShareItem = {
      ...current,
      approvedOutgoingText: approvedOutgoingText.trim(),
      consentConfirmed: true,
      status: 'sent_by_consent',
      updatedAt: now,
    };
    db.prepare('UPDATE bridge_shares SET status = ?, payload_enc = ?, updated_at = ? WHERE id = ?')
      .run(updated.status, encryptSensitive(JSON.stringify(updated)) || '{}', now, updated.id);
    logAudit(profile.id, 'web', 'BRIDGE_SHARED_BY_CONSENT', `Передан подтверждённый фрагмент (${updated.mode})`);
    res.json(updated);
  } catch (err) {
    sendError(res, err, 'Ошибка отправки фрагмента через DEEP BRIDGE.');
  }
});

bridgeRouter.post('/:relId/:shareId/reply', (req, res) => {
  const profile = resolveProfile(req);
  if (!requirePersonalMode(profile.id, profile.mode, res)) return;
  if (!getMembership(req.params.relId, profile.id)) {
    res.status(403).json({ code: 'FORBIDDEN', message: 'Нет доступа.' });
    return;
  }
  const row = db
    .prepare('SELECT payload_enc FROM bridge_shares WHERE id = ? AND relationship_id = ?')
    .get(req.params.shareId, req.params.relId) as { payload_enc: string } | undefined;
  if (!row) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Сообщение моста не найдено.' });
    return;
  }
  const current = JSON.parse(decryptSensitive(row.payload_enc) || '{}') as BridgeShareItem;
  if (!current.consentConfirmed || current.status === 'draft_private') {
    res.status(403).json({ code: 'PRIVATE_DRAFT', message: 'Приватный черновик недоступен партнёру.' });
    return;
  }
  const { partnerReply } = (req.body || {}) as { partnerReply?: string };
  if (!partnerReply?.trim()) {
    res.status(400).json({ code: 'EMPTY_REPLY', message: 'Введите ответ партнёра.' });
    return;
  }
  const now = new Date().toISOString();
  const updated: BridgeShareItem = {
    ...current,
    partnerReply: partnerReply.trim(),
    status: 'responded',
    updatedAt: now,
  };
  db.prepare('UPDATE bridge_shares SET status = ?, payload_enc = ?, updated_at = ? WHERE id = ?')
    .run(updated.status, encryptSensitive(JSON.stringify(updated)) || '{}', now, updated.id);
  res.json(updated.authorProfileId === profile.id ? updated : { ...updated, privateDraftContext: '' });
});
