import { ApiClientError, apiRequest, getApiProfileId } from './api';

export function v2Request<T>(path: string, init: RequestInit = {}): Promise<T> {
  return apiRequest<T>(path.startsWith('/v2/') ? path : `/v2${path.startsWith('/') ? path : `/${path}`}`, init);
}

const OFFLINE_QUEUE_PREFIX = 'dp_v2_offline_drafts:';

export interface LocalOfflineDraft {
  clientOpId: string;
  profileId: string;
  entityType: string;
  entityId?: string;
  baseVersion: number;
  payload: Record<string, unknown>;
  savedAt: string;
  syncState?: 'pending' | 'conflict' | 'error';
  lastError?: string;
}

function queueKey(profileId?: string): string {
  const pid = (profileId || getApiProfileId() || 'personal-default').trim();
  return `${OFFLINE_QUEUE_PREFIX}${pid}`;
}

export function listLocalOfflineDrafts(profileId?: string): LocalOfflineDraft[] {
  try {
    const pid = (profileId || getApiProfileId() || 'personal-default').trim();
    const raw = localStorage.getItem(queueKey(pid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LocalOfflineDraft[];
    if (!Array.isArray(parsed)) return [];
    // Strict owner isolation: never expose drafts belonging to another profile
    return parsed.filter((d) => !d.profileId || d.profileId === pid);
  } catch {
    return [];
  }
}

function persistQueue(items: LocalOfflineDraft[], profileId?: string): void {
  try {
    localStorage.setItem(queueKey(profileId), JSON.stringify(items.slice(0, 50)));
  } catch {
    // Ignore storage quota errors
  }
}

export function saveLocalOfflineDraft(
  draft: Omit<LocalOfflineDraft, 'clientOpId' | 'savedAt' | 'profileId' | 'syncState' | 'lastError'>,
  profileId?: string
): LocalOfflineDraft {
  const pid = (profileId || getApiProfileId() || 'personal-default').trim();
  const entry: LocalOfflineDraft = {
    ...draft,
    profileId: pid,
    clientOpId: `op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    savedAt: new Date().toISOString(),
    syncState: 'pending',
  };
  const existing = listLocalOfflineDrafts(pid);
  persistQueue([entry, ...existing], pid);
  return entry;
}

export function removeLocalOfflineDraft(clientOpId: string, profileId?: string): void {
  const pid = (profileId || getApiProfileId() || 'personal-default').trim();
  persistQueue(listLocalOfflineDrafts(pid).filter((d) => d.clientOpId !== clientOpId), pid);
}

let syncInFlight = false;

/**
 * Safely flushes only the active profile's offline drafts to /v2/offline/enqueue.
 * Conflicts (409) and transient errors are KEPT locally with status flags so data is never silently lost.
 */
export async function syncLocalOfflineDrafts(profileId?: string): Promise<{
  total: number;
  synced: number;
  conflicts: number;
  errors: number;
  skippedInFlight: boolean;
}> {
  if (syncInFlight) {
    return { total: 0, synced: 0, conflicts: 0, errors: 0, skippedInFlight: true };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { total: listLocalOfflineDrafts(profileId).length, synced: 0, conflicts: 0, errors: 0, skippedInFlight: false };
  }
  syncInFlight = true;
  const pid = (profileId || getApiProfileId() || 'personal-default').trim();
  let synced = 0;
  let conflicts = 0;
  let errors = 0;
  let authExpired = false;
  try {
    const drafts = listLocalOfflineDrafts(pid);
    const remaining: LocalOfflineDraft[] = [];
    for (let i = 0; i < drafts.length; i++) {
      const d = drafts[i];
      if (d.profileId && d.profileId !== pid) continue;
      if (authExpired) {
        remaining.push(d);
        continue;
      }
      if (d.syncState === 'conflict') {
        conflicts++;
        remaining.push(d);
        continue;
      }
      try {
        await v2Request('/offline/enqueue', {
          method: 'POST',
          body: JSON.stringify({
            clientOpId: d.clientOpId,
            entityType: d.entityType,
            entityId: d.entityId,
            baseVersion: d.baseVersion,
            payload: d.payload,
          }),
        });
        synced++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'sync_error';
        const status = err instanceof ApiClientError ? err.status : 0;
        if (status === 401) {
          // Stop hammering an expired session and keep all remaining drafts untouched.
          authExpired = true;
          errors++;
          remaining.push({ ...d, syncState: 'error', lastError: msg });
        } else if (status === 409) {
          conflicts++;
          remaining.push({ ...d, syncState: 'conflict', lastError: msg });
        } else {
          errors++;
          remaining.push({ ...d, syncState: 'error', lastError: msg });
        }
      }
    }
    persistQueue(remaining, pid);
    return { total: drafts.length, synced, conflicts, errors, skippedInFlight: false };
  } finally {
    syncInFlight = false;
  }
}
