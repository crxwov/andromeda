import express from 'express';
import { db } from '../db';
import { hasAuthAccount, validateAndTouchSession } from '../auth';
import { getAuthToken, resolveProfile, sendError } from '../middleware';

export const guideSyncRouter = express.Router();

const ALLOWED_STATUS = new Set(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED']);
const ALLOWED_HINTS = new Set([
  'empty_universe',
  'create_sphere',
  'open_sphere',
  'create_entry',
  'ai_intro',
  'duo_intro',
  'tracker_intro',
  'calendar_intro',
  'inspector_intro',
  'care_intro',
]);
const ALLOWED_MILESTONES = new Set([
  'first_sphere',
  'first_entry',
  'try_ai',
  'explore_calendar',
  'customize_space',
  'learn_duo',
]);
const ALLOWED_TABS = new Set([
  'universe',
  'assistant',
  'calendar',
  'tracker',
  'relationships',
  'memory',
  'care',
  'landing',
]);

interface GuideSyncPayload {
  version: 1;
  status: string;
  tourStep: number;
  hintsEnabled: boolean;
  hintsDismissed: Record<string, boolean>;
  milestonesCompleted: Record<string, boolean>;
  featuresVisited: Record<string, boolean>;
  updatedAt: string;
}

function sanitizeBoolMap(raw: unknown, allowlist: Set<string>): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (allowlist.has(k) && v === true) {
      out[k] = true;
    }
  }
  return out;
}

function mergeBoolMaps(a: Record<string, boolean>, b: Record<string, boolean>): Record<string, boolean> {
  const out: Record<string, boolean> = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (v === true) out[k] = true;
  }
  return out;
}

function safeParseIso(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return fallback;
  return new Date(ms).toISOString();
}

function resolveGuideOwnerKey(req: express.Request, res: express.Response): string | null {
  if (hasAuthAccount()) {
    const st = validateAndTouchSession(getAuthToken(req));
    if (!st.authenticated || !st.accountId) {
      res.status(401).json({ code: 'AUTH_REQUIRED', message: 'Требуется вход в аккаунт.' });
      return null;
    }
    return `account:${st.accountId}`;
  }
  const profile = resolveProfile(req, res);
  if (!profile?.id) return null;
  return `profile:${profile.id}`;
}

function rowToState(row: Record<string, unknown>): GuideSyncPayload & { revision: number } {
  const safeJson = (v: unknown) => {
    try {
      return JSON.parse(String(v || '{}')) as Record<string, boolean>;
    } catch {
      return {};
    }
  };
  return {
    version: 1,
    status: ALLOWED_STATUS.has(String(row.status)) ? String(row.status) : 'NOT_STARTED',
    tourStep: Math.max(0, Math.min(5, Math.floor(Number(row.tour_step || 0)))),
    hintsEnabled: Number(row.hints_enabled) !== 0,
    hintsDismissed: sanitizeBoolMap(safeJson(row.hints_dismissed_json), ALLOWED_HINTS),
    milestonesCompleted: sanitizeBoolMap(safeJson(row.milestones_json), ALLOWED_MILESTONES),
    featuresVisited: sanitizeBoolMap(safeJson(row.features_visited_json), ALLOWED_TABS),
    revision: Math.max(1, Number(row.revision || 1)),
    updatedAt: String(row.updated_at || new Date(0).toISOString()),
  };
}

guideSyncRouter.get('/state', (req, res) => {
  try {
    const ownerKey = resolveGuideOwnerKey(req, res);
    if (!ownerKey) return;
    const row = db
      .prepare('SELECT * FROM guide_state_sync WHERE owner_key = ?')
      .get(ownerKey) as Record<string, unknown> | undefined;
    if (!row) {
      res.json({ exists: false, state: null });
      return;
    }
    res.json({ exists: true, state: rowToState(row) });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки состояния ANDROMEDA GUIDE.');
  }
});

guideSyncRouter.put('/state', (req, res) => {
  try {
    const ownerKey = resolveGuideOwnerKey(req, res);
    if (!ownerKey) return;
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({ code: 'INVALID_BODY', message: 'Ожидается JSON-объект состояния гида.' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const rawOpId = typeof b.clientOpId === 'string' ? b.clientOpId.trim().slice(0, 80) : '';
    const clientOpId = rawOpId && /^[a-zA-Z0-9_.:-]+$/.test(rawOpId) ? rawOpId : null;

    const nowIso = new Date().toISOString();
    const incoming: GuideSyncPayload = {
      version: 1,
      status: ALLOWED_STATUS.has(String(b.status)) ? String(b.status) : 'NOT_STARTED',
      tourStep: Number.isFinite(Number(b.tourStep)) ? Math.max(0, Math.min(5, Math.floor(Number(b.tourStep)))) : 0,
      hintsEnabled: b.hintsEnabled !== false,
      hintsDismissed: sanitizeBoolMap(b.hintsDismissed, ALLOWED_HINTS),
      milestonesCompleted: sanitizeBoolMap(b.milestonesCompleted, ALLOWED_MILESTONES),
      featuresVisited: sanitizeBoolMap(b.featuresVisited, ALLOWED_TABS),
      updatedAt: safeParseIso(b.updatedAt, nowIso),
    };

    db.exec('BEGIN IMMEDIATE;');
    try {
      const existingRow = db
        .prepare('SELECT * FROM guide_state_sync WHERE owner_key = ?')
        .get(ownerKey) as Record<string, unknown> | undefined;

      if (existingRow && clientOpId && String(existingRow.last_client_op_id || '') === clientOpId) {
        db.exec('COMMIT;');
        res.json({ state: rowToState(existingRow), idempotentReplay: true });
        return;
      }

      if (!existingRow) {
        db.prepare(`
          INSERT INTO guide_state_sync (
            owner_key, status, tour_step, hints_enabled,
            hints_dismissed_json, milestones_json, features_visited_json,
            last_client_op_id, revision, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
        `).run(
          ownerKey,
          incoming.status,
          incoming.tourStep,
          incoming.hintsEnabled ? 1 : 0,
          JSON.stringify(incoming.hintsDismissed),
          JSON.stringify(incoming.milestonesCompleted),
          JSON.stringify(incoming.featuresVisited),
          clientOpId,
          incoming.updatedAt
        );
        db.exec('COMMIT;');
        res.json({ state: { ...incoming, revision: 1 }, idempotentReplay: false });
        return;
      }

      const current = rowToState(existingRow);
      const incomingMs = Date.parse(incoming.updatedAt);
      const currentMs = Date.parse(current.updatedAt);
      const incomingIsNewer = Number.isFinite(incomingMs) && (!Number.isFinite(currentMs) || incomingMs >= currentMs);

      const merged: GuideSyncPayload = {
        version: 1,
        status: incomingIsNewer ? incoming.status : current.status,
        tourStep: incomingIsNewer ? incoming.tourStep : current.tourStep,
        hintsEnabled: incomingIsNewer ? incoming.hintsEnabled : current.hintsEnabled,
        hintsDismissed: mergeBoolMaps(current.hintsDismissed, incoming.hintsDismissed),
        milestonesCompleted: mergeBoolMaps(current.milestonesCompleted, incoming.milestonesCompleted),
        featuresVisited: mergeBoolMaps(current.featuresVisited, incoming.featuresVisited),
        updatedAt: incomingIsNewer ? incoming.updatedAt : current.updatedAt,
      };
      const nextRev = current.revision + 1;

      db.prepare(`
        UPDATE guide_state_sync
        SET status = ?, tour_step = ?, hints_enabled = ?,
            hints_dismissed_json = ?, milestones_json = ?, features_visited_json = ?,
            last_client_op_id = ?, revision = ?, updated_at = ?
        WHERE owner_key = ?
      `).run(
        merged.status,
        merged.tourStep,
        merged.hintsEnabled ? 1 : 0,
        JSON.stringify(merged.hintsDismissed),
        JSON.stringify(merged.milestonesCompleted),
        JSON.stringify(merged.featuresVisited),
        clientOpId,
        nextRev,
        merged.updatedAt,
        ownerKey
      );
      db.exec('COMMIT;');
      res.json({ state: { ...merged, revision: nextRev }, idempotentReplay: false });
    } catch (txErr) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback failure
      }
      throw txErr;
    }
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения состояния ANDROMEDA GUIDE.');
  }
});
