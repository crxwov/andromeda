import { Capacitor, registerPlugin } from '@capacitor/core';

export interface AndroidPlatformInfo {
  platform: 'android' | 'web' | 'ios';
  sdkInt?: number;
  manufacturer?: string;
  model?: string;
  privacyScreenEnabled: boolean;
  keystoreAvailable: boolean;
}

interface AndromedaSecureNativePlugin {
  saveSecret(opts: { key: string; value: string }): Promise<{ ok: boolean }>;
  loadSecret(opts: { key: string }): Promise<{ value: string | null }>;
  deleteSecret(opts: { key: string }): Promise<{ ok: boolean }>;
  clearAllSecrets(): Promise<{ ok: boolean }>;
  setPrivacyScreen(opts: { enabled: boolean }): Promise<{ ok: boolean; enabled: boolean }>;
  clearWebViewCache(): Promise<{ ok: boolean }>;
  getPlatformInfo(): Promise<{
    platform: 'android';
    sdkInt: number;
    manufacturer: string;
    model: string;
    privacyScreenEnabled: boolean;
    keystoreAvailable: boolean;
  }>;
}

const AUTH_SECRET_KEY = 'andromeda_auth_token_v1';
const PRIVACY_PREF_KEY = 'dp:android-privacy-screen:v1';

const AndromedaSecure = registerPlugin<AndromedaSecureNativePlugin>('AndromedaSecure');

function isAndroidNative(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function validateBackendUrl(raw: string): { ok: boolean; normalized: string; error?: string } {
  const cleaned = raw.trim().replace(/\/+$/, '');
  if (!cleaned) return { ok: true, normalized: '' };
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return { ok: false, normalized: '', error: 'Укажи корректный адрес сервера (например, https://example.com).' };
  }
  if (parsed.protocol === 'https:') {
    return { ok: true, normalized: cleaned };
  }
  if (parsed.protocol === 'http:') {
    const host = parsed.hostname.toLowerCase();
    const isLocalEmulator = host === 'localhost' || host === '127.0.0.1' || host === '10.0.2.2';
    if (isLocalEmulator) {
      return { ok: true, normalized: cleaned };
    }
    return {
      ok: false,
      normalized: '',
      error: 'HTTP запрещён для удалённого сервера. Используй HTTPS (или 10.0.2.2 / localhost для локальной отладки).',
    };
  }
  return { ok: false, normalized: '', error: 'Поддерживается только протокол HTTPS (или локальный HTTP для разработки).' };
}

export async function hydrateAuthToken(): Promise<string | null> {
  if (isAndroidNative()) {
    try {
      const res = await AndromedaSecure.loadSecret({ key: AUTH_SECRET_KEY });
      return res.value || null;
    } catch {
      return null;
    }
  }
  if (typeof window !== 'undefined') {
    try {
      return window.sessionStorage.getItem('dp_auth_token');
    } catch {
      return null;
    }
  }
  return null;
}

export async function persistAuthToken(token: string | null): Promise<void> {
  if (isAndroidNative()) {
    try {
      if (token) {
        await AndromedaSecure.saveSecret({ key: AUTH_SECRET_KEY, value: token });
      } else {
        await AndromedaSecure.deleteSecret({ key: AUTH_SECRET_KEY });
      }
    } catch {
      // Never fall back to plaintext localStorage on native Android
    }
    return;
  }
  if (typeof window !== 'undefined') {
    try {
      if (token) window.sessionStorage.setItem('dp_auth_token', token);
      else window.sessionStorage.removeItem('dp_auth_token');
    } catch {}
  }
}

export async function clearVaultAndNativeCache(): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem('dp_auth_token');
    } catch {}
  }
  if (!isAndroidNative()) return;
  try {
    await AndromedaSecure.clearAllSecrets();
  } catch {}
  try {
    await AndromedaSecure.clearWebViewCache();
  } catch {}
}

export async function setAndroidPrivacyScreen(enabled: boolean): Promise<{ ok: boolean; enabled: boolean }> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PRIVACY_PREF_KEY, enabled ? '1' : '0');
    } catch {}
  }
  if (!isAndroidNative()) {
    return { ok: false, enabled };
  }
  try {
    return await AndromedaSecure.setPrivacyScreen({ enabled });
  } catch {
    return { ok: false, enabled };
  }
}

export function getSavedPrivacyScreenPref(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(PRIVACY_PREF_KEY) !== '0';
  } catch {
    return true;
  }
}

export async function getAndroidPlatformInfo(): Promise<AndroidPlatformInfo> {
  if (!isAndroidNative()) {
    return {
      platform: 'web',
      privacyScreenEnabled: false,
      keystoreAvailable: false,
    };
  }
  try {
    return await AndromedaSecure.getPlatformInfo();
  } catch {
    return {
      platform: 'android',
      privacyScreenEnabled: true,
      keystoreAvailable: false,
    };
  }
}
