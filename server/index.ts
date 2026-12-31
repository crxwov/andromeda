import './loadEnv';
import './startupGuard';
import express from 'express';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AccountRole,
  AnswerEntry,
  AssistantTopic,
  CalendarEventItem,
  CareStaffRole,
  FearEntry,
  HabitAnswer,
  HabitCategory,
  HabitCravingLog,
  PersonalGoal,
  ProfileMode,
  StateCheckin,
  UserProfile,
} from '../shared/types';
import {
  AiServiceError,
  clearServerAiSettings,
  generateStructuredJson,
  getHealthStatus,
  resolveAiConfig,
  saveServerAiSettings,
  validateAiBaseUrl,
} from './aiClient';
import {
  decomposeGoalWithAi,
  evaluateAdaptiveProbe,
  generateAssistantReply,
  generateHabitPlanWithAi,
  generatePeriodReviewWithAi,
  runFullReportPipeline,
  supportMissedTaskWithAi,
} from './aiServices';
import {
  AuthError,
  bindProfileToAccount,
  changeAccountPassword,
  createAuthInvite,
  deleteAccountInTx,
  disableAuthAccount,
  grantProfileBindConsent,
  hasAuthAccount,
  isExplicitDevMode,
  listActiveSessions,
  listAuthAccounts,
  listAuthInvites,
  listProfileBindConsents,
  loginAccount,
  logoutSession,
  registerAccount,
  revokeAllSessionsForAccount,
  revokeAuthInvite,
  revokeProfileBindConsent,
  revokeSessionByPublicId,
  setAutoLockMinutes,
  validateAndTouchSession,
  verifyAccountPasswordByToken,
} from './auth';
import { decryptSensitive, encryptSensitive } from './crypto';
import {
  addCareHelpRequest,
  addClinicalAlert,
  appendMessage,
  createConversation,
  createProfile,
  db,
  deleteAnswer,
  deleteCalendarEvent,
  deleteCheckin,
  deleteConversation,
  deleteGoal,
  deleteHabitCraving,
  deletePushSubscription,
  exportProfileData,
  getConsent,
  getReminderSettings,
  listAnswers,
  listAuditLogs,
  listCalendarEvents,
  listCareHelpRequests,
  listCheckins,
  listClinicalAlerts,
  listConversations,
  listFears,
  listGoals,
  listHabitAnswers,
  listHabitCravings,
  listHabitPlans,
  listMessages,
  listPeriodReviews,
  listProfiles,
  listReports,
  logAudit,
  saveCheckin,
  saveFears,
  saveHabitCraving,
  savePeriodReview,
  savePushSubscription,
  saveReminderSettings,
  setConsent,
  updateProfilePreferences,
  upsertAnswer,
  upsertCalendarEvent,
  upsertGoal,
  upsertHabitAnswer,
} from './db';
import { buildCalendarIcs } from './ics';
import {
  buildNeutralPushPayload,
  getPublicVapidKey,
  maskDeviceToken,
  saveDevicePushToken,
  sendPushToProfile,
  startReminderScheduler,
  stopReminderScheduler,
} from './pushService';
import { resolveFcmConfigFromEnv } from './modules/fcmAdapter';
import { resolveConsentGranted } from './security/core';
import { assertCareAccess, findActiveCareDelegation, isProductionEnvironment, runInSqliteTx, validateBridgeDirection } from './security/core';
import {
  detectAbuseOrImmediateThreat,
  detectAnswerCrisis,
  detectCheckinCrisis,
  detectHabitMedicalEmergency,
  detectTextCrisis,
} from './safety';
import {
  createTelegramLinkCode,
  getTelegramLinkStatus,
  startTelegramBotPolling,
  stopTelegramBotPolling,
  unlinkTelegramProfile,
  verifyAndSaveTelegramToken,
} from './telegramBot';
import {
  authorizeAndResolveProfile,
  createRateLimiter,
  getAuthToken,
  isMinorsCareFlagEnabled,
  isProfileAccessPermitted,
  requireAuthIfEnabled,
  resolveProfile,
  sendError,
} from './middleware';
import { migrateUpPhaseA } from './migrations/phaseA';
import { migrateUniverseV1 } from './migrations/universeV1';
import { migrateCoreV1 } from './migrations/coreV1';
import { migrateCoreV2 } from './migrations/coreV2';
import { migrateEcosystemV2 } from './migrations/ecosystemV2';
import { migratePhase10 } from './migrations/phase10';
import { migrateSessionHashing } from './migrations/sessionHashing';
import { migrateAuthInvites } from './migrations/authInvites';
import { migrateDataHygiene } from './migrations/dataHygiene';
import { migrateGuideState, migrateGuideStateV2 } from './migrations/guideState';
import {
  flushPendingFileDeletions,
  persistDeletionTombstones,
  wipeProfileDataInTx,
} from './dataRegistry';
import { governanceRouter } from './modules/governance';
import { initSchemaV4 } from './modules/schemaV4';
import { lifeRouter, mindRouter, skillsRouter, studioRouter, wearRouter } from './modules/mindLifeSkills';
import { getProfileVoiceDirPath, voiceRouter } from './modules/voice';
import { bridgeRouter, relationshipsRouter } from './modules/relationshipsBridge';
import { careExtendedRouter } from './modules/careEnhanced';
import { universeRouter } from './modules/universe';
import { insightsRouter } from './modules/insights';
import { guideSyncRouter } from './modules/guideSync';
import { apiV1Router } from './modules/apiV1';
import { emailOtpRouter } from './modules/emailOtp';
import { astrocortexRouter } from './modules/astrocortex';
import { digitalTwinRouter } from './modules/digitalTwin';
import { intelligenceCoreRouter, knowledgeRouter, memoryV2Router } from './modules/knowledgeMemoryCore';
import { anticipationsRouter, scenariosRouter, timeMachineRouter } from './modules/timeAndFutures';
import { dreamsRouter, lifeSimulatorRouter, narrativesRouter, selfLabRouter } from './modules/developmentLab';
import { creativeStudioRouter, researchLabRouter, socialIntelRouter } from './modules/creativeResearchSocial';
import { adaptiveUiRouter, agentRouter, extensionsRouter, offlineSyncRouter, recoverInterruptedAgentTasks } from './modules/agentAndPlatform';
import { bridgeV2Router, careV2Router, duoV2Router } from './modules/duoCareBridgeV2';
import { createVerifiedRotatedBackup, getWorkerStats, startBackgroundWorkers, stopBackgroundWorkers } from './workers/backgroundWorkers';

initSchemaV4();
migrateUpPhaseA(db);
migrateUniverseV1(db);
migrateCoreV1(db);
migrateCoreV2(db);
migrateEcosystemV2(db);
migratePhase10(db);
migrateSessionHashing(db);
migrateAuthInvites(db);
migrateDataHygiene(db);
migrateGuideState(db);
migrateGuideStateV2(db);

// Additive performance indexes (idempotent; preserves deterministic schemaVersion 'guide_state_v2')
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_universe_nodes_prof_arch_updated ON universe_nodes(profile_id, archived, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_universe_nodes_prof_arch_kind ON universe_nodes(profile_id, archived, node_kind);
  CREATE INDEX IF NOT EXISTS idx_v2_memory_prof_del_updated ON v2_memory_items(profile_id, deleted_at, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_otp_expires ON email_otp_challenges(expires_at);
  CREATE TABLE IF NOT EXISTS device_push_tokens (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    platform TEXT NOT NULL CHECK (platform IN ('android_fcm', 'ios_apns')),
    token_enc TEXT NOT NULL,
    token_hmac TEXT NOT NULL,
    device_label TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_device_push_tokens_profile ON device_push_tokens(profile_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_device_push_tokens_hmac ON device_push_tokens(profile_id, token_hmac);
  CREATE TABLE IF NOT EXISTS telegram_processed_updates (
    update_id INTEGER PRIMARY KEY,
    status TEXT NOT NULL CHECK (status IN ('processing', 'done')),
    processed_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_tg_processed_at ON telegram_processed_updates(processed_at);
`);

if (fs.existsSync(path.resolve(process.cwd(), '.env'))) {
  try {
    process.loadEnvFile?.();
  } catch {
    // Ignore optional .env load failure
  }
}

const app = express();
// SEC-08: hide Express fingerprint header
app.disable('x-powered-by');
// SEC-04: trust first reverse proxy hop (nginx) so req.ip reflects client IP instead of proxy IP
const trustProxyRaw = process.env.DEEP_PROFILE_TRUST_PROXY;
if (trustProxyRaw === '0' || trustProxyRaw === 'false') {
  app.set('trust proxy', false);
} else {
  const hops = Number(trustProxyRaw ?? 1);
  app.set('trust proxy', Number.isFinite(hops) && hops >= 0 ? hops : 1);
}
// PERF-01: lightweight built-in gzip compression for compressible non-streaming, non-download, non-Range responses > 1 KB
app.use((req, res, next) => {
  const accept = String(req.headers['accept-encoding'] || '');
  if (!accept.includes('gzip') || req.method === 'HEAD' || req.headers.range) {
    next();
    return;
  }
  const origSend = res.send.bind(res);
  res.send = ((body?: unknown) => {
    if (
      res.headersSent ||
      res.statusCode === 206 ||
      res.getHeader('Content-Encoding') ||
      res.getHeader('Content-Range')
    ) {
      return origSend(body);
    }
    const cd = String(res.getHeader('Content-Disposition') || '');
    if (/attachment/i.test(cd)) return origSend(body);
    const ct = String(res.getHeader('Content-Type') || '');
    if (/text\/event-stream/i.test(ct)) return origSend(body);
    // Express sets Content-Type to application/json or text/html only inside origSend for raw objects/strings.
    const isCompressibleType =
      /^(application\/(json|javascript)|text\/(plain|html|css|javascript|csv)|image\/svg\+xml)/i.test(ct) ||
      (!ct && body !== null && (typeof body === 'string' || (typeof body === 'object' && !Buffer.isBuffer(body))));
    if (!isCompressibleType || body === undefined || body === null) return origSend(body);
    const MAX_SYNC_GZIP_BYTES = 2 * 1024 * 1024;
    if (typeof body === 'string') {
      const byteLen = Buffer.byteLength(body, 'utf8');
      if (byteLen < 1024 || byteLen > MAX_SYNC_GZIP_BYTES) return origSend(body);
    } else if (Buffer.isBuffer(body)) {
      if (body.length < 1024 || body.length > MAX_SYNC_GZIP_BYTES) return origSend(body);
    }
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');
    if (buf.length < 1024 || buf.length > MAX_SYNC_GZIP_BYTES) return origSend(body);
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.removeHeader('Content-Length');
    if (!ct) {
      res.setHeader('Content-Type', typeof body === 'string' ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8');
    }
    return origSend(zlib.gzipSync(buf));
  }) as typeof res.send;
  next();
});

// Security Headers + CORS for Capacitor Android WebView & local development
app.use((req, res, next) => {
  const prod = isProductionEnvironment();
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(), payment=()');
  if (prod) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  // SEC-08: omit localhost connect-src in production CSP
  const connectSrc = prod
    ? "connect-src 'self' capacitor://localhost"
    : "connect-src 'self' http://127.0.0.1:* http://localhost:* capacitor://localhost";
  res.setHeader(
    'Content-Security-Policy',
    `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; media-src 'self' blob:; ${connectSrc}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`
  );
  if (req.path.startsWith('/api/') || req.path.startsWith('/v1/') || req.path.startsWith('/v2/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  const origin = req.headers.origin;
  const exactAllowedOrigins = new Set([
    'https://localhost',
    'capacitor://localhost',
    'ionic://localhost',
  ]);
  const isLocalDevOrigin =
    !prod &&
    typeof origin === 'string' &&
    /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/.test(origin);
  if (origin && (exactAllowedOrigins.has(origin) || isLocalDevOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-profile-id, x-auth-token, Idempotency-Key, x-idempotency-key');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

const authRateLimit = createRateLimiter(40, 60_000, 'auth');
const aiRateLimit = createRateLimiter(90, 60_000, 'ai');

app.use(requireAuthIfEnabled);
app.use(authorizeAndResolveProfile);
// Scope JSON parsing AFTER auth & profile isolation so unauthenticated/unauthorized callers cannot force 15 MB buffering
const standardJsonParser = express.json({ limit: '512kb' });
const uploadJsonParser = express.json({ limit: '15mb' });
const LARGE_JSON_POST_RE = /^\/(?:v2\/memory\/upload|v1\/pairs\/[^/]+\/moments|api\/voice|v1\/solo\/restore)\/?$/i;
app.use((req, res, next) => {
  if (req.method === 'POST' && LARGE_JSON_POST_RE.test(req.path)) {
    uploadJsonParser(req, res, next);
    return;
  }
  standardJsonParser(req, res, next);
});
app.use('/api', governanceRouter);

app.use('/api/mind', mindRouter);
app.use('/api/assessment-studio', studioRouter);
app.use('/api/life', lifeRouter);
app.use('/api/skills', skillsRouter);
app.use('/api/wear', wearRouter);
app.use('/api/voice', voiceRouter);
app.use('/api/relationships', relationshipsRouter);
app.use('/api/bridge', bridgeRouter);
app.use('/api/care', careExtendedRouter);
app.use('/api/universe', universeRouter);
app.use('/api/insights', insightsRouter);
app.use('/api/guide', guideSyncRouter);
app.use('/v1/auth/otp', emailOtpRouter);
app.use('/v1/graph', astrocortexRouter);
app.get('/v1/ops/workers-status', (_req, res) => {
  const auth = res.locals.authStatus;
  if (auth?.hasAccount && auth.accountRole !== 'owner') {
    res.status(403).json({ code: 'OWNER_ONLY', message: 'Мониторинг фоновых воркеров доступен только владельцу.' });
    return;
  }
  res.json(getWorkerStats());
});
app.post('/v1/ops/backup', (_req, res) => {
  const auth = res.locals.authStatus;
  if (auth?.hasAccount && auth.accountRole !== 'owner') {
    res.status(403).json({ code: 'OWNER_ONLY', message: 'Запуск резервного копирования доступен только владельцу.' });
    return;
  }
  try {
    res.json(createVerifiedRotatedBackup());
  } catch (err) {
    sendError(res, err, 'Ошибка создания резервной копии.');
  }
});
app.use('/v1', apiV1Router);
// DEEP PROFILE 2.0 Ecosystem Routers (protected by requireAuthIfEnabled + authorizeAndResolveProfile + Cache-Control: no-store)
app.use('/v2/twin', digitalTwinRouter);
app.use('/v2/knowledge', knowledgeRouter);
app.use('/v2/memory', memoryV2Router);
app.use('/v2/core', intelligenceCoreRouter);
app.use('/v2/time', timeMachineRouter);
app.use('/v2/scenarios', scenariosRouter);
app.use('/v2/anticipations', anticipationsRouter);
app.use('/v2/dreams', dreamsRouter);
app.use('/v2/experiments', selfLabRouter);
app.use('/v2/simulations', lifeSimulatorRouter);
app.use('/v2/narratives', narrativesRouter);
app.use('/v2/creative', creativeStudioRouter);
app.use('/v2/research', researchLabRouter);
app.use('/v2/social', socialIntelRouter);
app.use('/v2/agent', agentRouter);
app.use('/v2/extensions', extensionsRouter);
app.use('/v2/offline', offlineSyncRouter);
app.use('/v2/ui-prefs', adaptiveUiRouter);
app.use('/v2/duo', duoV2Router);
app.use('/v2/care', careV2Router);
app.use('/v2/bridge', bridgeV2Router);

// Health & Auth
app.get('/api/health', (_req, res) => {
  res.json(getHealthStatus());
});

app.get('/api/auth/status', (req, res) => {
  res.json(validateAndTouchSession(getAuthToken(req)));
});

app.post('/api/auth/register', authRateLimit, (req, res) => {
  const { username, password, autoLockMinutes, displayName, accountRole, profileMode, careRole, bindProfileIds, setupToken, inviteCode } = (req.body || {}) as {
    username?: string;
    password?: string;
    autoLockMinutes?: number;
    displayName?: string;
    accountRole?: AccountRole;
    profileMode?: ProfileMode;
    careRole?: CareStaffRole;
    bindProfileIds?: string[];
    setupToken?: string;
    inviteCode?: string;
  };
  if (!username?.trim() || !password || password.length < 8) {
    res.status(400).json({ code: 'INVALID_CREDENTIALS', message: 'Укажите логин и пароль длиной не менее 8 символов.' });
    return;
  }
  try {
    const out = registerAccount(username, password, autoLockMinutes || 30, {
      displayName,
      accountRole,
      profileMode,
      careRole,
      bindProfileIds,
      setupToken,
      inviteCode,
      actorToken: getAuthToken(req),
    });
    res.json(out);
  } catch (err) {
    sendError(res, err, 'Ошибка регистрации аккаунта.');
  }
});

app.get('/api/auth/invites', (req, res) => {
  try {
    res.json({ items: listAuthInvites(getAuthToken(req)) });
  } catch (err) {
    sendError(res, err, 'Не удалось получить список приглашений.');
  }
});

app.post('/api/auth/invites', (req, res) => {
  try {
    const { label, ttlHours } = (req.body || {}) as { label?: string; ttlHours?: number };
    const created = createAuthInvite(getAuthToken(req), { label, ttlHours });
    res.status(201).json(created);
  } catch (err) {
    sendError(res, err, 'Не удалось создать приглашение.');
  }
});

app.delete('/api/auth/invites/:id', (req, res) => {
  try {
    const removed = revokeAuthInvite(getAuthToken(req), String(req.params.id || ''));
    if (!removed) {
      res.status(404).json({ code: 'INVITE_NOT_FOUND', message: 'Приглашение не найдено или уже использовано.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err, 'Не удалось отозвать приглашение.');
  }
});

app.get('/api/auth/bind-consents', (req, res) => {
  try {
    res.json({ items: listProfileBindConsents(getAuthToken(req)) });
  } catch (err) {
    sendError(res, err, 'Не удалось получить список согласий на привязку.');
  }
});

app.post('/api/auth/bind-consents', (req, res) => {
  try {
    const { profileId, targetUsername, ttlHours } = (req.body || {}) as {
      profileId?: string;
      targetUsername?: string;
      ttlHours?: number;
    };
    const consent = grantProfileBindConsent(getAuthToken(req), String(profileId || ''), String(targetUsername || ''), ttlHours);
    res.status(201).json(consent);
  } catch (err) {
    sendError(res, err, 'Не удалось выдать согласие на привязку профиля.');
  }
});

app.delete('/api/auth/bind-consents/:id', (req, res) => {
  try {
    const removed = revokeProfileBindConsent(getAuthToken(req), String(req.params.id || ''));
    if (!removed) {
      res.status(404).json({ code: 'CONSENT_NOT_FOUND', message: 'Согласие не найдено или уже использовано.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err, 'Не удалось отозвать согласие на привязку.');
  }
});

app.get('/api/auth/accounts', (req, res) => {
  const st = validateAndTouchSession(getAuthToken(req));
  if (hasAuthAccount() && (!st.authenticated || (st.accountRole !== 'owner' && st.accountRole !== 'care_admin'))) {
    res.status(403).json({ code: 'ADMIN_ONLY', message: 'Список учётных записей доступен только владельцу/администратору.' });
    return;
  }
  res.json(listAuthAccounts());
});

const loginFailuresByUser = new Map<string, { count: number; resetAt: number }>();

app.post('/api/auth/login', authRateLimit, (req, res) => {
  const { username, password } = (req.body || {}) as { username?: string; password?: string };
  if (!username || !password) {
    res.status(400).json({ code: 'MISSING_FIELDS', message: 'Введите имя пользователя и пароль.' });
    return;
  }
  const userKey = username.trim().toLowerCase();
  // SEC-04: rate-limit per (client IP + username) so one attacker IP cannot lock out the legitimate user
  const clientIp = req.ip || req.socket.remoteAddress || 'local';
  const attemptKey = `${clientIp}:${userKey}`;
  const limitEnabled = process.env.DEEP_PROFILE_DISABLE_RATE_LIMIT !== '1';
  if (limitEnabled) {
    const rec = loginFailuresByUser.get(attemptKey);
    if (rec && rec.resetAt > Date.now() && rec.count >= 12) {
      res.setHeader('Retry-After', String(Math.ceil((rec.resetAt - Date.now()) / 1000)));
      res.status(429).json({
        code: 'ACCOUNT_LOGIN_RATE_LIMITED',
        message: 'Слишком много неудачных попыток входа. Повторите позже.',
      });
      return;
    }
  }
  const out = loginAccount(username, password);
  if (!out) {
    if (limitEnabled) {
      const now = Date.now();
      const rec = loginFailuresByUser.get(attemptKey);
      if (!rec || rec.resetAt <= now) {
        loginFailuresByUser.set(attemptKey, { count: 1, resetAt: now + 10 * 60_000 });
      } else {
        rec.count += 1;
      }
    }
    res.status(401).json({ code: 'BAD_CREDENTIALS', message: 'Неверное имя пользователя или пароль.' });
    return;
  }
  loginFailuresByUser.delete(attemptKey);
  res.json(out);
});

app.post('/api/auth/logout', (req, res) => {
  logoutSession(getAuthToken(req));
  res.json({ ok: true });
});

app.get('/api/auth/sessions', (req, res) => {
  try {
    res.json({ items: listActiveSessions(getAuthToken(req)) });
  } catch (err) {
    sendError(res, err, 'Не удалось получить список сессий.');
  }
});

app.delete('/api/auth/sessions/:sessionId', (req, res) => {
  try {
    const removed = revokeSessionByPublicId(getAuthToken(req), String(req.params.sessionId || ''));
    if (!removed) {
      res.status(404).json({ code: 'SESSION_NOT_FOUND', message: 'Сессия не найдена.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err, 'Не удалось отозвать сессию.');
  }
});

app.post('/api/auth/sessions/revoke-all', (req, res) => {
  try {
    const keepCurrent = (req.body as { keepCurrent?: boolean } | undefined)?.keepCurrent !== false;
    const revoked = revokeAllSessionsForAccount(getAuthToken(req), keepCurrent);
    res.json({ ok: true, revoked });
  } catch (err) {
    sendError(res, err, 'Не удалось отозвать сессии.');
  }
});

app.post('/api/auth/change-password', authRateLimit, (req, res) => {
  try {
    const { currentPassword, newPassword } = (req.body || {}) as { currentPassword?: string; newPassword?: string };
    const out = changeAccountPassword(getAuthToken(req), String(currentPassword || ''), String(newPassword || ''));
    res.json(out);
  } catch (err) {
    sendError(res, err, 'Не удалось изменить пароль.');
  }
});

app.post('/api/auth/disable', authRateLimit, (req, res) => {
  try {
    disableAuthAccount(getAuthToken(req));
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err, 'Не удалось отключить вход по паролю.');
  }
});

app.patch('/api/auth/auto-lock', (req, res) => {
  const st = validateAndTouchSession(getAuthToken(req));
  if (hasAuthAccount() && !st.authenticated) {
    res.status(401).json({ code: 'AUTH_REQUIRED', message: 'Требуется авторизация.' });
    return;
  }
  const { minutes } = (req.body || {}) as { minutes?: number };
  if (typeof minutes === 'number') {
    setAutoLockMinutes(minutes, st.accountId);
  }
  res.json(validateAndTouchSession(getAuthToken(req)));
});

// Server-side AI settings (SEC-03: owner-only, password re-auth, URL allowlist, key reset on host change)
app.post('/api/settings/server-ai', authRateLimit, (req, res) => {
  try {
    const token = getAuthToken(req);
    const st = validateAndTouchSession(token);
    if (hasAuthAccount() && (!st.authenticated || st.accountRole !== 'owner')) {
      res.status(403).json({
        code: 'OWNER_ONLY',
        message: 'Изменение серверных настроек ИИ доступно только владельцу (owner).',
      });
      return;
    }
    const { provider, apiKey, baseUrl, model, clear, currentPassword } = (req.body || {}) as {
      provider?: 'gemini' | 'openai_compatible';
      apiKey?: string;
      baseUrl?: string;
      model?: string;
      clear?: boolean;
      currentPassword?: string;
    };
    if (hasAuthAccount()) {
      verifyAccountPasswordByToken(token, String(currentPassword || ''));
    }
    if (clear) {
      clearServerAiSettings();
      logAudit(st.allowedProfileIds?.[0] || 'personal-default', 'web', 'AI_PROVIDER_CLEARED', 'Настройки AI-провайдера очищены владельцем.');
      res.json(getHealthStatus());
      return;
    }
    if (provider !== 'gemini' && provider !== 'openai_compatible') {
      res.status(400).json({ code: 'INVALID_PROVIDER', message: 'Неизвестный тип провайдера.' });
      return;
    }
    let normalizedBaseUrl = baseUrl;
    if (baseUrl !== undefined) {
      const urlCheck = validateAiBaseUrl(baseUrl);
      if (!urlCheck.ok) {
        res.status(400).json({ code: 'AI_BASE_URL_NOT_ALLOWED', message: urlCheck.message });
        return;
      }
      normalizedBaseUrl = urlCheck.normalized;
    }
    const change = saveServerAiSettings({ provider, apiKey, baseUrl: normalizedBaseUrl, model });
    if (change.baseUrlChanged) {
      logAudit(
        st.allowedProfileIds?.[0] || 'personal-default',
        'web',
        'AI_PROVIDER_CHANGED',
        `AI baseUrl changed: ${change.previousHost || 'default'} -> ${change.nextHost || 'default'} (keyReset=${change.keyReset})`
      );
    }
    res.json({ ...getHealthStatus(), keyReset: change.keyReset, baseUrlChanged: change.baseUrlChanged });
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения настроек AI-провайдера.');
  }
});

app.post('/api/ai/test', aiRateLimit, async (_req, res) => {
  const resolved = resolveAiConfig();
  if (!resolved) {
    res.status(401).json({
      ok: false,
      code: 'AI_NOT_CONFIGURED',
      message: 'Серверный ключ или адрес ИИ-модели не настроены.',
      hint: 'Задайте GEMINI_API_KEY в .env или сохраните параметры в серверной конфигурации.',
    });
    return;
  }
  try {
    const ping = await generateStructuredJson<{ status: string }>({
      config: resolved,
      systemInstruction: 'Верни JSON {"status":"ok"}.',
      userPrompt: 'Проверка связи с моделью.',
      jsonSchema: { type: 'object', required: ['status'], properties: { status: { type: 'string' } } },
      timeoutMs: 15000,
    });
    res.json({ ok: true, provider: resolved.provider, model: resolved.model, status: ping.status });
  } catch (err) {
    if (err instanceof AiServiceError) {
      res.status(err.statusCode).json({ ok: false, code: err.code, message: err.message, hint: err.hint });
      return;
    }
    res.status(502).json({ ok: false, code: 'TEST_FAILED', message: 'Не удалось подключиться к модели.' });
  }
});

// Profiles (PERSONAL MODE vs CARE MODE)
app.get('/api/profiles', (req, res) => {
  const auth = validateAndTouchSession(getAuthToken(req));
  const mode = req.query.mode as ProfileMode | undefined;
  const minorsAllowed = isMinorsCareFlagEnabled();
  const list = listProfiles(mode).filter((p) => {
    if (!minorsAllowed && p.mode === 'care' && p.ageGroup !== 'adult') return false;
    return isProfileAccessPermitted(auth, p);
  });
  res.json(list);
});

app.post('/api/profiles', (req, res) => {
  const auth = validateAndTouchSession(getAuthToken(req));
  const { displayName, mode, ageGroup, careRole, guardianConsent, institutionApproved, isFictionalTest } =
    (req.body || {}) as {
      displayName?: string;
      mode?: ProfileMode;
      ageGroup?: UserProfile['ageGroup'];
      careRole?: CareStaffRole;
      guardianConsent?: boolean;
      institutionApproved?: boolean;
      isFictionalTest?: boolean;
    };
  if (!displayName?.trim()) {
    res.status(400).json({ code: 'INVALID_NAME', message: 'Укажите название профиля.' });
    return;
  }
  const targetMode: ProfileMode = mode === 'care' ? 'care' : 'personal';
  const targetAge: UserProfile['ageGroup'] = ageGroup === 'child' || ageGroup === 'teen' ? ageGroup : 'adult';
  if (targetAge !== 'adult' && !isMinorsCareFlagEnabled()) {
    res.status(403).json({
      code: 'MINORS_CARE_DISABLED',
      message: 'Профили несовершеннолетних отключены флагом CARE_MINORS_ENABLED=false до отдельной экспертной и правовой проработки.',
    });
    return;
  }
  if (auth.hasAccount && auth.accountRole === 'member' && targetMode === 'care') {
    res.status(403).json({
      code: 'CARE_ROLE_REQUIRED',
      message: 'Создание профилей CARE MODE недоступно для обычной учётной записи участника.',
    });
    return;
  }
  const created = createProfile({
    displayName,
    mode: targetMode,
    ageGroup: targetAge,
    careRole,
    guardianConsent,
    institutionApproved,
    isFictionalTest,
  });
  if (auth.hasAccount && auth.accountId && !(auth.accountRole === 'care_admin' && created.mode === 'care')) {
    bindProfileToAccount(auth.accountId, created.id);
  }
  res.status(201).json(created);
});

app.patch('/api/profiles/:id', (req, res) => {
  const auth = validateAndTouchSession(getAuthToken(req));
  const target = listProfiles().find((p) => p.id === req.params.id);
  if (!target) {
    res.status(404).json({ code: 'PROFILE_NOT_FOUND', message: 'Профиль не найден.' });
    return;
  }
  if (!isProfileAccessPermitted(auth, target)) {
    res.status(403).json({ code: 'PROFILE_FORBIDDEN', message: 'Нет прав на изменение чужого профиля.' });
    return;
  }
  const body = (req.body || {}) as Partial<UserProfile>;
  if (
    auth.hasAccount &&
    (body.careRole !== undefined || body.guardianConsent !== undefined || body.institutionApproved !== undefined) &&
    auth.accountRole !== 'owner' &&
    auth.accountRole !== 'care_admin'
  ) {
    res.status(403).json({
      code: 'ROLE_ESCALATION_FORBIDDEN',
      message: 'Изменение ролей CARE и институциональных допусков требует прав owner или care_admin.',
    });
    return;
  }
  const updated = updateProfilePreferences(req.params.id, body);
  if (!updated) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Профиль не найден.' });
    return;
  }
  res.json(updated);
});

// Consent
app.get('/api/consent', (req, res) => {
  res.json(getConsent(resolveProfile(req).id));
});

app.post('/api/consent', (req, res) => {
  const { granted } = (req.body || {}) as { granted?: boolean };
  res.json(setConsent(resolveProfile(req).id, Boolean(granted)));
});

// Assessment & Fears
function sendMaybePaginated<T>(req: express.Request, res: express.Response, items: T[]): void {
  const total = items.length;
  res.setHeader('X-Total-Count', String(total));
  const rawLimit = req.query.limit;
  const rawOffset = req.query.offset;
  if (rawLimit === undefined && rawOffset === undefined) {
    res.setHeader('X-Has-More', 'false');
    res.json(items);
    return;
  }
  const offset = Math.max(0, Number.isFinite(Number(rawOffset)) ? Math.floor(Number(rawOffset)) : 0);
  const limitNum = rawLimit !== undefined ? Number(rawLimit) : total;
  const limit = Math.max(1, Math.min(2000, Number.isFinite(limitNum) ? Math.floor(limitNum) : total || 1));
  const page = items.slice(offset, offset + limit);
  res.setHeader('X-Has-More', offset + page.length < total ? 'true' : 'false');
  res.json(page);
}

app.get('/api/bootstrap', (req, res) => {
  const profile = resolveProfile(req);
  const pid = profile.id;
  res.json({
    profileId: pid,
    consent: getConsent(pid),
    answers: listAnswers(pid),
    fears: listFears(pid),
    habitAnswers: listHabitAnswers(pid),
    habitCravings: listHabitCravings(pid),
    habitPlans: listHabitPlans(pid),
    reports: listReports(pid),
    conversations: listConversations(pid),
    goals: listGoals(pid),
    calendarEvents: listCalendarEvents(pid),
    checkins: listCheckins(pid),
    reviews: listPeriodReviews(pid),
    reminders: getReminderSettings(pid),
  });
});

app.get('/api/answers', (req, res) => {
  sendMaybePaginated(req, res, listAnswers(resolveProfile(req).id));
});

app.post('/api/answers', (req, res) => {
  const profile = resolveProfile(req);
  const body = (req.body || {}) as Partial<AnswerEntry>;
  if (!body.questionId || !body.domainId || !body.questionPrompt) {
    res.status(400).json({ code: 'INVALID_ANSWER', message: 'Некорректные поля ответа.' });
    return;
  }
  const saved = upsertAnswer({
    profileId: profile.id,
    questionId: body.questionId,
    domainId: body.domainId,
    topicTag: body.topicTag || '',
    questionPrompt: body.questionPrompt,
    temporalContext: body.temporalContext || '',
    kind: body.kind || 'choice',
    choiceId: body.choiceId,
    choiceLabel: body.choiceLabel,
    weight: body.weight,
    textValue: body.textValue,
    rationale: body.rationale,
    parentQuestionId: body.parentQuestionId,
    updatedAt: new Date().toISOString(),
  });

  const crisisTriggered = detectAnswerCrisis(saved);
  const abuseThreat = saved.textValue ? detectAbuseOrImmediateThreat(saved.textValue) : false;

  if ((crisisTriggered || abuseThreat) && profile.mode === 'care') {
    addClinicalAlert(
      profile.id,
      `CARE MODE · ${saved.questionId}`,
      abuseThreat
        ? 'Зафиксирован возможный сигнал угрозы безопасности/насилия. Направлено только доверенному специалисту учреждения.'
        : `Критический сигнал безопасности в вопросе: «${saved.questionPrompt}».`
    );
  }

  res.json({ answer: saved, crisisTriggered: crisisTriggered || abuseThreat, abuseThreat });
});

app.delete('/api/answers/:questionId', (req, res) => {
  const profile = resolveProfile(req);
  deleteAnswer(profile.id, req.params.questionId);
  logAudit(profile.id, 'web', 'ANSWER_DELETED', `Удалён ответ ${req.params.questionId}`);
  res.json({ ok: true });
});

app.get('/api/fears', (req, res) => {
  res.json(listFears(resolveProfile(req).id));
});

app.put('/api/fears', (req, res) => {
  const { fears } = (req.body || {}) as { fears?: FearEntry[] };
  res.json(saveFears(resolveProfile(req).id, Array.isArray(fears) ? fears : []));
});

// Habits & Addictions Module
app.get('/api/habits/answers', (req, res) => {
  res.json(listHabitAnswers(resolveProfile(req).id));
});

app.post('/api/habits/answers', (req, res) => {
  const profile = resolveProfile(req);
  const body = (req.body || {}) as Partial<HabitAnswer>;
  if (!body.questionId || !body.category || !body.prompt) {
    res.status(400).json({ code: 'INVALID_HABIT_ANSWER', message: 'Некорректные данные ответа.' });
    return;
  }
  const saved = upsertHabitAnswer(profile.id, {
    questionId: body.questionId,
    category: body.category,
    prompt: body.prompt,
    choiceId: body.choiceId,
    choiceLabel: body.choiceLabel,
    weight: body.weight,
    textValue: body.textValue,
    updatedAt: new Date().toISOString(),
  });
  const medicalWarning = detectHabitMedicalEmergency(saved);
  const crisisTriggered = Boolean(saved.textValue && detectTextCrisis(saved.textValue));
  if (crisisTriggered && profile.mode === 'care') {
    addClinicalAlert(profile.id, 'CARE MODE · Привычки', 'Сигнал безопасности в свободном ответе о привычках.');
  }
  res.json({ answer: saved, medicalWarning, crisisTriggered });
});

app.get('/api/habits/cravings', (req, res) => {
  res.json(listHabitCravings(resolveProfile(req).id));
});

app.post('/api/habits/cravings', (req, res) => {
  const profile = resolveProfile(req);
  const body = (req.body || {}) as Partial<HabitCravingLog>;
  const now = new Date().toISOString();
  const saved = saveHabitCraving({
    id: body.id || `crv_${crypto.randomUUID()}`,
    profileId: profile.id,
    category: (body.category || 'nicotine') as Exclude<HabitCategory, 'reasons'>,
    date: body.date || now.slice(0, 10),
    substanceOrBehavior: body.substanceOrBehavior || 'Никотин',
    trigger: body.trigger || '',
    intensity: body.intensity || 3,
    outcome: body.outcome || 'resisted',
    alternativeUsed: body.alternativeUsed || '',
    reflection: body.reflection || '',
    createdAt: body.createdAt || now,
  });
  const crisisTriggered = detectTextCrisis(
    [saved.trigger, saved.alternativeUsed, saved.reflection, saved.substanceOrBehavior].join(' ')
  );
  if (crisisTriggered && profile.mode === 'care') {
    addClinicalAlert(profile.id, 'CARE MODE · Дневник тяги', 'Сигнал безопасности в записи о тяге.');
  }
  res.json(crisisTriggered ? { ...saved, crisisTriggered: true } : saved);
});

app.delete('/api/habits/cravings/:id', (req, res) => {
  deleteHabitCraving(resolveProfile(req).id, req.params.id);
  res.json({ ok: true });
});

app.get('/api/habits/plans', (req, res) => {
  res.json(listHabitPlans(resolveProfile(req).id));
});

app.post('/api/habits/plans/generate', async (req, res) => {
  const profile = resolveProfile(req);
  const { category } = (req.body || {}) as { category?: Exclude<HabitCategory, 'reasons'> };
  try {
    const plan = await generateHabitPlanWithAi({
      profile,
      category: category || 'nicotine',
    });
    res.json(plan);
  } catch (err) {
    sendError(res, err, 'Не удалось сформировать план работы с привычкой.');
  }
});

// Adaptive AI Probing
app.post('/api/interview/probe', async (req, res) => {
  const profile = resolveProfile(req);
  const { latestAnswer, alreadyAskedPrompts } = (req.body || {}) as {
    latestAnswer?: AnswerEntry;
    alreadyAskedPrompts?: string[];
  };
  if (!latestAnswer) {
    res.status(400).json({ code: 'MISSING_ANSWER', message: 'Не передан ответ для оценки.' });
    return;
  }
  try {
    const out = await evaluateAdaptiveProbe({
      profile,
      latestAnswer,
      alreadyAskedPrompts: Array.isArray(alreadyAskedPrompts) ? alreadyAskedPrompts : [],
    });
    res.json(out);
  } catch (err) {
    sendError(res, err, 'Ошибка адаптивного анализа ответа.');
  }
});

// Reports
app.get('/api/reports', (req, res) => {
  sendMaybePaginated(req, res, listReports(resolveProfile(req).id));
});

app.post('/api/report/analyze', aiRateLimit, async (req, res) => {
  const profile = resolveProfile(req);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) closed = true;
  });

  await runFullReportPipeline({
    profile,
    emit: (evt) => {
      if (!closed && !res.writableEnded) res.write(`data: ${JSON.stringify(evt)}\n\n`);
    },
  });

  if (!closed && !res.writableEnded) res.end();
});

// Personal AI Assistant
app.get('/api/assistant/conversations', (req, res) => {
  res.json(listConversations(resolveProfile(req).id));
});

app.post('/api/assistant/conversations', (req, res) => {
  const profile = resolveProfile(req);
  const { topic, title } = (req.body || {}) as { topic?: AssistantTopic; title?: string };
  const now = new Date().toISOString();
  res.status(201).json(
    createConversation({
      id: `conv_${crypto.randomUUID()}`,
      profileId: profile.id,
      topic: topic || 'free_dialog',
      title: title?.trim() || 'Новый диалог',
      createdAt: now,
      updatedAt: now,
    })
  );
});

app.delete('/api/assistant/conversations/:id', (req, res) => {
  deleteConversation(resolveProfile(req).id, req.params.id);
  res.json({ ok: true });
});

app.get('/api/assistant/conversations/:id/messages', (req, res) => {
  sendMaybePaginated(req, res, listMessages(resolveProfile(req).id, req.params.id));
});

app.post('/api/assistant/conversations/:id/messages', async (req, res) => {
  const profile = resolveProfile(req);
  const { text, topic, createActionPlan } = (req.body || {}) as {
    text?: string;
    topic?: AssistantTopic;
    createActionPlan?: boolean;
  };
  if (!text?.trim()) {
    res.status(400).json({ code: 'EMPTY_MESSAGE', message: 'Введите сообщение.' });
    return;
  }

  const convId = req.params.id;
  const idemRaw = String(req.header('Idempotency-Key') || req.header('x-idempotency-key') || '').trim();
  const idemRoute = `POST:/api/assistant/conversations/${convId}/messages`;
  const reqHash = crypto.createHash('sha256').update(JSON.stringify({ text: text.trim(), topic, createActionPlan })).digest('hex');
  if (idemRaw) {
    const cached = db
      .prepare('SELECT status_code, response_enc FROM idempotency_keys WHERE profile_id = ? AND route = ? AND key = ?')
      .get(profile.id, idemRoute, idemRaw) as { status_code: number; response_enc: string } | undefined;
    if (cached) {
      const plain = decryptSensitive(cached.response_enc);
      if (plain) {
        res.status(cached.status_code).json(JSON.parse(plain));
        return;
      }
    }
  }
  const history = listMessages(profile.id, convId);
  const userMsgDraft = {
    id: `msg_${crypto.randomUUID()}_u`,
    conversationId: convId,
    role: 'user' as const,
    content: text.trim(),
    createdAt: new Date().toISOString(),
  };

  try {
    const aiOut = await generateAssistantReply({
      profile,
      topic: topic || 'free_dialog',
      history,
      userText: text.trim(),
      createActionPlan: Boolean(createActionPlan),
    });

    if (aiOut.crisisTriggered && profile.mode === 'care') {
      addClinicalAlert(profile.id, 'CARE MODE · Помощник', 'Критический сигнал безопасности в диалоге с помощником.');
    }

    const assistantMsgDraft = {
      id: `msg_${crypto.randomUUID()}_a`,
      conversationId: convId,
      role: (aiOut.crisisTriggered ? 'system_crisis' : 'assistant') as 'system_crisis' | 'assistant',
      content: aiOut.replyText,
      structuredPlan: aiOut.structuredPlan,
      suggestedGoalTitle: aiOut.suggestedGoalTitle,
      evidenceBasis: aiOut.evidenceBasis,
      crisisTriggered: aiOut.crisisTriggered,
      createdAt: new Date().toISOString(),
    };

    // Persist user + assistant messages and idempotency record atomically only after reply succeeds
    // so retrying after an AI failure/timeout never duplicates the user message.
    const payload = runInSqliteTx(() => {
      const userMsg = appendMessage(profile.id, userMsgDraft);
      const assistantMsg = appendMessage(profile.id, assistantMsgDraft);
      const out = { userMsg, assistantMsg };
      if (idemRaw) {
        const nowIso = new Date().toISOString();
        const expIso = new Date(Date.now() + 24 * 3600_000).toISOString();
        db.prepare(
          'INSERT OR IGNORE INTO idempotency_keys (key, profile_id, route, request_hash, status_code, response_enc, created_at, expires_at) VALUES (?, ?, ?, ?, 200, ?, ?, ?)'
        ).run(idemRaw, profile.id, idemRoute, reqHash, encryptSensitive(JSON.stringify(out)) || '', nowIso, expIso);
      }
      return out;
    });
    res.json(payload);
  } catch (err) {
    sendError(res, err, 'Ошибка при обращении к персональному помощнику.');
  }
});

// Goals
app.get('/api/goals', (req, res) => {
  sendMaybePaginated(req, res, listGoals(resolveProfile(req).id));
});

app.post('/api/goals', (req, res) => {
  const profile = resolveProfile(req);
  const body = (req.body || {}) as Partial<PersonalGoal>;
  if (!body.title?.trim()) {
    res.status(400).json({ code: 'INVALID_GOAL', message: 'Укажите название цели.' });
    return;
  }
  const now = new Date().toISOString();
  const idemRaw = String(req.header('Idempotency-Key') || req.header('x-idempotency-key') || '').trim();
  const goalRoute = 'POST:/api/goals';
  const reqHash = crypto.createHash('sha256').update(JSON.stringify({ title: body.title.trim(), description: body.description?.trim() || '' })).digest('hex');
  if (idemRaw) {
    const cached = db
      .prepare('SELECT status_code, response_enc FROM idempotency_keys WHERE profile_id = ? AND route = ? AND key = ?')
      .get(profile.id, goalRoute, idemRaw) as { status_code: number; response_enc: string } | undefined;
    if (cached) {
      const plain = decryptSensitive(cached.response_enc);
      if (plain) {
        res.status(cached.status_code).json(JSON.parse(plain));
        return;
      }
    }
  }
  const savedGoal = upsertGoal({
    id: body.id || `goal_${crypto.randomUUID()}`,
    profileId: profile.id,
    category: body.category || 'Личная цель',
    title: body.title.trim(),
    description: body.description?.trim() || '',
    status: body.status || 'active',
    subtasks: Array.isArray(body.subtasks) ? body.subtasks : [],
    createdAt: body.createdAt || now,
    updatedAt: now,
  });
  const crisisTriggered = detectTextCrisis([savedGoal.title, savedGoal.description].join(' '));
  if (crisisTriggered && profile.mode === 'care') {
    addClinicalAlert(profile.id, 'CARE MODE · Цели', 'Сигнал безопасности в описании цели.');
  }
  const out = crisisTriggered ? { ...savedGoal, crisisTriggered: true } : savedGoal;
  if (idemRaw) {
    const expIso = new Date(Date.now() + 24 * 3600_000).toISOString();
    db.prepare(
      'INSERT OR IGNORE INTO idempotency_keys (key, profile_id, route, request_hash, status_code, response_enc, created_at, expires_at) VALUES (?, ?, ?, ?, 200, ?, ?, ?)'
    ).run(idemRaw, profile.id, goalRoute, reqHash, encryptSensitive(JSON.stringify(out)) || '', now, expIso);
  }
  res.json(out);
});

app.post('/api/goals/:id/decompose', async (req, res) => {
  const profile = resolveProfile(req);
  const goal = listGoals(profile.id).find((g) => g.id === req.params.id);
  if (!goal) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Цель не найдена.' });
    return;
  }
  try {
    const subtasks = await decomposeGoalWithAi({ profile, goal });
    res.json(
      upsertGoal({ ...goal, subtasks: [...goal.subtasks, ...subtasks], updatedAt: new Date().toISOString() })
    );
  } catch (err) {
    sendError(res, err, 'Не удалось разбить цель на шаги.');
  }
});

app.delete('/api/goals/:id', (req, res) => {
  deleteGoal(resolveProfile(req).id, req.params.id);
  res.json({ ok: true });
});

// Calendar & ICS
app.get('/api/calendar', (req, res) => {
  sendMaybePaginated(req, res, listCalendarEvents(resolveProfile(req).id));
});

app.post('/api/calendar', (req, res) => {
  const profile = resolveProfile(req);
  const body = (req.body || {}) as Partial<CalendarEventItem>;
  if (!body.title?.trim() || !body.date) {
    res.status(400).json({ code: 'INVALID_EVENT', message: 'Укажите название и дату.' });
    return;
  }
  res.json(
    upsertCalendarEvent({
      id: body.id || `cal_${Date.now()}`,
      profileId: profile.id,
      title: body.title.trim(),
      notes: body.notes?.trim() || '',
      kind: body.kind || 'task',
      date: body.date,
      time: body.time || undefined,
      recurrence: body.recurrence || 'none',
      goalId: body.goalId || undefined,
      completed: Boolean(body.completed),
      completedAt: body.completed ? body.completedAt || new Date().toISOString() : undefined,
      missedSupportNote: body.missedSupportNote,
      createdAt: body.createdAt || new Date().toISOString(),
    })
  );
});

app.post('/api/calendar/:id/missed-support', async (req, res) => {
  const profile = resolveProfile(req);
  const task = listCalendarEvents(profile.id).find((e) => e.id === req.params.id);
  if (!task) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Задача не найдена.' });
    return;
  }
  const { reason } = (req.body || {}) as { reason?: string };
  try {
    res.json(await supportMissedTaskWithAi({ profile, task, userReason: reason || '' }));
  } catch (err) {
    sendError(res, err, 'Ошибка разбора пропущенной задачи.');
  }
});

app.delete('/api/calendar/:id', (req, res) => {
  deleteCalendarEvent(resolveProfile(req).id, req.params.id);
  res.json({ ok: true });
});

app.get('/api/calendar/export.ics', (req, res) => {
  try {
    const auth = validateAndTouchSession(getAuthToken(req));
    const profile = resolveProfile(req, res);
    validateBridgeDirection({ direction: 'export', actorProfile: profile, auth });
    const icsContent = buildCalendarIcs(listCalendarEvents(profile.id), profile.displayName);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="deep-profile-calendar.ics"');
    res.send(icsContent);
  } catch (err) {
    sendError(res, err, 'Ошибка экспорта календаря.');
  }
});

// State Tracker & Period Reviews
app.get('/api/checkins', (req, res) => {
  sendMaybePaginated(req, res, listCheckins(resolveProfile(req).id));
});

app.post('/api/checkins', (req, res) => {
  const profile = resolveProfile(req);
  const body = (req.body || {}) as Partial<StateCheckin>;
  const now = new Date().toISOString();
  const draft: StateCheckin = {
    id: body.id || `chk_${crypto.randomUUID()}`,
    profileId: profile.id,
    cadence: body.cadence || 'daily',
    date: body.date || now.slice(0, 10),
    moodLevel: body.moodLevel || 3,
    moodLabel: body.moodLabel || 'Ровный фон',
    mainEvent: body.mainEvent || '',
    anxietyPresent: Boolean(body.anxietyPresent),
    stressLevel: body.stressLevel || 3,
    sleepQuality: body.sleepQuality || 3,
    energyLevel: body.energyLevel || 3,
    habitCravingStrong: Boolean(body.habitCravingStrong),
    substanceChangeNote: body.substanceChangeNote || '',
    apathyPresent: Boolean(body.apathyPresent),
    lossOfControlEpisode: Boolean(body.lossOfControlEpisode),
    tasksCompletion: body.tasksCompletion || 'partial',
    whatHelped: body.whatHelped || '',
    problemToDiscuss: body.problemToDiscuss || '',
    extraNotes: body.extraNotes || '',
    safetyThoughtsToday: body.safetyThoughtsToday || 'no',
    crisisTriggered: false,
    createdAt: body.createdAt || now,
  };
  draft.crisisTriggered = detectCheckinCrisis(draft);
  runInSqliteTx(() => {
    saveCheckin(draft);
    if (draft.crisisTriggered && profile.mode === 'care') {
      addClinicalAlert(profile.id, `CARE MODE · Трекер (${draft.date})`, 'Сигнал безопасности в контрольной записи.');
    }
    upsertCalendarEvent({
      id: `cal_chk_${draft.id}`,
      profileId: profile.id,
      title: `Контрольная запись: ${draft.moodLabel}`,
      notes: draft.mainEvent ? `Событие: ${draft.mainEvent}` : 'Запись трекера состояния',
      kind: 'checkin_marker',
      date: draft.date,
      recurrence: 'none',
      completed: true,
      completedAt: now,
      createdAt: now,
    });
  });

  res.json(draft);
});

app.delete('/api/checkins/:id', (req, res) => {
  deleteCheckin(resolveProfile(req).id, req.params.id);
  res.json({ ok: true });
});

app.get('/api/reviews', (req, res) => {
  sendMaybePaginated(req, res, listPeriodReviews(resolveProfile(req).id));
});

app.post('/api/reviews/generate', async (req, res) => {
  const profile = resolveProfile(req);
  const { periodType } = (req.body || {}) as { periodType?: 'weekly' | 'monthly' };
  const checkins = listCheckins(profile.id);
  if (checkins.length === 0) {
    res.status(400).json({
      code: 'NO_CHECKINS',
      message: 'Нет записей состояния для составления обзора.',
      hint: 'Сохраните хотя бы одну запись в трекере.',
    });
    return;
  }
  try {
    const days = periodType === 'monthly' ? 30 : 7;
    const cutoff = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const slice = checkins.filter((c) => c.date >= cutoff);
    const review = await generatePeriodReviewWithAi({
      profile,
      periodType: periodType === 'monthly' ? 'monthly' : 'weekly',
      checkins: slice.length > 0 ? slice : checkins.slice(0, 7),
    });
    savePeriodReview(review);
    res.json(review);
  } catch (err) {
    sendError(res, err, 'Ошибка генерации обзора периода.');
  }
});

// Reminders, Web Push & Telegram Bot
app.get('/api/reminders', (req, res) => {
  res.json(getReminderSettings(resolveProfile(req).id));
});

app.put('/api/reminders', (req, res) => {
  const profile = resolveProfile(req);
  const current = getReminderSettings(profile.id);
  res.json(saveReminderSettings({ ...current, ...(req.body || {}), profileId: profile.id }));
});

app.get('/api/push/vapid-public-key', (_req, res) => {
  res.json({ publicKey: getPublicVapidKey() });
});

app.post('/api/push/subscribe', (req, res) => {
  const profile = resolveProfile(req);
  const { subscription } = (req.body || {}) as { subscription?: { endpoint: string } & Record<string, unknown> };
  if (!subscription?.endpoint) {
    res.status(400).json({ code: 'INVALID_SUBSCRIPTION', message: 'Некорректная подписка.' });
    return;
  }
  savePushSubscription(profile.id, subscription);
  res.json({ ok: true });
});

app.delete('/api/push/subscribe', (req, res) => {
  const { endpoint } = (req.body || {}) as { endpoint?: string };
  deletePushSubscription(resolveProfile(req).id, endpoint);
  res.json({ ok: true });
});

app.post('/api/push/test', async (req, res) => {
  const payload = buildNeutralPushPayload(
    'test-push',
    new Date().toISOString().slice(0, 10),
    'Нейтральное уведомление: канал связи активен.'
  );
  const result = await sendPushToProfile(resolveProfile(req).id, payload);
  res.json(result);
});

app.get('/api/push/devices', (req, res) => {
  const profile = resolveProfile(req);
  const rows = db
    .prepare('SELECT id, platform, token_enc, device_label, created_at, updated_at FROM device_push_tokens WHERE profile_id = ? ORDER BY updated_at DESC')
    .all(profile.id) as Array<{ id: string; platform: string; token_enc: string; device_label: string; created_at: string; updated_at: string }>;
  res.json({
    fcmConfigured: Boolean(resolveFcmConfigFromEnv()),
    apnsSupported: false,
    devices: rows.map((r) => ({
      id: r.id,
      platform: r.platform,
      deviceLabel: r.device_label,
      maskedToken: maskDeviceToken(decryptSensitive(r.token_enc) || ''),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

app.post('/api/push/devices', authRateLimit, (req, res) => {
  const profile = resolveProfile(req);
  if (!resolveConsentGranted(profile.id, 'proactive_checkin')) {
    res.status(403).json({
      code: 'CONSENT_REQUIRED',
      message: 'Для регистрации уведомлений требуется согласие proactive_checkin.',
    });
    return;
  }
  const { platform, token, deviceLabel } = (req.body || {}) as {
    platform?: string;
    token?: string;
    deviceLabel?: string;
  };
  if (platform !== 'android_fcm' && platform !== 'ios_apns') {
    res.status(400).json({ code: 'INVALID_PLATFORM', message: 'Поддерживаются платформы android_fcm и ios_apns.' });
    return;
  }
  if (typeof token !== 'string' || token.trim().length < 20 || token.trim().length > 4096) {
    res.status(400).json({ code: 'INVALID_DEVICE_TOKEN', message: 'Некорректный токен устройства.' });
    return;
  }
  const saved = saveDevicePushToken(profile.id, platform, token, deviceLabel);
  logAudit(profile.id, 'web', 'DEVICE_PUSH_REGISTERED', `platform=${platform}`);
  res.status(201).json({
    ...saved,
    fcmConfigured: Boolean(resolveFcmConfigFromEnv()),
    apnsSupported: false,
  });
});

app.delete('/api/push/devices/:id', (req, res) => {
  const profile = resolveProfile(req);
  const del = db.prepare('DELETE FROM device_push_tokens WHERE id = ? AND profile_id = ?').run(req.params.id, profile.id);
  if (!del.changes) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Устройство не найдено.' });
    return;
  }
  logAudit(profile.id, 'web', 'DEVICE_PUSH_REVOKED', `id=${req.params.id}`);
  res.json({ ok: true });
});

app.post('/api/settings/telegram', authRateLimit, async (req, res) => {
  const st = validateAndTouchSession(getAuthToken(req));
  if (hasAuthAccount() && st.accountRole !== 'owner' && st.accountRole !== 'care_admin') {
    res.status(403).json({ code: 'OWNER_OR_ADMIN_REQUIRED', message: 'Изменение токена Telegram доступно только владельцу или администратору.' });
    return;
  }
  const { token } = (req.body || {}) as { token?: string };
  const result = await verifyAndSaveTelegramToken(token || '');
  if (!result.ok) {
    res.status(400).json({ code: 'TG_INVALID_TOKEN', message: result.error || 'Неверный токен бота.' });
    return;
  }
  res.json({ ok: true, username: result.username || null, health: getHealthStatus() });
});

app.get('/api/telegram/status', (req, res) => {
  res.json(getTelegramLinkStatus(resolveProfile(req).id));
});

app.post('/api/telegram/link-code', (req, res) => {
  res.json(createTelegramLinkCode(resolveProfile(req).id));
});

app.delete('/api/telegram/link', (req, res) => {
  unlinkTelegramProfile(resolveProfile(req).id);
  res.json({ ok: true });
});

// Care Mode Help Requests & Alerts (strictly separated from Personal Mode and gated by CareDelegation)
app.get('/api/care/help-requests', (req, res) => {
  try {
    const auth = validateAndTouchSession(getAuthToken(req));
    const profile = resolveProfile(req, res);
    assertCareAccess(auth, profile, 'help_requests');
    res.json(listCareHelpRequests(profile.id));
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки обращений CARE.');
  }
});

app.post('/api/care/help-requests', (req, res) => {
  try {
    const auth = validateAndTouchSession(getAuthToken(req));
    const profile = resolveProfile(req, res);
    assertCareAccess(auth, profile, 'help_requests');
    const { summary, excludePeopleNote, urgentSafety } = (req.body || {}) as {
      summary?: string;
      excludePeopleNote?: string;
      urgentSafety?: boolean;
    };
    if (!summary?.trim()) {
      res.status(400).json({ code: 'EMPTY_REQUEST', message: 'Опишите кратко, какая помощь нужна.' });
      return;
    }
    const saved = addCareHelpRequest({
      id: `care_req_${crypto.randomUUID()}`,
      profileId: profile.id,
      summary: summary.trim(),
      excludePeopleNote: excludePeopleNote?.trim() || '',
      urgentSafety: Boolean(urgentSafety),
      status: 'open',
      createdAt: new Date().toISOString(),
    });
    addClinicalAlert(
      profile.id,
      'CARE MODE · Обращение подопечного',
      `Поступил запрос на поддержку специалиста${urgentSafety ? ' (срочный приоритет безопасности)' : ''}. Контакты, указанные как нежелательные, исключены.`
    );
    res.status(201).json(saved);
  } catch (err) {
    sendError(res, err, 'Ошибка отправки обращения CARE.');
  }
});

app.get('/api/care/alerts', (req, res) => {
  try {
    const auth = validateAndTouchSession(getAuthToken(req));
    const profile = resolveProfile(req, res);
    assertCareAccess(auth, profile, 'alerts');
    res.json(listClinicalAlerts(profile.id));
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки оповещений CARE.');
  }
});

// Audit, Export & Full Wipe
app.get('/api/audit-logs', (req, res) => {
  res.json(listAuditLogs(resolveProfile(req).id));
});

app.get('/api/data/export', (req, res) => {
  try {
    const auth = validateAndTouchSession(getAuthToken(req));
    const profile = resolveProfile(req, res);
    validateBridgeDirection({ direction: 'export', actorProfile: profile, auth });
    const full = exportProfileData(profile.id);
    if (auth.hasAccount && auth.accountRole === 'specialist' && auth.accountId) {
      const hasSoloSummary = Boolean(findActiveCareDelegation(auth.accountId, profile.id, 'solo_summary'));
      const scopedExport: Record<string, unknown> = {
        exportedAt: full.exportedAt,
        profile: full.profile,
        careHelpRequests: listCareHelpRequests(profile.id),
        clinicalAlerts: listClinicalAlerts(profile.id),
        reports: hasSoloSummary ? full.reports : [],
      };
      res.setHeader('Content-Disposition', `attachment; filename="deep-profile-${profile.id}.json"`);
      res.json(scopedExport);
      return;
    }
    res.setHeader('Content-Disposition', `attachment; filename="deep-profile-${profile.id}.json"`);
    res.json(full);
  } catch (err) {
    sendError(res, err, 'Ошибка экспорта данных профиля.');
  }
});

app.delete('/api/data/wipe', (req, res) => {
  try {
    const token = getAuthToken(req);
    const pid = resolveProfile(req).id;
    const { currentPassword, deleteAccount } = (req.body || {}) as {
      currentPassword?: string;
      deleteAccount?: boolean;
    };
    let auth: ReturnType<typeof validateAndTouchSession> | null = null;
    if (hasAuthAccount()) {
      auth = verifyAccountPasswordByToken(token, String(currentPassword || ''));
      // Security: delegated specialist access NEVER grants permission to wipe a ward profile
      if (!(auth.allowedProfileIds || []).includes(pid)) {
        throw new AuthError(
          403,
          'PROFILE_OWNER_REQUIRED',
          'Удалить данные профиля может только его владелец.'
        );
      }
    }

    const voiceDirPath = getProfileVoiceDirPath(pid) || undefined;
    const result = runInSqliteTx(() => {
      const wiped = wipeProfileDataInTx(db, pid, {
        voiceDirPath,
        reason: deleteAccount ? 'account_delete' : 'profile_wipe',
      });
      if (deleteAccount && auth?.accountId) {
        deleteAccountInTx(auth.accountId);
      }
      return wiped;
    });

    // Amendment #3 & #5: execute side effects strictly AFTER SQLite COMMIT succeeds
    persistDeletionTombstones(result.tombstones);
    const fileCleanup = flushPendingFileDeletions(db);

    res.setHeader('Clear-Site-Data', '"cache", "storage"');
    res.json({
      ok: true,
      deletedRows: result.deletedRows,
      accountDeleted: Boolean(deleteAccount && auth?.accountId),
      fileCleanup,
      backupNotice:
        'Рабочая база данных и файлы очищены. Ранее созданные резервные копии хранятся до истечения срока ротации; при восстановлении применяется журнал удалений.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка полного удаления данных профиля.');
  }
});

// Structured Route Error Handler (AuthError / HttpRouteError / AiServiceError)
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err && typeof err === 'object') {
    const bpType = (err as { type?: string }).type;
    if (bpType === 'entity.too.large') {
      res.status(413).json({ code: 'PAYLOAD_TOO_LARGE', message: 'Размер запроса превышает допустимый лимит.' });
      return;
    }
    if (bpType === 'entity.parse.failed') {
      res.status(400).json({ code: 'INVALID_JSON', message: 'Некорректный формат JSON в теле запроса.' });
      return;
    }
  }
  if (err instanceof AuthError || err instanceof AiServiceError || (err instanceof Error && 'statusCode' in err)) {
    sendError(res, err);
    return;
  }
  next(err);
});

// Explicit JSON 404 for unknown API routes (never fall through to SPA index.html)
app.all(['/api/*', '/v1/*', '/v2/*'], (req, res) => {
  res.status(404).json({
    code: 'ROUTE_NOT_FOUND',
    message: `Маршрут ${req.method} ${req.path} не найден.`,
  });
});

// Production Static Hosting
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');
if (fs.existsSync(distDir)) {
  // PERF-01: long-term immutable caching for Vite-hashed assets; index.html always revalidates
  app.use(
    '/assets',
    express.static(path.join(distDir, 'assets'), {
      maxAge: '1y',
      immutable: true,
    })
  );
  app.use(
    express.static(distDir, {
      setHeaders: (res, filePath) => {
        if (
          filePath.endsWith('index.html') ||
          filePath.endsWith('sw.js') ||
          filePath.endsWith('offline.html') ||
          filePath.endsWith('manifest.webmanifest')
        ) {
          res.setHeader('Cache-Control', 'no-cache');
        }
        if (filePath.endsWith('.webmanifest')) {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        }
      },
    })
  );
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '127.0.0.1';

const recoveredAgentTasks = recoverInterruptedAgentTasks();
if (recoveredAgentTasks > 0) {
  console.log(`[startup] Recovered ${recoveredAgentTasks} interrupted agent task(s) -> failed_needs_review`);
}
startReminderScheduler();
startTelegramBotPolling();
startBackgroundWorkers();

const httpServer = app.listen(port, host, () => {
  if (!hasAuthAccount() && !process.env.DEEP_PROFILE_SETUP_TOKEN && !isExplicitDevMode()) {
    console.warn('[security] Empty DB without DEEP_PROFILE_SETUP_TOKEN: owner registration is BLOCKED until DEEP_PROFILE_SETUP_TOKEN (or DEEP_PROFILE_DEV_MODE=1) is set.');
  }
  console.log(`DEEP PROFILE Ecosystem listening at http://${host}:${port}`);
});

const shutdown = () => {
  stopReminderScheduler();
  stopTelegramBotPolling();
  stopBackgroundWorkers();
  const forceTimer = setTimeout(() => {
    try { db.close(); } catch {}
    process.exit(0);
  }, 5000);
  forceTimer.unref();
  httpServer.close(() => {
    clearTimeout(forceTimer);
    try { db.close(); } catch {}
    process.exit(0);
  });
};
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled promise rejection:', reason instanceof Error ? reason.message : 'unknown_error');
});
