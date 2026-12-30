import crypto from 'node:crypto';
import express from 'express';
import { runCanonicalAiAssist } from '../aiOrchestrator';
import { decryptSensitive, encryptSensitive } from '../crypto';
import { db, exportProfileData, logAudit } from '../db';
import { resolveProfile, sendError } from '../middleware';
import { detectAbuseOrImmediateThreat, detectTextCrisis } from '../safety';
import {
  bumpConsentEpoch,
  getConsentEpoch,
  recordPrivateDuoSafetySignal,
  runInSqliteTx,
  SecurityHttpError,
  validateMediaBinarySignature,
} from '../security/core';
import { stripImageMetadata } from '../security/mediaMetadata';

export const apiV1Router = express.Router();

const DEFAULT_PAGE_LIMIT = 30;
const MAX_MOMENT_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const V1_HYPOTHESIS_STATUSES = [
  'proposed',
  'awaiting_review',
  'accepted_interpretation',
  'rejected',
  'needs_more_evidence',
  'expired',
  'superseded',
] as const;

function inviteTtlMinutes(): number {
  const n = Number(process.env.V1_INVITE_TTL_MINUTES || 15);
  return Number.isFinite(n) && n >= 1 ? Math.min(2880, n) : 15;
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(`v1inv:${raw.trim()}`).digest('hex');
}

function isBlockedBetween(profileA: string, profileB: string): boolean {
  const row = db
    .prepare(
      'SELECT 1 FROM account_blocks WHERE (blocker_profile_id = ? AND blocked_profile_id = ?) OR (blocker_profile_id = ? AND blocked_profile_id = ?)'
    )
    .get(profileA, profileB, profileB, profileA);
  return Boolean(row);
}

function hasActivePairForProfile(profileId: string): boolean {
  const row = db
    .prepare("SELECT id FROM v1_pairs WHERE status = 'active' AND (participant_a_id = ? OR participant_b_id = ?)")
    .get(profileId, profileId);
  return Boolean(row);
}

function requireActivePairMember(pairId: string, profileId: string): {
  id: string;
  participant_a_id: string;
  participant_b_id: string;
  relationship_type: string;
  status: string;
  version: number;
} {
  const row = db
    .prepare("SELECT * FROM v1_pairs WHERE id = ? AND status = 'active'")
    .get(pairId) as
    | {
        id: string;
        participant_a_id: string;
        participant_b_id: string | null;
        relationship_type: string;
        status: string;
        version: number;
      }
    | undefined;
  if (!row || !row.participant_b_id || (row.participant_a_id !== profileId && row.participant_b_id !== profileId)) {
    // Always return 404 without revealing foreign pair existence (Spec §61)
    throw new SecurityHttpError(404, 'NOT_FOUND', 'Ресурс недоступен.');
  }
  return row as {
    id: string;
    participant_a_id: string;
    participant_b_id: string;
    relationship_type: string;
    status: string;
    version: number;
  };
}

function partnerOf(pair: { participant_a_id: string; participant_b_id: string }, selfId: string): string {
  return pair.participant_a_id === selfId ? pair.participant_b_id : pair.participant_a_id;
}

function encryptJson(obj: unknown): string {
  return encryptSensitive(JSON.stringify(obj)) || '{}';
}

function decryptJson<T>(enc: string | null | undefined, fallback: T): T {
  if (!enc) return fallback;
  const raw = decryptSensitive(enc);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function requireIdempotency(
  req: express.Request,
  res: express.Response,
  profileId: string,
  routeKey: string,
  execute: () => { status: number; body: Record<string, unknown> }
): boolean {
  const idemKey = String(req.header('Idempotency-Key') || req.header('x-idempotency-key') || '').trim();
  if (!idemKey) {
    const out = execute();
    res.status(out.status).json(out.body);
    return true;
  }
  const reqHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(req.body || {}))
    .digest('hex');

  const existing = db
    .prepare('SELECT request_hash, status_code, response_enc FROM idempotency_keys WHERE profile_id = ? AND route = ? AND key = ?')
    .get(profileId, routeKey, idemKey) as
    | { request_hash: string; status_code: number; response_enc: string }
    | undefined;

  if (existing) {
    if (existing.request_hash !== reqHash) {
      res.status(409).json({
        code: 'IDEMPOTENCY_KEY_REUSE_MISMATCH',
        message: 'Этот Idempotency-Key уже использован с другим содержимым запроса.',
      });
      return false;
    }
    const replay = decryptJson<unknown>(existing.response_enc, {});
    res.setHeader('X-Idempotent-Replay', 'true');
    res.status(existing.status_code).json(replay);
    return true;
  }

  const out = execute();
  const now = new Date().toISOString();
  const exp = new Date(Date.now() + 24 * 3600_000).toISOString();
  db.prepare(`
    INSERT INTO idempotency_keys (key, profile_id, route, request_hash, status_code, response_enc, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(idemKey, profileId, routeKey, reqHash, out.status, encryptJson(out.body), now, exp);

  res.status(out.status).json(out.body);
  return true;
}

function enqueueNeutralOutbox(input: {
  recipientProfileId: string;
  pairId: string;
  threadId?: string;
  eventKind: string;
  dedupKey?: string;
  deliverAfter?: string;
}): void {
  const now = new Date().toISOString();
  const payload = {
    title: 'Андромеда',
    body: 'В Андромеде новое событие',
    // Strictly neutral lock-screen text — NEVER includes text, name, mood, or conflict quotes!
  };
  if (input.dedupKey) {
    db.prepare(`
      INSERT OR IGNORE INTO notification_outbox (
        id, recipient_profile_id, pair_id, thread_id, event_kind, payload_enc, status, dedup_key, created_at, deliver_after
      ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
    `).run(
      `out_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      input.recipientProfileId,
      input.pairId,
      input.threadId ?? null,
      input.eventKind,
      encryptJson(payload),
      input.dedupKey,
      now,
      input.deliverAfter || now
    );
    return;
  }
  db.prepare(`
    INSERT INTO notification_outbox (
      id, recipient_profile_id, pair_id, thread_id, event_kind, payload_enc, status, created_at, deliver_after
    ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)
  `).run(
    `out_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    input.recipientProfileId,
    input.pairId,
    input.threadId ?? null,
    input.eventKind,
    encryptJson(payload),
    now,
    input.deliverAfter || now
  );
}

// ===========================
// 1. CANONICAL AI CORE (/v1/ai/assist)
// ===========================
apiV1Router.post('/ai/assist', async (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const out = await runCanonicalAiAssist(profile.id, req.body);
    res.json(out);
  } catch (err) {
    sendError(res, err, 'Ошибка выполнения управляемого запроса ИИ.');
  }
});

// ===========================
// 2. PURPOSE-SPECIFIC CONSENTS (/v1/consents)
// ===========================
apiV1Router.post('/consents', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const { recipient_scope, purpose, content_ids, expires_in_minutes, request_id } = (req.body || {}) as {
      recipient_scope?: string;
      purpose?: string;
      content_ids?: string[];
      expires_in_minutes?: number;
      request_id?: string;
    };
    if (!recipient_scope?.trim() || !purpose?.trim() || !Array.isArray(content_ids)) {
      res.status(422).json({ code: 'INVALID_CONSENT', message: 'Укажите recipient_scope, purpose и массив content_ids.' });
      return;
    }
    const now = new Date().toISOString();
    const ttlMin = Math.max(1, Math.min(1440, Number(expires_in_minutes || 15)));
    const exp = new Date(Date.now() + ttlMin * 60_000).toISOString();
    const id = `vcg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const epoch = getConsentEpoch(profile.id);
    db.prepare(`
      INSERT INTO v1_consent_grants (
        id, owner_profile_id, recipient_scope, purpose, content_ids_json,
        consent_version, consent_epoch, request_id, issued_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    `).run(id, profile.id, recipient_scope.trim(), purpose.trim(), JSON.stringify(content_ids.map(String)), epoch, request_id ?? null, now, exp);
    res.status(201).json({
      id,
      owner_profile_id: profile.id,
      recipient_scope: recipient_scope.trim(),
      purpose: purpose.trim(),
      content_ids: content_ids.map(String),
      consent_epoch: epoch,
      issued_at: now,
      expires_at: exp,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка создания согласия.');
  }
});

apiV1Router.delete('/consents/:id', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const now = new Date().toISOString();
    const info = db
      .prepare('UPDATE v1_consent_grants SET revoked_at = ? WHERE id = ? AND owner_profile_id = ?')
      .run(now, req.params.id, profile.id);
    if (info.changes === 0) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Согласие не найдено.' });
      return;
    }
    bumpConsentEpoch(profile.id);
    res.json({ ok: true, id: req.params.id, revoked_at: now });
  } catch (err) {
    sendError(res, err, 'Ошибка отзыва согласия.');
  }
});

// ===========================
// 3. BLOCKING LIST (/v1/blocks)
// ===========================
apiV1Router.get('/blocks', (req, res) => {
  const profile = resolveProfile(req, res);
  const rows = db
    .prepare('SELECT blocked_profile_id, created_at FROM account_blocks WHERE blocker_profile_id = ? ORDER BY created_at DESC')
    .all(profile.id) as Array<{ blocked_profile_id: string; created_at: string }>;
  res.json({ items: rows });
});

apiV1Router.post('/blocks', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const { blocked_profile_id } = (req.body || {}) as { blocked_profile_id?: string };
    if (!blocked_profile_id || blocked_profile_id === profile.id) {
      res.status(422).json({ code: 'INVALID_BLOCK', message: 'Укажите корректный идентификатор профиля для блокировки.' });
      return;
    }
    const now = new Date().toISOString();
    runInSqliteTx(() => {
      db.prepare('INSERT OR IGNORE INTO account_blocks (blocker_profile_id, blocked_profile_id, created_at) VALUES (?, ?, ?)')
        .run(profile.id, blocked_profile_id, now);
      // Immediately cancel any pending invites between the two accounts
      db.prepare(
        "UPDATE v1_pair_invites SET status = 'revoked', revoked_at = ? WHERE status IN ('pending','awaiting_creator_confirmation') AND ((creator_profile_id = ? AND accepted_by_profile_id = ?) OR (creator_profile_id = ? AND accepted_by_profile_id = ?))"
      ).run(now, profile.id, blocked_profile_id, blocked_profile_id, profile.id);
      // Terminate active mutual pair if one exists
      const mutPair = db
        .prepare(
          "SELECT id FROM v1_pairs WHERE status = 'active' AND ((participant_a_id = ? AND participant_b_id = ?) OR (participant_a_id = ? AND participant_b_id = ?))"
        )
        .get(profile.id, blocked_profile_id, blocked_profile_id, profile.id) as { id: string } | undefined;
      if (mutPair) {
        terminatePairTx(mutPair.id, profile.id, now);
      }
    });
    res.status(201).json({ ok: true, blocked_profile_id });
  } catch (err) {
    sendError(res, err, 'Ошибка блокировки.');
  }
});

apiV1Router.delete('/blocks/:blockedId', (req, res) => {
  const profile = resolveProfile(req, res);
  db.prepare('DELETE FROM account_blocks WHERE blocker_profile_id = ? AND blocked_profile_id = ?').run(profile.id, req.params.blockedId);
  // Unblocking NEVER auto-restores an old pair!
  res.json({ ok: true, unblocked: req.params.blockedId, pair_restored: false });
});

function terminatePairTx(pairId: string, actorId: string, now: string): void {
  const pairRow = db.prepare('SELECT participant_a_id, participant_b_id FROM v1_pairs WHERE id = ?').get(pairId) as
    | { participant_a_id: string; participant_b_id: string | null }
    | undefined;
  db.prepare(
    "UPDATE v1_pairs SET status = 'terminated', terminated_at = ?, terminated_by_id = ?, version = version + 1, updated_at = ? WHERE id = ?"
  ).run(now, actorId, now, pairId);
  db.prepare("UPDATE v1_pair_invites SET status = 'revoked', revoked_at = ? WHERE pair_id = ? AND status != 'confirmed'").run(now, pairId);
  db.prepare("UPDATE notification_outbox SET status = 'cancelled' WHERE pair_id = ? AND status = 'pending'").run(pairId);
  db.prepare("UPDATE v1_moments SET visibility_status = 'revoked' WHERE pair_id = ?").run(pairId);
  db.prepare("UPDATE v2_duo_initiatives SET status = 'terminated', partner_consented = 0, updated_at = ? WHERE pair_id = ? AND status IN ('proposed', 'active', 'consented')").run(now, pairId);
  db.prepare("UPDATE v2_bridge_transfers SET status = 'revoked', revoked_at = ? WHERE recipient_scope = ? AND status IN ('active', 'approved')").run(now, `pair:${pairId}`);
  db.prepare('UPDATE v1_consent_grants SET revoked_at = ? WHERE recipient_scope = ? AND revoked_at IS NULL').run(now, `pair:${pairId}`);
  const delAt = new Date(Date.now() + 24 * 3600_000).toISOString();
  db.prepare(`
    INSERT INTO pair_deletion_jobs (pair_id, initiated_by_profile_id, scheduled_delete_at, status, created_at)
    VALUES (?, ?, ?, 'scheduled', ?)
    ON CONFLICT(pair_id) DO UPDATE SET scheduled_delete_at = excluded.scheduled_delete_at, status = 'scheduled'
  `).run(pairId, actorId, delAt, now);
  if (pairRow) {
    bumpConsentEpoch(pairRow.participant_a_id);
    if (pairRow.participant_b_id) bumpConsentEpoch(pairRow.participant_b_id);
  }
}

// ===========================
// 4. PAIRS & 2-STEP INVITES (/v1/pair-invites, /v1/pairs)
// ===========================
apiV1Router.post('/pair-invites', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (profile.mode !== 'personal') {
      res.status(403).json({ code: 'CARE_MODE_ISOLATED', message: 'Приглашения DUO недоступны в CARE MODE.' });
      return;
    }
    if (hasActivePairForProfile(profile.id)) {
      res.status(409).json({
        code: 'ACTIVE_PAIR_EXISTS',
        message: 'В первом релизе допускается одна активная пара на аккаунт.',
      });
      return;
    }
    const { relationship_type } = (req.body || {}) as { relationship_type?: 'romance' | 'friendship' };
    const relType = relationship_type === 'friendship' ? 'friendship' : 'romance';
    const rawToken = `DP1-${crypto.randomBytes(16).toString('hex').toUpperCase()}`; // 128 bits entropy
    const tokenHash = hashToken(rawToken);
    const id = `vinv_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const now = new Date().toISOString();
    const exp = new Date(Date.now() + inviteTtlMinutes() * 60_000).toISOString();

    db.prepare(`
      INSERT INTO v1_pair_invites (id, creator_profile_id, token_hash, relationship_type, status, expires_at, created_at)
      VALUES (?, ?, ?, ?, 'pending', ?, ?)
    `).run(id, profile.id, tokenHash, relType, exp, now);

    res.status(201).json({
      id,
      token: rawToken, // returned ONCE to creator; only SHA-256 hash stored in SQLite
      relationship_type: relType,
      status: 'pending',
      expires_at: exp,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка создания приглашения.');
  }
});

apiV1Router.post('/pair-invites/accept', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (profile.mode !== 'personal') {
      res.status(403).json({ code: 'CARE_MODE_ISOLATED', message: 'DUO недоступен в CARE MODE.' });
      return;
    }
    const { token } = (req.body || {}) as { token?: string };
    if (!token?.trim()) {
      res.status(422).json({ code: 'INVALID_INVITE', message: 'Укажите токен приглашения.' });
      return;
    }
    if (hasActivePairForProfile(profile.id)) {
      res.status(409).json({ code: 'ACTIVE_PAIR_EXISTS', message: 'У вас уже есть активная пара.' });
      return;
    }
    const inv = db
      .prepare('SELECT * FROM v1_pair_invites WHERE token_hash = ?')
      .get(hashToken(token)) as Record<string, unknown> | undefined;
    if (!inv || inv.status !== 'pending') {
      res.status(404).json({ code: 'INVALID_INVITE', message: 'Приглашение недействительно, отозвано или уже использовано.' });
      return;
    }
    if (String(inv.creator_profile_id) === profile.id) {
      res.status(422).json({ code: 'SELF_INVITE', message: 'Нельзя принять собственное приглашение.' });
      return;
    }
    if (Date.parse(String(inv.expires_at)) <= Date.now()) {
      res.status(410).json({ code: 'INVITE_EXPIRED', message: 'Срок действия приглашения истёк.' });
      return;
    }
    if (isBlockedBetween(String(inv.creator_profile_id), profile.id)) {
      res.status(404).json({ code: 'INVALID_INVITE', message: 'Приглашение недоступно.' });
      return;
    }
    const now = new Date().toISOString();
    const updated = db
      .prepare(
        "UPDATE v1_pair_invites SET status = 'awaiting_creator_confirmation', accepted_by_profile_id = ?, accepted_at = ? WHERE id = ? AND status = 'pending'"
      )
      .run(profile.id, now, String(inv.id));
    if (updated.changes === 0) {
      res.status(409).json({ code: 'INVITE_ALREADY_CLAIMED', message: 'Приглашение уже принято.' });
      return;
    }
    res.json({
      id: String(inv.id),
      status: 'awaiting_creator_confirmation',
      accepted_at: now,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка принятия приглашения.');
  }
});

apiV1Router.post('/pair-invites/:id/confirm', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const inv = db.prepare('SELECT * FROM v1_pair_invites WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!inv || String(inv.creator_profile_id) !== profile.id) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Приглашение не найдено.' });
      return;
    }
    if (inv.status !== 'awaiting_creator_confirmation' || !inv.accepted_by_profile_id) {
      res.status(409).json({ code: 'INVALID_STATE', message: 'Приглашение не ожидает подтверждения создателя.' });
      return;
    }
    const partnerId = String(inv.accepted_by_profile_id);
    if (Date.parse(String(inv.expires_at)) <= Date.now()) {
      res.status(410).json({ code: 'INVITE_EXPIRED', message: 'Срок действия приглашения истёк.' });
      return;
    }
    if (isBlockedBetween(profile.id, partnerId)) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Невозможно создать пару.' });
      return;
    }

    const now = new Date().toISOString();
    const pairId = `vpair_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    runInSqliteTx(() => {
      const freshInv = db
        .prepare('SELECT status, accepted_by_profile_id, expires_at FROM v1_pair_invites WHERE id = ?')
        .get(String(inv.id)) as { status: string; accepted_by_profile_id: string | null; expires_at: string } | undefined;
      if (!freshInv || freshInv.status !== 'awaiting_creator_confirmation' || !freshInv.accepted_by_profile_id) {
        throw new SecurityHttpError(409, 'INVALID_STATE', 'Приглашение уже обработано или не ожидает подтверждения.');
      }
      if (Date.parse(String(freshInv.expires_at)) <= Date.now()) {
        throw new SecurityHttpError(410, 'INVITE_EXPIRED', 'Срок действия приглашения истёк.');
      }
      if (hasActivePairForProfile(profile.id) || hasActivePairForProfile(partnerId)) {
        throw new SecurityHttpError(409, 'ACTIVE_PAIR_EXISTS', 'Один из участников уже состоит в активной паре.');
      }
      db.prepare(`
        INSERT INTO v1_pairs (id, participant_a_id, participant_b_id, relationship_type, status, version, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'active', 1, ?, ?)
      `).run(pairId, profile.id, partnerId, String(inv.relationship_type), now, now);
      const upd = db
        .prepare("UPDATE v1_pair_invites SET status = 'confirmed', pair_id = ?, confirmed_at = ? WHERE id = ? AND status = 'awaiting_creator_confirmation'")
        .run(pairId, now, String(inv.id));
      if (!upd.changes) {
        throw new SecurityHttpError(409, 'INVITE_CONFLICT', 'Приглашение было подтверждено параллельным запросом.');
      }
    });
    res.status(201).json({
      id: pairId,
      participant_a_id: profile.id,
      participant_b_id: partnerId,
      relationship_type: String(inv.relationship_type),
      status: 'active',
      version: 1,
      created_at: now,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка подтверждения пары.');
  }
});

apiV1Router.delete('/pair-invites/:id', (req, res) => {
  const profile = resolveProfile(req, res);
  const now = new Date().toISOString();
  const info = db
    .prepare("UPDATE v1_pair_invites SET status = 'revoked', revoked_at = ? WHERE id = ? AND creator_profile_id = ? AND status != 'confirmed'")
    .run(now, req.params.id, profile.id);
  if (info.changes === 0) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Приглашение не найдено.' });
    return;
  }
  res.json({ ok: true, id: req.params.id, status: 'revoked' });
});

apiV1Router.get('/pairs/current', (req, res) => {
  const profile = resolveProfile(req, res);
  const pair = db
    .prepare("SELECT * FROM v1_pairs WHERE status = 'active' AND (participant_a_id = ? OR participant_b_id = ?)")
    .get(profile.id, profile.id) as Record<string, unknown> | undefined;
  res.json({ pair: pair || null });
});

apiV1Router.delete('/pairs/:id', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const pair = requireActivePairMember(req.params.id, profile.id);
    const now = new Date().toISOString();
    runInSqliteTx(() => terminatePairTx(pair.id, profile.id, now));
    const job = db.prepare('SELECT scheduled_delete_at, status FROM pair_deletion_jobs WHERE pair_id = ?').get(pair.id) as {
      scheduled_delete_at: string;
      status: string;
    };
    logAudit(profile.id, 'web', 'V1_PAIR_TERMINATED', `pair=${pair.id} scheduled_delete=${job.scheduled_delete_at}`);
    res.json({
      ok: true,
      id: pair.id,
      status: 'terminated',
      deletion_job: job,
      solo_preserved: true,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка прекращения пары.');
  }
});

// ===========================
// 5. SAFE THREADS, Q&A, TWO-WAY CONFIRMATION & OUTBOX (/v1/threads)
// ===========================
apiV1Router.post('/pairs/:id/threads', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const pair = requireActivePairMember(req.params.id, profile.id);
    requireIdempotency(req, res, profile.id, `POST:/v1/pairs/${pair.id}/threads`, () => {
      const { title, text, questions, happened_at, happened_at_precision } = (req.body || {}) as {
        title?: string;
        text?: string;
        questions?: Array<{ id?: string; text: string }>;
        happened_at?: string | null;
        happened_at_precision?: 'exact' | 'approximate' | 'unknown';
      };
      if (!title?.trim() || !text?.trim()) {
        return { status: 422, body: { code: 'INVALID_THREAD', message: 'Укажите тему и текст публикации.' } };
      }
      if (detectAbuseOrImmediateThreat(`${title}\n${text}`) || detectTextCrisis(`${title}\n${text}`)) {
        recordPrivateDuoSafetySignal(pair.id, profile.id, 'v1_thread_create');
        return {
          status: 200,
          body: {
            safety_block: true,
            message: 'Обычная публикация и посредничество приостановлены ради безопасности.',
          },
        };
      }
      const now = new Date().toISOString();
      const threadId = `vthr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const msgId = `vtmsg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const cleanQuestions = (Array.isArray(questions) ? questions : [])
        .filter((q) => q && typeof q.text === 'string' && q.text.trim())
        .slice(0, 10)
        .map((q, idx) => ({ id: q.id?.trim() || `q_${threadId}_${idx}`, text: q.text.trim(), order: idx }));

      runInSqliteTx(() => {
        db.prepare(`
          INSERT INTO v1_threads (
            id, pair_id, author_profile_id, status, version, happened_at, happened_at_precision, payload_enc, created_at, updated_at
          ) VALUES (?, ?, ?, 'open', 1, ?, ?, ?, ?, ?)
        `).run(
          threadId,
          pair.id,
          profile.id,
          happened_at || null,
          happened_at_precision || (happened_at ? 'exact' : 'unknown'),
          encryptJson({ title: title.trim() }),
          now,
          now
        );
        db.prepare(`
          INSERT INTO v1_thread_messages (id, thread_id, pair_id, sender_profile_id, revision, is_substantive, payload_enc, created_at)
          VALUES (?, ?, ?, ?, 1, 1, ?, ?)
        `).run(msgId, threadId, pair.id, profile.id, encryptJson({ text: text.trim(), questions: cleanQuestions, answers: [] }), now);

        // Transactional outbox: 1 instant neutral notification + max 1 reminder (+24h) per (thread, recipient)
        const recip = partnerOf(pair, profile.id);
        enqueueNeutralOutbox({ recipientProfileId: recip, pairId: pair.id, threadId, eventKind: 'thread_new' });
        enqueueNeutralOutbox({
          recipientProfileId: recip,
          pairId: pair.id,
          threadId,
          eventKind: 'thread_reminder',
          dedupKey: `rem:${threadId}:${recip}`,
          deliverAfter: new Date(Date.now() + 24 * 3600_000).toISOString(),
        });
      });

      return {
        status: 201,
        body: {
          id: threadId,
          pair_id: pair.id,
          title: title.trim(),
          status: 'open',
          version: 1,
          happened_at: happened_at || null,
          happened_at_precision: happened_at_precision || (happened_at ? 'exact' : 'unknown'),
          initial_message_id: msgId,
          questions: cleanQuestions,
          created_at: now,
        },
      };
    });
  } catch (err) {
    sendError(res, err, 'Ошибка создания темы.');
  }
});

apiV1Router.get('/threads/:id', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const thr = db.prepare('SELECT * FROM v1_threads WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!thr) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Тема недоступна.' });
      return;
    }
    requireActivePairMember(String(thr.pair_id), profile.id);
    const payload = decryptJson<{ title: string }>(String(thr.payload_enc), { title: '' });
    const archivedBy = JSON.parse(String(thr.archived_by_json || '[]')) as string[];
    res.json({
      id: String(thr.id),
      pair_id: String(thr.pair_id),
      title: payload.title,
      status: String(thr.status),
      version: Number(thr.version),
      confirm_a_profile_id: thr.confirm_a_profile_id || null,
      confirm_b_profile_id: thr.confirm_b_profile_id || null,
      archived_for_me: archivedBy.includes(profile.id),
      happened_at: thr.happened_at || null,
      happened_at_precision: String(thr.happened_at_precision),
      created_at: String(thr.created_at),
      updated_at: String(thr.updated_at),
    });
  } catch (err) {
    sendError(res, err, 'Ошибка чтения темы.');
  }
});

apiV1Router.get('/threads/:id/messages', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const thr = db.prepare('SELECT * FROM v1_threads WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!thr) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Тема недоступна.' });
      return;
    }
    requireActivePairMember(String(thr.pair_id), profile.id);
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || DEFAULT_PAGE_LIMIT)));
    const cursor = typeof req.query.cursor === 'string' && req.query.cursor ? req.query.cursor : null;
    const rows = cursor
      ? (db
          .prepare('SELECT * FROM v1_thread_messages WHERE thread_id = ? AND created_at > ? ORDER BY created_at ASC LIMIT ?')
          .all(String(thr.id), cursor, limit + 1) as Array<Record<string, unknown>>)
      : (db
          .prepare('SELECT * FROM v1_thread_messages WHERE thread_id = ? ORDER BY created_at ASC LIMIT ?')
          .all(String(thr.id), limit + 1) as Array<Record<string, unknown>>);

    const hasMore = rows.length > limit;
    const slice = rows.slice(0, limit);
    const items = slice.map((r) => ({
      id: String(r.id),
      thread_id: String(r.thread_id),
      sender_profile_id: String(r.sender_profile_id),
      revision: Number(r.revision),
      is_substantive: Boolean(r.is_substantive),
      ...decryptJson<{ text: string; questions: unknown[]; answers: unknown[] }>(String(r.payload_enc), {
        text: '',
        questions: [],
        answers: [],
      }),
      created_at: String(r.created_at),
    }));
    res.json({
      items,
      next_cursor: hasMore ? items[items.length - 1]?.created_at || null : null,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки сообщений темы.');
  }
});

apiV1Router.post('/threads/:id/messages', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const thr = db.prepare('SELECT * FROM v1_threads WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!thr) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Тема недоступна.' });
      return;
    }
    const pair = requireActivePairMember(String(thr.pair_id), profile.id);
    requireIdempotency(req, res, profile.id, `POST:/v1/threads/${thr.id}/messages`, () => {
      const { text, answers, questions } = (req.body || {}) as {
        text?: string;
        answers?: Array<{ question_id: string; text: string }>;
        questions?: Array<{ id?: string; text: string }>;
      };
      const cleanAnswers = (Array.isArray(answers) ? answers : []).filter((a) => a && a.question_id && a.text?.trim());
      if (!text?.trim() && cleanAnswers.length === 0) {
        return { status: 422, body: { code: 'EMPTY_MESSAGE', message: 'Пустой ответ не может быть отправлен.' } };
      }
      const msgText = (text || '').trim();
      const combinedSafetyText = [
        msgText,
        ...cleanAnswers.map((a) => a.text),
        ...(Array.isArray(questions) ? questions.map((q) => (q && typeof q.text === 'string' ? q.text : '')) : []),
      ].join('\n');
      if (detectAbuseOrImmediateThreat(combinedSafetyText) || detectTextCrisis(combinedSafetyText)) {
        recordPrivateDuoSafetySignal(pair.id, profile.id, 'v1_thread_message');
        return {
          status: 200,
          body: {
            safety_block: true,
            crisis_triggered: true,
            message: 'Обычная переписка и посредничество приостановлены ради безопасности.',
          },
        };
      }
      const now = new Date().toISOString();
      const msgId = `vtmsg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const cleanQuestions = (Array.isArray(questions) ? questions : [])
        .filter((q) => q && q.text?.trim())
        .map((q, i) => ({ id: q.id?.trim() || `q_${msgId}_${i}`, text: q.text.trim(), order: i }));

      let nextStatus = String(thr.status);
      runInSqliteTx(() => {
        db.prepare(`
          INSERT INTO v1_thread_messages (id, thread_id, pair_id, sender_profile_id, revision, is_substantive, payload_enc, created_at)
          VALUES (?, ?, ?, ?, 1, 1, ?, ?)
        `).run(msgId, String(thr.id), pair.id, profile.id, encryptJson({ text: msgText, questions: cleanQuestions, answers: cleanAnswers }), now);

        // Spec A09: ANY new substantive message before second confirmation CLEARS the first confirmation!
        if (nextStatus === 'awaiting_second_confirmation') {
          nextStatus = 'open';
          db.prepare(
            "UPDATE v1_threads SET status = 'open', confirm_a_profile_id = NULL, confirm_a_at = NULL, confirm_b_profile_id = NULL, confirm_b_at = NULL, version = version + 1, updated_at = ? WHERE id = ?"
          ).run(now, String(thr.id));
        } else {
          db.prepare('UPDATE v1_threads SET version = version + 1, updated_at = ? WHERE id = ?').run(now, String(thr.id));
        }
        const recip = partnerOf(pair, profile.id);
        enqueueNeutralOutbox({ recipientProfileId: recip, pairId: pair.id, threadId: String(thr.id), eventKind: 'thread_message' });
      });

      return {
        status: 201,
        body: {
          id: msgId,
          thread_id: String(thr.id),
          sender_profile_id: profile.id,
          text: msgText,
          questions: cleanQuestions,
          answers: cleanAnswers,
          thread_status: nextStatus,
          created_at: now,
        },
      };
    });
  } catch (err) {
    sendError(res, err, 'Ошибка отправки сообщения.');
  }
});

apiV1Router.post('/threads/:id/actions', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const thr = db.prepare('SELECT * FROM v1_threads WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!thr) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Тема недоступна.' });
      return;
    }
    const pair = requireActivePairMember(String(thr.pair_id), profile.id);
    const { action, version } = (req.body || {}) as {
      action?: 'confirm_reconciled' | 'reopen' | 'archive';
      version?: number;
    };
    if (version !== undefined && Number(version) !== Number(thr.version)) {
      res.status(409).json({ code: 'VERSION_CONFLICT', message: 'Состояние темы изменилось. Обновите данные перед действием.' });
      return;
    }
    const now = new Date().toISOString();

    if (action === 'archive') {
      const archivedBy = new Set(JSON.parse(String(thr.archived_by_json || '[]')) as string[]);
      archivedBy.add(profile.id);
      db.prepare('UPDATE v1_threads SET archived_by_json = ?, updated_at = ? WHERE id = ?')
        .run(JSON.stringify(Array.from(archivedBy)), now, String(thr.id));
      res.json({ id: String(thr.id), archived_for_me: true });
      return;
    }

    if (action === 'reopen') {
      db.prepare(
        "UPDATE v1_threads SET status = 'reopened', confirm_a_profile_id = NULL, confirm_a_at = NULL, confirm_b_profile_id = NULL, confirm_b_at = NULL, version = version + 1, updated_at = ? WHERE id = ?"
      ).run(now, String(thr.id));
      res.json({ id: String(thr.id), status: 'reopened', version: Number(thr.version) + 1 });
      return;
    }

    if (action === 'confirm_reconciled') {
      const isA = pair.participant_a_id === profile.id;
      const result = runInSqliteTx(() => {
        const fresh = db.prepare('SELECT * FROM v1_threads WHERE id = ?').get(String(thr.id)) as Record<string, unknown> | undefined;
        if (!fresh) throw new SecurityHttpError(404, 'NOT_FOUND', 'Тема недоступна.');
        if (version !== undefined && Number(version) !== Number(fresh.version)) {
          throw new SecurityHttpError(409, 'VERSION_CONFLICT', 'Состояние темы изменилось. Обновите данные перед действием.');
        }
        const curA = isA ? profile.id : (fresh.confirm_a_profile_id as string | null);
        const curB = !isA ? profile.id : (fresh.confirm_b_profile_id as string | null);
        const bothConfirmed = Boolean(curA && curB && curA !== curB);
        const nextStatus = bothConfirmed ? 'reconciled' : 'awaiting_second_confirmation';
        const nextVersion = Number(fresh.version) + 1;
        db.prepare(`
          UPDATE v1_threads SET
            status = ?,
            confirm_a_profile_id = ?, confirm_a_at = COALESCE(?, confirm_a_at),
            confirm_b_profile_id = ?, confirm_b_at = COALESCE(?, confirm_b_at),
            version = ?, updated_at = ?
          WHERE id = ?
        `).run(nextStatus, curA, isA ? now : null, curB, !isA ? now : null, nextVersion, now, String(fresh.id));

        if (bothConfirmed) {
          db.prepare("UPDATE notification_outbox SET status = 'cancelled' WHERE thread_id = ? AND status = 'pending'").run(String(fresh.id));
        }
        return { id: String(fresh.id), status: nextStatus, confirm_a_profile_id: curA, confirm_b_profile_id: curB, version: nextVersion };
      });

      res.json(result);
      return;
    }

    res.status(422).json({ code: 'INVALID_ACTION', message: 'Неизвестное действие над темой.' });
  } catch (err) {
    sendError(res, err, 'Ошибка действия над темой.');
  }
});

// ===========================
// 6. VERSIONED MEETUPS (UTC + SOURCE TIMEZONE, A14)
// ===========================
apiV1Router.post('/pairs/:id/meetups', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const pair = requireActivePairMember(req.params.id, profile.id);
    const { proposed_utc, source_timezone, location, comment } = (req.body || {}) as {
      proposed_utc?: string | null;
      source_timezone?: string;
      location?: string;
      comment?: string;
    };
    const now = new Date().toISOString();
    const id = `vmeet_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const recip = partnerOf(pair, profile.id);

    db.prepare(`
      INSERT INTO v1_meetups (id, pair_id, creator_profile_id, recipient_profile_id, proposed_utc, source_timezone, status, version, payload_enc, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'waiting_response', 1, ?, ?, ?)
    `).run(id, pair.id, profile.id, recip, proposed_utc || null, source_timezone || 'UTC', encryptJson({ location: location || '', comment: comment || '' }), now, now);

    enqueueNeutralOutbox({ recipientProfileId: recip, pairId: pair.id, eventKind: 'meetup_invite' });
    res.status(201).json({
      id,
      pair_id: pair.id,
      proposed_utc: proposed_utc || null,
      source_timezone: source_timezone || 'UTC',
      location: location || '',
      comment: comment || '',
      status: 'waiting_response',
      version: 1,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка создания приглашения на встречу.');
  }
});

apiV1Router.post('/meetups/:id/actions', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const row = db.prepare('SELECT * FROM v1_meetups WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Встреча недоступна.' });
      return;
    }
    requireActivePairMember(String(row.pair_id), profile.id);
    const { action, version, proposed_utc, source_timezone, location, comment } = (req.body || {}) as {
      action?: 'propose_alternative' | 'confirm' | 'decline' | 'cancel';
      version?: number;
      proposed_utc?: string;
      source_timezone?: string;
      location?: string;
      comment?: string;
    };
    if (Number(version) !== Number(row.version)) {
      res.status(409).json({
        code: 'VERSION_CONFLICT',
        message: 'Версия предложения встречи устарела. Нельзя принять изменённый ранее вариант.',
      });
      return;
    }
    const now = new Date().toISOString();
    const curPayload = decryptJson<{ location: string; comment: string }>(String(row.payload_enc), { location: '', comment: '' });

    if (action === 'propose_alternative') {
      const nextVer = Number(row.version) + 1;
      db.prepare(
        "UPDATE v1_meetups SET proposed_utc = ?, source_timezone = ?, status = 'alternative_proposed', version = ?, payload_enc = ?, updated_at = ? WHERE id = ?"
      ).run(
        proposed_utc || (row.proposed_utc ? String(row.proposed_utc) : null),
        source_timezone || String(row.source_timezone),
        nextVer,
        encryptJson({ location: location ?? curPayload.location, comment: comment ?? curPayload.comment }),
        now,
        String(row.id)
      );
      res.json({ id: String(row.id), status: 'alternative_proposed', version: nextVer, proposed_utc: proposed_utc || row.proposed_utc || null });
      return;
    }

    const statusMap: Record<string, string> = {
      confirm: 'confirmed',
      decline: 'declined',
      cancel: 'cancelled',
    };
    const nextStatus = statusMap[action || ''];
    if (!nextStatus) {
      res.status(422).json({ code: 'INVALID_ACTION', message: 'Неизвестное действие над встречей.' });
      return;
    }
    const nextVer = Number(row.version) + 1;
    db.prepare('UPDATE v1_meetups SET status = ?, version = ?, updated_at = ? WHERE id = ?').run(nextStatus, nextVer, now, String(row.id));
    res.json({ id: String(row.id), status: nextStatus, version: nextVer });
  } catch (err) {
    sendError(res, err, 'Ошибка обновления встречи.');
  }
});

// ===========================
// 7. SHARED MOMENTS WITH EXIF-STRIPPED IMAGES (A15)
// ===========================
apiV1Router.post('/pairs/:id/moments', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const pair = requireActivePairMember(req.params.id, profile.id);
    const { text, caption, image_base64, declared_mime } = (req.body || {}) as {
      text?: string;
      caption?: string;
      image_base64?: string;
      declared_mime?: string;
    };
    if (!text?.trim() && !image_base64) {
      res.status(422).json({ code: 'EMPTY_MOMENT', message: 'Добавьте текст или фотографию.' });
      return;
    }

    const momentSafetyText = `${text || ''}\n${caption || ''}`;
    if (detectAbuseOrImmediateThreat(momentSafetyText) || detectTextCrisis(momentSafetyText)) {
      recordPrivateDuoSafetySignal(pair.id, profile.id, 'v1_moment_create');
      res.status(200).json({
        safety_block: true,
        crisis_triggered: true,
        message: 'Публикация приостановлена ради безопасности.',
      });
      return;
    }

    let finalMime: string | null = null;
    let mediaEnc: string | null = null;
    let mediaSha: string | null = null;
    let strippedSegments = 0;

    if (image_base64) {
      const sigCheck = validateMediaBinarySignature(image_base64, declared_mime || 'image/jpeg');
      if (!sigCheck.ok || !sigCheck.detectedType || !ALLOWED_IMAGE_MIMES.has(sigCheck.detectedType)) {
        res.status(422).json({
          code: sigCheck.ok ? 'UNSUPPORTED_IMAGE_FORMAT' : sigCheck.code,
          message: sigCheck.ok ? 'Для общих моментов разрешены только JPEG, PNG и WebP (до 10 МБ).' : sigCheck.message,
        });
        return;
      }
      const rawBuf = Buffer.from(image_base64.includes(',') ? image_base64.split(',').pop() || '' : image_base64, 'base64');
      if (rawBuf.length > MAX_MOMENT_BYTES) {
        res.status(422).json({ code: 'MEDIA_TOO_LARGE', message: 'Размер изображения превышает лимит 10 МБ.' });
        return;
      }
      const stripped = stripImageMetadata(rawBuf, sigCheck.detectedType);
      strippedSegments = stripped.strippedSegments;
      finalMime = stripped.mimeType;
      mediaSha = crypto.createHash('sha256').update(stripped.buffer).digest('hex');
      mediaEnc = encryptSensitive(stripped.buffer.toString('base64'));
    }

    const now = new Date().toISOString();
    const id = `vmom_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    db.prepare(`
      INSERT INTO v1_moments (id, pair_id, author_profile_id, hidden_by_json, media_mime, media_bytes_enc, media_sha256, visibility_status, payload_enc, created_at)
      VALUES (?, ?, ?, '[]', ?, ?, ?, 'visible', ?, ?)
    `).run(id, pair.id, profile.id, finalMime, mediaEnc, mediaSha, encryptJson({ text: (text || '').trim(), caption: (caption || '').trim() }), now);

    res.status(201).json({
      id,
      pair_id: pair.id,
      author_profile_id: profile.id,
      has_media: Boolean(finalMime),
      media_mime: finalMime,
      media_sha256: mediaSha,
      exif_stripped_segments: strippedSegments,
      created_at: now,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка публикации общего момента.');
  }
});

apiV1Router.get('/moments/:id/media', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const row = db.prepare('SELECT * FROM v1_moments WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!row || row.visibility_status !== 'visible' || !row.media_bytes_enc) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Медиа недоступно.' });
      return;
    }
    requireActivePairMember(String(row.pair_id), profile.id);
    const b64 = decryptSensitive(String(row.media_bytes_enc));
    if (!b64) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Медиа недоступно.' });
      return;
    }
    res.setHeader('Content-Type', String(row.media_mime || 'application/octet-stream'));
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(b64, 'base64'));
  } catch (err) {
    sendError(res, err, 'Ошибка выдачи медиа.');
  }
});

apiV1Router.delete('/moments/:id', (req, res) => {
  const profile = resolveProfile(req, res);
  const row = db.prepare('SELECT author_profile_id, pair_id FROM v1_moments WHERE id = ?').get(req.params.id) as
    | { author_profile_id: string; pair_id: string }
    | undefined;
  if (!row || row.author_profile_id !== profile.id) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Момент не найден.' });
    return;
  }
  db.prepare('DELETE FROM v1_moments WHERE id = ?').run(req.params.id);
  res.json({ ok: true, id: req.params.id, deleted: true });
});

apiV1Router.post('/moments/:id/hide', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const row = db.prepare('SELECT id, pair_id, hidden_by_json FROM v1_moments WHERE id = ?').get(req.params.id) as
      | { id: string; pair_id: string; hidden_by_json: string }
      | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Момент не найден.' });
      return;
    }
    requireActivePairMember(row.pair_id, profile.id);
    const hidden = new Set(JSON.parse(row.hidden_by_json || '[]') as string[]);
    hidden.add(profile.id);
    db.prepare('UPDATE v1_moments SET hidden_by_json = ? WHERE id = ?').run(JSON.stringify(Array.from(hidden)), row.id);
    res.json({ ok: true, id: row.id, hidden_for_me: true });
  } catch (err) {
    sendError(res, err, 'Ошибка скрытия момента.');
  }
});

// ===========================
// 8. HYPOTHESIS PASSPORT (7 CANONICAL STATUSES, §27)
// ===========================
apiV1Router.get('/hypotheses', (req, res) => {
  const profile = resolveProfile(req, res);
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const includeExpired = req.query.includeExpired !== 'false';
  const nowIso = new Date().toISOString();
  const rows = db
    .prepare('SELECT * FROM v1_hypotheses WHERE profile_id = ? ORDER BY updated_at DESC')
    .all(profile.id) as Array<Record<string, unknown>>;
  const items = rows
    .map((row) => {
      const p = decryptJson<Record<string, unknown>>(String(row.payload_enc), {});
      const validUntil = row.valid_until ? String(row.valid_until) : null;
      const isExpired = Boolean(validUntil && validUntil < nowIso);
      return {
        ...p,
        id: String(row.id),
        status: String(row.status),
        confidence: String(row.confidence || 'low'),
        valid_until: validUntil,
        isExpired,
        is_verified_fact: false,
        created_at: String(row.created_at),
        updated_at: String(row.updated_at),
      };
    })
    .filter((h) => !statusFilter || h.status === statusFilter)
    .filter((h) => includeExpired || !h.isExpired);
  res.json({ items, total: items.length, allowedStatuses: V1_HYPOTHESIS_STATUSES });
});

apiV1Router.post('/hypotheses', (req, res) => {
  const profile = resolveProfile(req, res);
  const body = (req.body || {}) as Record<string, unknown>;
  if (!String(body.statement || '').trim()) {
    res.status(422).json({ code: 'INVALID_HYPOTHESIS', message: 'Укажите формулировку гипотезы.' });
    return;
  }
  const now = new Date().toISOString();
  const id = `vhyp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const validUntil = typeof body.valid_until === 'string' ? body.valid_until : new Date(Date.now() + 30 * 86400_000).toISOString();
  const passport = {
    id,
    statement: String(body.statement).trim(),
    basis: String(body.basis || ''),
    supporting_evidence: Array.isArray(body.supporting_evidence) ? body.supporting_evidence.map(String) : [],
    counterevidence: Array.isArray(body.counterevidence) ? body.counterevidence.map(String) : [],
    alternative_explanations: Array.isArray(body.alternative_explanations) ? body.alternative_explanations.map(String) : [],
    source: String(body.source || 'manual'),
    user_reaction: null,
    history: [{ at: now, status: 'proposed', note: 'Создана как проверяемая гипотеза (не факт и не диагноз).' }],
  };
  db.prepare(`
    INSERT INTO v1_hypotheses (id, profile_id, status, confidence, valid_until, payload_enc, created_at, updated_at)
    VALUES (?, ?, 'proposed', ?, ?, ?, ?, ?)
  `).run(id, profile.id, String(body.confidence || 'low'), validUntil, encryptJson(passport), now, now);
  res.status(201).json({ ...passport, status: 'proposed', confidence: String(body.confidence || 'low'), valid_until: validUntil });
});

apiV1Router.patch('/hypotheses/:id', (req, res) => {
  const profile = resolveProfile(req, res);
  const row = db.prepare('SELECT * FROM v1_hypotheses WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Гипотеза не найдена.' });
    return;
  }
  const { status, user_reaction } = (req.body || {}) as { status?: string; user_reaction?: string };
  if (status && !V1_HYPOTHESIS_STATUSES.includes(status as (typeof V1_HYPOTHESIS_STATUSES)[number])) {
    res.status(422).json({ code: 'INVALID_STATUS', message: `Допустимые статусы: ${V1_HYPOTHESIS_STATUSES.join(', ')}.` });
    return;
  }
  const cur = decryptJson<Record<string, unknown>>(String(row.payload_enc), {});
  const now = new Date().toISOString();
  const nextStatus = status || String(row.status);
  const history = Array.isArray(cur.history) ? [...cur.history] : [];
  history.push({ at: now, status: nextStatus, note: user_reaction || `Статус обновлён: ${nextStatus}` });
  const nextPayload = { ...cur, user_reaction: user_reaction ?? cur.user_reaction, history };
  db.prepare('UPDATE v1_hypotheses SET status = ?, payload_enc = ?, updated_at = ? WHERE id = ?').run(
    nextStatus,
    encryptJson(nextPayload),
    now,
    String(row.id)
  );
  res.json({ ...nextPayload, status: nextStatus, is_verified_fact: false });
});

apiV1Router.delete('/hypotheses/:id', (req, res) => {
  const profile = resolveProfile(req, res);
  const info = db.prepare('DELETE FROM v1_hypotheses WHERE id = ? AND profile_id = ?').run(req.params.id, profile.id);
  if (!info.changes) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Гипотеза не найдена.' });
    return;
  }
  logAudit(profile.id, 'web', 'HYPOTHESIS_DELETED', `id=${req.params.id}`);
  res.json({ deleted: true, id: req.params.id });
});

// ===========================
// 9. CHANGES SYNC (CURSOR PAGINATION, §69)
// ===========================
apiV1Router.get('/pairs/:id/changes', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const pair = requireActivePairMember(req.params.id, profile.id);
    const cursor = typeof req.query.cursor === 'string' && req.query.cursor ? req.query.cursor : '1970-01-01T00:00:00.000Z';
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || DEFAULT_PAGE_LIMIT)));

    const threads = db
      .prepare('SELECT id, status, version, updated_at FROM v1_threads WHERE pair_id = ? AND updated_at > ? ORDER BY updated_at ASC LIMIT ?')
      .all(pair.id, cursor, limit) as Array<{ id: string; status: string; version: number; updated_at: string }>;
    const meetups = db
      .prepare('SELECT id, status, version, updated_at FROM v1_meetups WHERE pair_id = ? AND updated_at > ? ORDER BY updated_at ASC LIMIT ?')
      .all(pair.id, cursor, limit) as Array<{ id: string; status: string; version: number; updated_at: string }>;

    const combined = [
      ...threads.map((t) => ({ kind: 'thread', ...t })),
      ...meetups.map((m) => ({ kind: 'meetup', ...m })),
    ]
      .sort((a, b) => a.updated_at.localeCompare(b.updated_at))
      .slice(0, limit);

    res.json({
      items: combined,
      next_cursor: combined.length > 0 ? combined[combined.length - 1].updated_at : cursor,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка синхронизации изменений.');
  }
});

// ===========================
// 10. SOLO INTEGRITY-CHECKED EXPORT & RESTORE (A18)
// ===========================
apiV1Router.post('/solo/export', (req, res) => {
  const profile = resolveProfile(req, res);
  const archive = exportProfileData(profile.id);
  const canonicalJson = JSON.stringify(archive);
  const sha256 = crypto.createHash('sha256').update(canonicalJson).digest('hex');
  res.json({
    manifest: {
      schema_version: '1.0',
      owner_profile_id: profile.id,
      exported_at: new Date().toISOString(),
      sha256,
      warning: 'Локальный архив содержит личные данные. Храните в безопасном месте; при потере устройства без архива восстановление невозможно.',
    },
    archive,
  });
});

apiV1Router.post('/solo/restore', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const { manifest, archive } = (req.body || {}) as {
      manifest?: { sha256?: string; owner_profile_id?: string };
      archive?: { universe?: { nodes?: Array<Record<string, unknown>> } };
    };
    if (!manifest?.sha256 || !archive) {
      res.status(422).json({ code: 'INVALID_ARCHIVE', message: 'Отсутствует manifest или archive.' });
      return;
    }
    const computed = crypto.createHash('sha256').update(JSON.stringify(archive)).digest('hex');
    if (computed !== manifest.sha256) {
      res.status(422).json({ code: 'CHECKSUM_MISMATCH', message: 'Контрольная сумма SHA-256 не совпадает — архив повреждён или изменён.' });
      return;
    }
    if (manifest.owner_profile_id && manifest.owner_profile_id !== profile.id) {
      res.status(403).json({ code: 'ACCOUNT_MISMATCH', message: 'Нельзя восстановить архив другого аккаунта в текущий профиль.' });
      return;
    }
    // Safe idempotent restore of SOLO universe nodes ONLY (never touches DUO or other accounts)
    const nodes = Array.isArray(archive.universe?.nodes) ? archive.universe!.nodes! : [];
    const now = new Date().toISOString();
    let restored = 0;
    runInSqliteTx(() => {
      for (const n of nodes) {
        const nid = String(n.id || '');
        if (!nid) continue;
        const exists = db.prepare('SELECT id FROM universe_nodes WHERE id = ? AND profile_id = ?').get(nid, profile.id);
        if (exists) continue;
        db.prepare(`
          INSERT OR IGNORE INTO universe_nodes (
            id, profile_id, node_kind, star_type, domain_id, personality_layer, parent_id,
            pos_x, pos_y, pos_z, visual_size, visual_brightness, visual_color, visual_glow, orbit_speed,
            privacy_scope, source_kind, verification_status, archived, version,
            payload_enc, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 1, 0.85, '#7db1ff', 0.7, 0.1, 'private', 'manual', ?, ?, 1, ?, ?, ?)
        `).run(
          `${nid}_rest_${crypto.randomBytes(2).toString('hex')}`,
          profile.id,
          String(n.node_kind || 'star'),
          n.star_type ? String(n.star_type) : null,
          n.domain_id ? String(n.domain_id) : null,
          n.personality_layer ? String(n.personality_layer) : null,
          null,
          String(n.verification_status || 'reported'),
          n.archived ? 1 : 0,
          encryptJson(n.payload || {}),
          String(n.created_at || now),
          now
        );
        restored += 1;
      }
    });
    res.json({ ok: true, restored_universe_nodes: restored, checksum_verified: true });
  } catch (err) {
    sendError(res, err, 'Ошибка восстановления архива.');
  }
});
