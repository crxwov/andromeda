/**
 * Profile-scoped local draft storage for unsaved text/position recovery across reloads.
 * Strictly isolated per profile/account scope and wiped on logout / 401 session expiry.
 */
const DRAFT_PREFIX = 'dp:draft:v1:';

function sanitizeScope(scope?: string | null): string {
  const clean = (scope || 'personal-default').trim().replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 80);
  return clean || 'personal-default';
}

function buildKey(scope: string | null | undefined, slot: string): string {
  const safeSlot = slot.trim().replace(/[^a-zA-Z0-9_.:-]/g, '_').slice(0, 80);
  return `${DRAFT_PREFIX}${sanitizeScope(scope)}:${safeSlot}`;
}

export function loadProfileDraft(scope: string | null | undefined, slot: string): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(buildKey(scope, slot)) || '';
  } catch {
    return '';
  }
}

export function saveProfileDraft(scope: string | null | undefined, slot: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    const k = buildKey(scope, slot);
    if (!value) {
      window.localStorage.removeItem(k);
    } else {
      window.localStorage.setItem(k, value.slice(0, 8000));
    }
  } catch {
    // Ignore storage quota errors safely
  }
}

export function clearProfileDraft(scope: string | null | undefined, slot: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(buildKey(scope, slot));
  } catch {}
}

/**
 * Clears ALL drafts (used on logout or 401 session expiry so shared devices never leak drafts).
 */
export function clearAllProfileDrafts(scope?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const prefix = scope ? `${DRAFT_PREFIX}${sanitizeScope(scope)}:` : DRAFT_PREFIX;
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(prefix)) keys.push(k);
    }
    for (const k of keys) window.localStorage.removeItem(k);
  } catch {}
}
