import crypto from 'node:crypto';

export interface FcmConfig {
  projectId: string;
  clientEmail: string;
  privateKeyPem: string;
  tokenUrl: string;
  apiBaseUrl: string;
  timeoutMs: number;
}

export interface FcmSendResult {
  delivered: boolean;
  status: 'sent' | 'unconfigured' | 'unregistered' | 'failed';
  httpStatus?: number;
  errorCode?: string;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const VALID_PROJECT_ID = /^[a-z0-9-]+$/i;
const MAX_JWT_TTL_SEC = 3600;

function isSafeEndpoint(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.username || u.password) return false;
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && LOOPBACK_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function resolveFcmConfigFromEnv(env: NodeJS.ProcessEnv = process.env): FcmConfig | null {
  const projectId = env.FCM_PROJECT_ID?.trim() || '';
  const clientEmail = env.FCM_CLIENT_EMAIL?.trim() || '';
  const rawKey = env.FCM_PRIVATE_KEY?.trim() || '';
  if (!projectId || !clientEmail || !rawKey) return null;
  if (!VALID_PROJECT_ID.test(projectId)) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) return null;

  const privateKeyPem = rawKey.replace(/\\n/g, '\n');
  if (!privateKeyPem.includes('PRIVATE KEY')) return null;

  const tokenUrl = env.FCM_TOKEN_URL?.trim() || 'https://oauth2.googleapis.com/token';
  const apiBaseUrl = (env.FCM_API_BASE_URL?.trim() || 'https://fcm.googleapis.com').replace(/\/+$/, '');
  if (!isSafeEndpoint(tokenUrl) || !isSafeEndpoint(apiBaseUrl)) return null;

  const timeoutRaw = Number(env.FCM_TIMEOUT_MS || '10000');
  const timeoutMs = Number.isFinite(timeoutRaw) && timeoutRaw >= 500 && timeoutRaw <= 30_000 ? Math.floor(timeoutRaw) : 10_000;

  return { projectId, clientEmail, privateKeyPem, tokenUrl, apiBaseUrl, timeoutMs };
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function buildFcmServiceJwt(cfg: FcmConfig, nowSec = Math.floor(Date.now() / 1000)): string {
  if (!VALID_PROJECT_ID.test(cfg.projectId)) {
    throw new Error('FCM_INVALID_PROJECT_ID');
  }
  const keyObj = crypto.createPrivateKey(cfg.privateKeyPem);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64Url(
    JSON.stringify({
      iss: cfg.clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: cfg.tokenUrl,
      iat: nowSec,
      exp: nowSec + MAX_JWT_TTL_SEC,
    })
  );
  const signingInput = `${header}.${claims}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const sig = signer.sign(keyObj);
  return `${signingInput}.${base64Url(sig)}`;
}

let cachedAccessToken: { token: string; expiresAtMs: number; cacheKey: string } | null = null;
const inFlightTokenFetches = new Map<string, Promise<string>>();

export function clearFcmTokenCache(): void {
  cachedAccessToken = null;
  inFlightTokenFetches.clear();
}

async function fetchOAuthAccessToken(cfg: FcmConfig, fetchImpl: typeof fetch, forceRefresh = false): Promise<string> {
  const cacheKey = `${cfg.projectId}:${cfg.clientEmail}:${cfg.tokenUrl}`;
  if (
    !forceRefresh &&
    cachedAccessToken &&
    cachedAccessToken.cacheKey === cacheKey &&
    Date.now() < cachedAccessToken.expiresAtMs - 60_000
  ) {
    return cachedAccessToken.token;
  }
  const existing = inFlightTokenFetches.get(cacheKey);
  if (existing && !forceRefresh) {
    return existing;
  }
  const promise = (async () => {
    const assertion = buildFcmServiceJwt(cfg);
    const res = await fetchImpl(cfg.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(cfg.timeoutMs),
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    });
    if (!res.ok) {
      throw new Error(`FCM_OAUTH_HTTP_${res.status}`);
    }
    const data = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
    if (!data?.access_token) {
      throw new Error('FCM_OAUTH_INVALID_RESPONSE');
    }
    const expiresInSec =
      typeof data.expires_in === 'number' && data.expires_in > 0 ? Math.min(data.expires_in, 7200) : 3600;
    cachedAccessToken = {
      token: data.access_token,
      expiresAtMs: Date.now() + expiresInSec * 1000,
      cacheKey,
    };
    return data.access_token;
  })();
  inFlightTokenFetches.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    if (inFlightTokenFetches.get(cacheKey) === promise) {
      inFlightTokenFetches.delete(cacheKey);
    }
  }
}

export async function sendFcmV1Message(
  cfg: FcmConfig | null,
  params: { deviceToken: string; title: string; body: string; url?: string; tag?: string },
  fetchImpl: typeof fetch = fetch
): Promise<FcmSendResult> {
  if (!cfg) {
    return { delivered: false, status: 'unconfigured' };
  }
  if (!VALID_PROJECT_ID.test(cfg.projectId) || !isSafeEndpoint(cfg.tokenUrl) || !isSafeEndpoint(cfg.apiBaseUrl)) {
    return { delivered: false, status: 'failed', errorCode: 'FCM_INVALID_CONFIG' };
  }
  if (!params.deviceToken || params.deviceToken.length < 20) {
    return { delivered: false, status: 'unregistered', errorCode: 'FCM_INVALID_TOKEN' };
  }

  let didRefresh401 = false;
  let didTransientRetry = false;

  try {
    while (true) {
      const accessToken = await fetchOAuthAccessToken(cfg, fetchImpl, didRefresh401);
      const endpoint = `${cfg.apiBaseUrl}/v1/projects/${encodeURIComponent(cfg.projectId)}/messages:send`;
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(cfg.timeoutMs),
        body: JSON.stringify({
          message: {
            token: params.deviceToken,
            notification: {
              title: params.title,
              body: params.body,
            },
            data: {
              url: params.url || '/',
              tag: params.tag || 'andromeda-neutral',
            },
            android: {
              priority: 'normal',
              notification: {
                tag: params.tag || 'andromeda-neutral',
                visibility: 'private',
              },
            },
          },
        }),
      });

      if (res.ok) {
        return { delivered: true, status: 'sent', httpStatus: res.status };
      }
      if (res.status === 401 && !didRefresh401) {
        cachedAccessToken = null;
        didRefresh401 = true;
        continue;
      }
      if ((res.status === 429 || res.status === 503) && !didTransientRetry) {
        didTransientRetry = true;
        await new Promise((r) => setTimeout(r, 150));
        continue;
      }
      const errBody = (await res.json().catch(() => null)) as {
        error?: { status?: string; details?: Array<{ errorCode?: string }> };
      } | null;
      const fcmCode = errBody?.error?.details?.[0]?.errorCode || errBody?.error?.status || `HTTP_${res.status}`;
      // Delete device token ONLY on genuine unregistered/not-found errors (never on malformed payload INVALID_ARGUMENT)
      if (res.status === 404 || fcmCode === 'UNREGISTERED') {
        return { delivered: false, status: 'unregistered', httpStatus: res.status, errorCode: fcmCode };
      }
      if (res.status === 401) {
        cachedAccessToken = null;
      }
      return { delivered: false, status: 'failed', httpStatus: res.status, errorCode: String(fcmCode).slice(0, 64) };
    }
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'FCM_SEND_FAILED';
    const safeCode = /^[A-Z0-9_]+$/.test(raw) ? raw : 'FCM_SEND_FAILED';
    return { delivered: false, status: 'failed', errorCode: safeCode };
  }
}
