import {
  clearVaultAndNativeCache,
  hydrateAuthToken,
  persistAuthToken,
  validateBackendUrl,
} from './secureTokenVault';

export class ApiClientError extends Error {
  code: string;
  hint?: string;
  status: number;

  constructor(code: string, message: string, status: number, hint?: string) {
    super(message);
    this.code = code;
    this.status = status;
    this.hint = hint;
  }
}

function loadInitialBackendUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = window.localStorage.getItem('dp_backend_url') || '';
    if (!raw) return '';
    const checked = validateBackendUrl(raw);
    if (!checked.ok) {
      window.localStorage.removeItem('dp_backend_url');
      return '';
    }
    return checked.normalized;
  } catch {
    return '';
  }
}

let activeProfileId = 'personal-default';
let activeAuthToken: string | null =
  typeof window !== 'undefined' ? window.sessionStorage.getItem('dp_auth_token') : null;
let customBackendUrl: string = loadInitialBackendUrl();
let authRequiredListener: ((expired: boolean) => void) | null = null;

export function setApiBaseUrl(url: string): { ok: boolean; error?: string } {
  const checked = validateBackendUrl(url);
  if (!checked.ok) {
    return { ok: false, error: checked.error };
  }
  const cleaned = checked.normalized;
  customBackendUrl = cleaned;
  if (typeof window !== 'undefined') {
    try {
      if (cleaned) {
        window.localStorage.setItem('dp_backend_url', cleaned);
      } else {
        window.localStorage.removeItem('dp_backend_url');
      }
    } catch {}
  }
  return { ok: true };
}

export function getApiBaseUrl(): string {
  return customBackendUrl;
}

export function buildApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = customBackendUrl;
  return base ? `${base}${path.startsWith('/') ? path : `/${path}`}` : path;
}

export function setApiProfileId(profileId: string): void {
  activeProfileId = profileId || 'personal-default';
}

export function getApiProfileId(): string {
  return activeProfileId;
}

export function setApiAuthToken(token: string | null): void {
  activeAuthToken = token;
  void persistAuthToken(token);
}

export async function bootstrapNativeApiAuth(): Promise<string | null> {
  const hydrated = await hydrateAuthToken();
  if (hydrated) {
    activeAuthToken = hydrated;
  }
  return hydrated;
}

export async function clearSensitiveClientCacheOnLogout(): Promise<void> {
  activeAuthToken = null;
  await clearVaultAndNativeCache();
}

export function getApiAuthToken(): string | null {
  return activeAuthToken;
}

export function setOnAuthRequired(cb: ((expired: boolean) => void) | null): void {
  authRequiredListener = cb;
}

const DEFAULT_API_TIMEOUT_MS = 30_000;
const DOWNLOAD_API_TIMEOUT_MS = 60_000;

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('x-profile-id', activeProfileId);
  if (activeAuthToken && !headers.has('x-auth-token')) {
    headers.set('x-auth-token', activeAuthToken);
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const useOwnAbort = !options.signal && typeof AbortController !== 'undefined';
  const controller = useOwnAbort ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), DEFAULT_API_TIMEOUT_MS) : null;

  let res: Response;
  try {
    res = await fetch(buildApiUrl(url), {
      ...options,
      headers,
      signal: options.signal ?? controller?.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError' && useOwnAbort) {
      throw new ApiClientError(
        'TIMEOUT',
        'Сервер отвечает слишком долго.',
        0,
        'Проверь стабильность соединения и повтори попытку.'
      );
    }
    throw new ApiClientError(
      'NETWORK_ERROR',
      'Не удалось связаться с сервером.',
      0,
      'Проверь подключение к сети и попробуй ещё раз.'
    );
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }

  const text = await res.text();
  let parsed: Record<string, unknown> | null = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    if (res.status === 401 && String(parsed?.code || '') === 'AUTH_REQUIRED') {
      const hadToken = Boolean(activeAuthToken);
      setApiAuthToken(null);
      authRequiredListener?.(hadToken);
    }
    throw new ApiClientError(
      String(parsed?.code || `HTTP_${res.status}`),
      String(parsed?.message || `Ошибка сервера (HTTP ${res.status}).`),
      res.status,
      parsed?.hint ? String(parsed.hint) : undefined
    );
  }

  return (parsed as T) ?? ({} as T);
}

export async function apiDownloadBlob(url: string, filename: string): Promise<void> {
  const headers = new Headers();
  headers.set('x-profile-id', activeProfileId);
  if (activeAuthToken) {
    headers.set('x-auth-token', activeAuthToken);
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), DOWNLOAD_API_TIMEOUT_MS) : null;
  let res: Response;
  try {
    res = await fetch(buildApiUrl(url), { method: 'GET', headers, signal: controller?.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiClientError('TIMEOUT', 'Загрузка файла прервана по таймауту.', 0);
    }
    throw new ApiClientError('NETWORK_ERROR', 'Не удалось скачать файл: нет связи с сервером.', 0);
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }
  if (!res.ok) {
    throw new ApiClientError(`HTTP_${res.status}`, `Не удалось скачать файл (HTTP ${res.status}).`, res.status);
  }
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objUrl);
}
