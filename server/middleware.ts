import type express from 'express';
import type { AuthStatus, UserProfile } from '../shared/types';
import { AiServiceError } from './aiClient';
import { AuthError, hasAuthAccount, validateAndTouchSession } from './auth';
import {
  assertCareAccess,
  extractStrictHeaderToken,
  findActiveCareDelegation,
  hasQueryAuthToken,
  isProductionEnvironment,
  resolveConsentGranted,
  sanitizeSensitiveText,
  SecurityHttpError,
} from './security/core';
import { getProfile } from './db';

export { AuthError, hasAuthAccount, validateAndTouchSession };

export class HttpRouteError extends Error {
  statusCode: number;
  code: string;
  hint?: string;
  constructor(statusCode: number, code: string, message: string, hint?: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.hint = hint;
  }
}

export function isMinorsCareFlagEnabled(): boolean {
  return process.env.CARE_MINORS_ENABLED === 'true';
}

export function getAuthToken(req: express.Request): string | undefined {
  // Never read tokens from req.query.authToken (P1: URL/history/log leakage prevention)
  return extractStrictHeaderToken(req);
}

export function createRateLimiter(maxHits: number, windowMs: number, keyPrefix: string) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: express.Request, res: express.Response, next: express.NextFunction): void => {
    if (process.env.DEEP_PROFILE_DISABLE_RATE_LIMIT === '1') {
      next();
      return;
    }
    const now = Date.now();
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) {
        if (v.resetAt <= now) buckets.delete(k);
      }
      if (buckets.size > 10_000) buckets.clear();
    }
    const ip = req.ip || req.socket.remoteAddress || 'local';
    const key = `${keyPrefix}:${ip}`;
    const bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > maxHits) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Слишком много запросов. Повторите попытку чуть позже.',
      });
      return;
    }
    next();
  };
}

export function requireAuthIfEnabled(req: express.Request, res: express.Response, next: express.NextFunction): void {
  if (hasQueryAuthToken(req)) {
    res.status(401).json({
      code: 'TOKEN_IN_QUERY_FORBIDDEN',
      message: 'Передача токена авторизации в query-параметре URL запрещена.',
    });
    return;
  }

  if (req.path === '/api/health' || req.path.startsWith('/api/auth/') || req.path.startsWith('/v1/auth/otp/') || (!req.path.startsWith('/api/') && !req.path.startsWith('/v1/') && !req.path.startsWith('/v2/'))) {
    next();
    return;
  }

  const token = getAuthToken(req);
  const status = validateAndTouchSession(token);
  res.locals.authStatus = status;

  if (!hasAuthAccount()) {
    if (isProductionEnvironment()) {
      res.status(403).json({
        code: 'DEMO_MODE_DISABLED_IN_PRODUCTION',
        message: 'Демо-режим без аутентификации запрещён в production-среде. Создайте учётную запись владельца.',
      });
      return;
    }
    next();
    return;
  }
  if (!status.authenticated) {
    res.status(401).json({
      code: 'AUTH_REQUIRED',
      message: 'Сессия заблокирована или истекла по неактивности.',
      hint: 'Введите логин и пароль для продолжения работы.',
    });
    return;
  }
  next();
}

export function isProfileAccessPermitted(auth: AuthStatus, profile: UserProfile): boolean {
  if (!auth.hasAccount) return !isProductionEnvironment();
  // Administrative role care_admin NEVER receives automatic access to CARE clinical/ward profiles
  if (auth.accountRole === 'care_admin') {
    return Boolean(auth.allowedProfileIds?.includes(profile.id));
  }
  if (auth.accountRole === 'specialist' && profile.mode === 'care' && auth.accountId) {
    if (auth.allowedProfileIds?.includes(profile.id)) return true;
    return Boolean(findActiveCareDelegation(auth.accountId, profile.id));
  }
  return Boolean(auth.allowedProfileIds?.includes(profile.id));
}

function shouldSkipAutoProfileMiddleware(req: express.Request): boolean {
  if (!req.path.startsWith('/api/') && !req.path.startsWith('/v1/') && !req.path.startsWith('/v2/')) return true;
  if (req.path === '/api/health' || req.path.startsWith('/api/auth/') || req.path.startsWith('/v1/auth/otp/')) return true;
  if (req.path === '/api/push/vapid-public-key') return true;
  if (req.path === '/api/settings/server-ai' || req.path === '/api/settings/telegram' || req.path === '/api/ai/test') return true;
  if (req.path === '/api/profiles' && (req.method === 'GET' || req.method === 'POST')) return true;
  if (req.path.startsWith('/api/profiles/') && req.method === 'PATCH') return true;
  if (req.path.startsWith('/api/care/delegations')) return true;
  return false;
}

export function authorizeAndResolveProfile(req: express.Request, res: express.Response, next: express.NextFunction): void {
  if (shouldSkipAutoProfileMiddleware(req)) {
    next();
    return;
  }
  const auth = (res.locals.authStatus as AuthStatus | undefined) || validateAndTouchSession(getAuthToken(req));
  res.locals.authStatus = auth;

  const requestedRaw = (req.header('x-profile-id') || (req.query.profileId as string | undefined) || '').trim();
  const targetId =
    requestedRaw ||
    (auth.hasAccount && auth.allowedProfileIds && auth.allowedProfileIds.length > 0
      ? auth.allowedProfileIds[0]
      : 'personal-default');

  const profile = getProfile(targetId);
  if (!profile) {
    res.status(404).json({
      code: 'PROFILE_NOT_FOUND',
      message: `Профиль '${targetId}' не найден.`,
    });
    return;
  }

  if (profile.mode === 'care' && profile.ageGroup !== 'adult' && !isMinorsCareFlagEnabled()) {
    res.status(403).json({
      code: 'MINORS_CARE_DISABLED',
      message: 'Режим сопровождения несовершеннолетних изолирован и отключён до отдельной экспертной и правовой проверки (CARE_MINORS_ENABLED=false).',
    });
    return;
  }

  if (auth.hasAccount && auth.accountRole === 'care_admin' && !req.path.startsWith('/api/care/delegations')) {
    if (profile.mode === 'care' || req.path.startsWith('/api/care/') || req.path.startsWith('/v2/care/') || req.path === '/api/data/export') {
      res.status(403).json({
        code: 'CARE_CLINICAL_FORBIDDEN',
        message: 'Административная роль не имеет доступа к клиническим записям и данным подопечных.',
      });
      return;
    }
  }

  if (!isProfileAccessPermitted(auth, profile)) {
    res.status(403).json({
      code: auth.accountRole === 'specialist' && profile.mode === 'care' ? 'CARE_DELEGATION_REQUIRED' : 'PROFILE_FORBIDDEN',
      message:
        auth.accountRole === 'specialist' && profile.mode === 'care'
          ? 'Нет активного назначения (CareDelegation) для доступа к этому профилю CARE.'
          : 'Заголовок x-profile-id не даёт доступа к чужому профилю или неразрешённой роли.',
    });
    return;
  }

  // Enforce delegation dataType & solo_to_care_bridge consent when delegated specialist queries SOLO-origin endpoints on a ward CARE profile
  if (
    auth.hasAccount &&
    auth.accountRole === 'specialist' &&
    profile.mode === 'care' &&
    !(auth.allowedProfileIds || []).includes(profile.id) &&
    !req.path.startsWith('/api/care/') &&
    !req.path.startsWith('/v2/care/') &&
    req.path !== '/api/bridge/transfer'
  ) {
    const requiredDataType =
      req.path === '/api/data/export' || req.path === '/api/calendar/export.ics' ? 'export' : 'solo_summary';
    assertCareAccess(auth, profile, requiredDataType);
    if (!resolveConsentGranted(profile.id, 'solo_to_care_bridge')) {
      res.status(403).json({
        code: 'CARE_CONSENT_REQUIRED',
        message: 'Требуется согласие подопечного solo_to_care_bridge для доступа специалиста к этим материалам.',
      });
      return;
    }
  }

  res.locals.resolvedProfile = profile;
  next();
}

export function resolveProfile(req: express.Request, res?: express.Response): UserProfile {
  if (res?.locals?.resolvedProfile) {
    return res.locals.resolvedProfile as UserProfile;
  }
  const auth = validateAndTouchSession(getAuthToken(req));
  const requestedRaw = (req.header('x-profile-id') || (req.query.profileId as string | undefined) || '').trim();
  const targetId =
    requestedRaw ||
    (auth.hasAccount && auth.allowedProfileIds && auth.allowedProfileIds.length > 0
      ? auth.allowedProfileIds[0]
      : 'personal-default');

  const profile = getProfile(targetId);
  if (!profile) {
    throw new HttpRouteError(404, 'PROFILE_NOT_FOUND', `Профиль '${targetId}' не найден.`);
  }
  if (profile.mode === 'care' && profile.ageGroup !== 'adult' && !isMinorsCareFlagEnabled()) {
    throw new HttpRouteError(403, 'MINORS_CARE_DISABLED', 'Режим для несовершеннолетних отключён флагом CARE_MINORS_ENABLED.');
  }
  if (!isProfileAccessPermitted(auth, profile)) {
    throw new HttpRouteError(403, 'PROFILE_FORBIDDEN', 'Доступ к чужому профилю запрещён.');
  }
  return profile;
}

export function getProfileFromLocalsOrThrow(req: express.Request, res: express.Response): UserProfile {
  return resolveProfile(req, res);
}

export function sendError(
  res: express.Response,
  err: unknown,
  fallbackMessage = 'Внутренняя ошибка сервера.'
): void {
  if (err instanceof AiServiceError) {
    res.status(err.statusCode).json({
      code: err.code,
      message: sanitizeSensitiveText(err.message),
      hint: err.hint ? sanitizeSensitiveText(err.hint) : undefined,
    });
    return;
  }
  if (err instanceof AuthError || err instanceof HttpRouteError || err instanceof SecurityHttpError) {
    res.status(err.statusCode).json({
      code: err.code,
      message: sanitizeSensitiveText(err.message),
      hint: 'hint' in err && err.hint ? sanitizeSensitiveText(String(err.hint)) : undefined,
    });
    return;
  }
  res.status(500).json({
    code: 'SERVER_ERROR',
    message: sanitizeSensitiveText(err instanceof Error ? err.message : fallbackMessage),
    hint: 'Проверьте логи сервера и повторите операцию.',
  });
}
