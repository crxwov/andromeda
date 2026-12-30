import express from 'express';
import { db } from '../db';
import { hasAuthAccount, validateAndTouchSession } from '../auth';
import { generateStructuredJson, resolveAiConfig } from '../aiClient';
import { getConsentEpoch, resolveConsentGranted } from '../security/core';
import { getAuthToken, resolveProfile, sendError } from '../middleware';

export const guideSyncRouter = express.Router();

const ALLOWED_STATUS = new Set(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED']);
const ALLOWED_LEVELS = new Set(['BEGINNER', 'STANDARD', 'ADVANCED']);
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
const ALLOWED_SCENARIOS = new Set([
  'solo_first_space',
  'universe_objects',
  'mind_reflection',
  'memory_and_privacy',
  'duo_shared_space',
  'bridge_transfers',
  'care_mode_guide',
  'goals_and_tasks',
  'calendar_and_tracker',
  'analytics_interpretation',
  'ai_companion_guide',
  'life_skills_wear_voice',
]);

interface ScenarioProgressPayload {
  version: number;
  status: string;
  currentStep: number;
  completedSteps: number[];
  skippedSteps: number[];
  updatedAt: string;
}

interface GuideSyncPayload {
  version: 1;
  status: string;
  tourStep: number;
  hintsEnabled: boolean;
  guidanceLevel: string;
  hintsDismissed: Record<string, boolean>;
  milestonesCompleted: Record<string, boolean>;
  featuresVisited: Record<string, boolean>;
  scenarioProgress: Record<string, ScenarioProgressPayload>;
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

function sanitizeStepNums(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const nums = new Set<number>();
  for (const item of raw.slice(0, 20)) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= 0 && n <= 15) nums.add(n);
  }
  return Array.from(nums).sort((a, b) => a - b);
}

function sanitizeScenarios(raw: unknown, fallbackIso: string): Record<string, ScenarioProgressPayload> {
  const out: Record<string, ScenarioProgressPayload> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!ALLOWED_SCENARIOS.has(id) || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const e = entry as Record<string, unknown>;
    const version = Number.isInteger(Number(e.version)) && Number(e.version) >= 1 ? Math.min(99, Number(e.version)) : 1;
    const currentStep = Number.isFinite(Number(e.currentStep)) ? Math.max(0, Math.min(15, Math.floor(Number(e.currentStep)))) : 0;
    out[id] = {
      version,
      status: ALLOWED_STATUS.has(String(e.status)) ? String(e.status) : 'NOT_STARTED',
      currentStep,
      completedSteps: sanitizeStepNums(e.completedSteps),
      skippedSteps: sanitizeStepNums(e.skippedSteps),
      updatedAt: safeParseIso(e.updatedAt, fallbackIso),
    };
  }
  return out;
}

function mergeScenarios(
  current: Record<string, ScenarioProgressPayload>,
  incoming: Record<string, ScenarioProgressPayload>
): Record<string, ScenarioProgressPayload> {
  const out: Record<string, ScenarioProgressPayload> = { ...current };
  for (const [id, inc] of Object.entries(incoming)) {
    const cur = out[id];
    if (!cur) {
      out[id] = inc;
      continue;
    }
    if (inc.version > cur.version) {
      out[id] = inc;
      continue;
    }
    if (inc.version < cur.version) {
      continue;
    }
    const curMs = Date.parse(cur.updatedAt || '');
    const incMs = Date.parse(inc.updatedAt || '');
    const incNewer = Number.isFinite(incMs) && (!Number.isFinite(curMs) || incMs >= curMs);
    out[id] = {
      version: cur.version,
      status: incNewer ? inc.status : cur.status,
      currentStep: incNewer ? inc.currentStep : cur.currentStep,
      completedSteps: Array.from(new Set([...cur.completedSteps, ...inc.completedSteps])).sort((a, b) => a - b),
      skippedSteps: Array.from(new Set([...cur.skippedSteps, ...inc.skippedSteps])).sort((a, b) => a - b),
      updatedAt: incNewer ? inc.updatedAt : cur.updatedAt,
    };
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
      return JSON.parse(String(v || '{}')) as Record<string, unknown>;
    } catch {
      return {};
    }
  };
  const updatedAt = String(row.updated_at || new Date(0).toISOString());
  const rawLevel = String(row.guidance_level || 'STANDARD');
  return {
    version: 1,
    status: ALLOWED_STATUS.has(String(row.status)) ? String(row.status) : 'NOT_STARTED',
    tourStep: Math.max(0, Math.min(5, Math.floor(Number(row.tour_step || 0)))),
    hintsEnabled: Number(row.hints_enabled) !== 0,
    guidanceLevel: ALLOWED_LEVELS.has(rawLevel) ? rawLevel : 'STANDARD',
    hintsDismissed: sanitizeBoolMap(safeJson(row.hints_dismissed_json), ALLOWED_HINTS),
    milestonesCompleted: sanitizeBoolMap(safeJson(row.milestones_json), ALLOWED_MILESTONES),
    featuresVisited: sanitizeBoolMap(safeJson(row.features_visited_json), ALLOWED_TABS),
    scenarioProgress: sanitizeScenarios(safeJson(row.scenarios_json), updatedAt),
    revision: Math.max(1, Number(row.revision || 1)),
    updatedAt,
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
    const updatedAt = safeParseIso(b.updatedAt, nowIso);
    const rawLevel = String(b.guidanceLevel || 'STANDARD');
    const incoming: GuideSyncPayload = {
      version: 1,
      status: ALLOWED_STATUS.has(String(b.status)) ? String(b.status) : 'NOT_STARTED',
      tourStep: Number.isFinite(Number(b.tourStep)) ? Math.max(0, Math.min(5, Math.floor(Number(b.tourStep)))) : 0,
      hintsEnabled: b.hintsEnabled !== false,
      guidanceLevel: ALLOWED_LEVELS.has(rawLevel) ? rawLevel : 'STANDARD',
      hintsDismissed: sanitizeBoolMap(b.hintsDismissed, ALLOWED_HINTS),
      milestonesCompleted: sanitizeBoolMap(b.milestonesCompleted, ALLOWED_MILESTONES),
      featuresVisited: sanitizeBoolMap(b.featuresVisited, ALLOWED_TABS),
      scenarioProgress: sanitizeScenarios(b.scenarioProgress, updatedAt),
      updatedAt,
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
            owner_key, status, tour_step, hints_enabled, guidance_level,
            hints_dismissed_json, milestones_json, features_visited_json, scenarios_json,
            last_client_op_id, revision, schema_version, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 2, ?)
        `).run(
          ownerKey,
          incoming.status,
          incoming.tourStep,
          incoming.hintsEnabled ? 1 : 0,
          incoming.guidanceLevel,
          JSON.stringify(incoming.hintsDismissed),
          JSON.stringify(incoming.milestonesCompleted),
          JSON.stringify(incoming.featuresVisited),
          JSON.stringify(incoming.scenarioProgress),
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
        guidanceLevel: incomingIsNewer && b.guidanceLevel !== undefined ? incoming.guidanceLevel : current.guidanceLevel,
        hintsDismissed: mergeBoolMaps(current.hintsDismissed, incoming.hintsDismissed),
        milestonesCompleted: mergeBoolMaps(current.milestonesCompleted, incoming.milestonesCompleted),
        featuresVisited: mergeBoolMaps(current.featuresVisited, incoming.featuresVisited),
        scenarioProgress: mergeScenarios(current.scenarioProgress, incoming.scenarioProgress),
        updatedAt: incomingIsNewer ? incoming.updatedAt : current.updatedAt,
      };
      const nextRev = current.revision + 1;

      db.prepare(`
        UPDATE guide_state_sync
        SET status = ?, tour_step = ?, hints_enabled = ?, guidance_level = ?,
            hints_dismissed_json = ?, milestones_json = ?, features_visited_json = ?, scenarios_json = ?,
            last_client_op_id = ?, revision = ?, schema_version = 2, updated_at = ?
        WHERE owner_key = ?
      `).run(
        merged.status,
        merged.tourStep,
        merged.hintsEnabled ? 1 : 0,
        merged.guidanceLevel,
        JSON.stringify(merged.hintsDismissed),
        JSON.stringify(merged.milestonesCompleted),
        JSON.stringify(merged.featuresVisited),
        JSON.stringify(merged.scenarioProgress),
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

/**
 * Honest AI Guidance Assistant:
 * - Strictly consent-gated (ai_dialogue) with consent_epoch freshness check.
 * - Never auto-attaches private diary, memory, or DUO records.
 * - Never simulates AI when provider credentials are absent.
 */
guideSyncRouter.post('/ai-explain', async (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!profile?.id) return;

    if (!resolveConsentGranted(profile.id, 'ai_dialogue')) {
      res.status(403).json({
        code: 'CONSENT_REQUIRED',
        message: 'Для AI-подсказки нужно явное согласие на обработку текста в AI-диалоге.',
        staticFallbackAvailable: true,
      });
      return;
    }

    const config = resolveAiConfig();
    if (!config) {
      res.status(401).json({
        code: 'AI_NOT_CONFIGURED',
        message: 'Внешний AI-провайдер не настроен. Используйте встроенные статические пояснения и примеры.',
        staticFallbackAvailable: true,
      });
      return;
    }

    const b = (req.body || {}) as Record<string, unknown>;
    const currentModule = String(b.currentModule || 'general').trim().slice(0, 60);
    const questionId = String(b.questionId || '').trim().slice(0, 80);
    const scenarioStep = String(b.scenarioStep || '').trim().slice(0, 120);
    const explainType = ['simpler', 'example', 'formulate', 'difference', 'custom'].includes(String(b.explainType || ''))
      ? String(b.explainType)
      : 'custom';
    const questionTitle = String(b.questionTitle || '').trim().slice(0, 260);
    const questionPrompt = String(b.questionPrompt || '').trim().slice(0, 500);
    const userIntent = String(b.userIntent || '').trim().slice(0, 400);

    if (!questionTitle && !userIntent) {
      res.status(400).json({ code: 'PROMPT_REQUIRED', message: 'Укажите вопрос или этап, который нужно пояснить.' });
      return;
    }

    const startEpoch = getConsentEpoch(profile.id);
    const result = await generateStructuredJson<{
      explanation?: string;
      examples?: string[];
      tip?: string;
    }>({
      config,
      systemInstruction:
        'Ты — спокойный редактор-проводник интерфейса ANDROMEDA. Помоги человеку понять смысл вопроса или этапа интерфейса на русском языке (на ты). ' +
        'Запрещено: ставить диагнозы, навязывать психологические выводы, просить травматические или интимные детали, утверждать что ты что-то сохранил или отправил. ' +
        'Примеры подавай только как возможные ориентиры, не как единственно правильный ответ.',
      userPrompt: `Раздел: ${currentModule}${questionId ? ` · Вопрос ID: ${questionId}` : ''}${scenarioStep ? ` · Этап: ${scenarioStep}` : ''} · Тип: ${explainType}\nТема/вопрос: ${questionTitle}\nТекст: ${questionPrompt}\nЗапрос пользователя: ${userIntent || 'Объясни проще и приведи нейтральный пример.'}`,
      jsonSchema: {
        type: 'object',
        required: ['explanation', 'examples'],
        properties: {
          explanation: { type: 'string' },
          examples: { type: 'array', items: { type: 'string' } },
          tip: { type: 'string' },
        },
      },
      timeoutMs: 25000,
    });

    if (!resolveConsentGranted(profile.id, 'ai_dialogue') || getConsentEpoch(profile.id) !== startEpoch) {
      res.status(403).json({
        code: 'CONSENT_EPOCH_STALE',
        message: 'Согласие было изменено во время запроса; ответ отклонён.',
        staticFallbackAvailable: true,
      });
      return;
    }

    const explanation = typeof result.explanation === 'string' ? result.explanation.trim().slice(0, 1200) : '';
    if (!explanation) {
      res.status(502).json({
        code: 'AI_INVALID_JSON',
        message: 'Модель вернула пустое пояснение. Используйте встроенную подсказку.',
        staticFallbackAvailable: true,
      });
      return;
    }

    const examples = Array.isArray(result.examples)
      ? result.examples.map((x) => String(x || '').trim().slice(0, 240)).filter(Boolean).slice(0, 3)
      : [];
    const tip = typeof result.tip === 'string' ? result.tip.trim().slice(0, 260) : '';

    res.json({
      explanation,
      examples,
      tip,
      isAiHypothesis: true,
      disclaimer: 'Пояснение сформировано AI только по тексту этого вопроса (без твоего дневника). Это ориентир, а не диагноз.',
    });
  } catch (err) {
    sendError(res, err, 'Не удалось получить пояснение от AI. Попробуй встроенную справку.');
  }
});
