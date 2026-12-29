import { normalizeRingColor } from './lifeRingsMono';

export type LifeRingBucketKey = 'good' | 'hard' | 'problems' | 'improve';

export interface LifeRingNote {
  id: string;
  text: string;
  createdAt: string;
}

export interface LifeRingItem {
  id: string;
  name: string;
  color: string;
  serverNodeId?: string;
  buckets: Record<LifeRingBucketKey, LifeRingNote[]>;
  /** Normalized note keys deleted locally so stale server pulls never resurrect them. */
  deletedNoteKeys?: Partial<Record<LifeRingBucketKey, string[]>>;
}

export interface ServerUniverseNodeLike {
  id: string;
  title?: string;
  nodeKind?: string;
  notes?: string;
  tags?: string[];
  visualColor?: string;
  archived?: boolean;
}

export const LIFE_RING_BUCKET_META: ReadonlyArray<{
  key: LifeRingBucketKey;
  label: string;
  placeholder: string;
}> = [
  { key: 'good', label: 'Хорошие моменты', placeholder: 'Что порадовало или сработало...' },
  { key: 'hard', label: 'Трудности', placeholder: 'Где сейчас тяжело...' },
  { key: 'problems', label: 'Проблемы', placeholder: 'Что реально мешает...' },
  { key: 'improve', label: 'Что доработать', placeholder: 'Один небольшой шаг...' },
];

const BUCKET_KEYS: readonly LifeRingBucketKey[] = ['good', 'hard', 'problems', 'improve'];
const MAX_TOMBSTONES_PER_BUCKET = 120;

export function normalizeNoteKey(text: string | undefined | null): string {
  if (typeof text !== 'string') return '';
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function createEmptyBuckets(): Record<LifeRingBucketKey, LifeRingNote[]> {
  return { good: [], hard: [], problems: [], improve: [] };
}

export function recordDeletedNoteKey(
  prev: Partial<Record<LifeRingBucketKey, string[]>> | undefined,
  bucket: LifeRingBucketKey,
  text: string
): Partial<Record<LifeRingBucketKey, string[]>> {
  const key = normalizeNoteKey(text);
  const existing = Array.isArray(prev?.[bucket]) ? prev![bucket]! : [];
  if (!key || existing.includes(key)) return prev ? { ...prev } : {};
  const nextList = [...existing, key].slice(-MAX_TOMBSTONES_PER_BUCKET);
  return { ...(prev || {}), [bucket]: nextList };
}

export function clearDeletedNoteKey(
  prev: Partial<Record<LifeRingBucketKey, string[]>> | undefined,
  bucket: LifeRingBucketKey,
  text: string
): Partial<Record<LifeRingBucketKey, string[]>> {
  const key = normalizeNoteKey(text);
  if (!prev?.[bucket] || !key) return prev ? { ...prev } : {};
  return { ...prev, [bucket]: prev[bucket]!.filter((k) => k !== key) };
}

export function formatBucketsAsNotes(buckets: Record<LifeRingBucketKey, LifeRingNote[]> | undefined | null): string {
  if (!buckets || typeof buckets !== 'object') return '';
  return LIFE_RING_BUCKET_META.map((b) => {
    const items = Array.isArray(buckets[b.key]) ? buckets[b.key] : [];
    const clean = items.filter((n) => n && typeof n.text === 'string' && n.text.trim());
    if (clean.length === 0) return '';
    return `${b.label}:\n${clean.map((n) => `- ${n.text.trim()}`).join('\n')}`;
  })
    .filter(Boolean)
    .join('\n\n');
}

export function parseBucketsFromNotes(notesRaw: string | undefined | null, nodeId: string): Record<LifeRingBucketKey, LifeRingNote[]> {
  const buckets = createEmptyBuckets();
  if (!notesRaw || typeof notesRaw !== 'string') return buckets;
  const labelToKey = new Map<string, LifeRingBucketKey>();
  for (const m of LIFE_RING_BUCKET_META) {
    labelToKey.set(m.label.toLowerCase(), m.key);
  }
  let currentKey: LifeRingBucketKey | null = null;
  let seq = 0;
  for (const lineRaw of notesRaw.split(/\r?\n/)) {
    const line = lineRaw.trim();
    if (!line) continue;
    if (line.endsWith(':')) {
      const candidate = labelToKey.get(line.slice(0, -1).trim().toLowerCase());
      if (candidate) {
        currentKey = candidate;
        continue;
      }
    }
    if (currentKey && line.startsWith('- ')) {
      const text = line.slice(2).trim();
      if (text) {
        buckets[currentKey].push({
          id: `srv-${nodeId}-${currentKey}-${seq++}`,
          text,
          createdAt: 'сервер',
        });
      }
    }
  }
  return buckets;
}

/**
 * Lossless, tombstone-aware per-bucket union merge for concurrent edits across devices:
 * - Preserves every unique note from BOTH local and server (never drops 1-vs-1 edits).
 * - Deduplicates identical normalized text across devices.
 * - Never resurrects notes explicitly deleted locally (present in `deletedNoteKeys`).
 * - Safely tolerates empty, missing, or corrupted input structures.
 */
export function mergeBucketsPreservingBoth(
  localBuckets: Record<LifeRingBucketKey, LifeRingNote[]> | undefined | null,
  serverBuckets: Record<LifeRingBucketKey, LifeRingNote[]> | undefined | null,
  deletedNoteKeys?: Partial<Record<LifeRingBucketKey, string[]>>
): { merged: Record<LifeRingBucketKey, LifeRingNote[]>; conflictAddedCount: number; resurrectedBlocked: number } {
  const merged = createEmptyBuckets();
  let conflictAddedCount = 0;
  let resurrectedBlocked = 0;

  for (const key of BUCKET_KEYS) {
    const localList = Array.isArray(localBuckets?.[key]) ? localBuckets![key] : [];
    const serverList = Array.isArray(serverBuckets?.[key]) ? serverBuckets![key] : [];
    const tombstones = new Set<string>(
      Array.isArray(deletedNoteKeys?.[key])
        ? deletedNoteKeys![key]!.map((k) => normalizeNoteKey(k)).filter(Boolean)
        : []
    );
    const seen = new Set<string>();
    const out: LifeRingNote[] = [];

    for (const note of localList) {
      if (!note || typeof note.text !== 'string') continue;
      const norm = normalizeNoteKey(note.text);
      if (!norm || seen.has(norm) || tombstones.has(norm)) continue;
      seen.add(norm);
      out.push(note);
    }

    const hadLocalOnly = out.length > 0;
    let addedFromServer = 0;
    for (const note of serverList) {
      if (!note || typeof note.text !== 'string') continue;
      const norm = normalizeNoteKey(note.text);
      if (!norm || seen.has(norm)) continue;
      if (tombstones.has(norm)) {
        resurrectedBlocked++;
        continue;
      }
      seen.add(norm);
      out.push(note);
      addedFromServer++;
    }

    if (hadLocalOnly && addedFromServer > 0) {
      conflictAddedCount += addedFromServer;
    }
    merged[key] = out;
  }

  return { merged, conflictAddedCount, resurrectedBlocked };
}

export function mergeServerRingsWithLocalDetailed(
  localRings: LifeRingItem[] | undefined | null,
  serverNodes: ServerUniverseNodeLike[] | undefined | null,
  deletedServerNodeIds: string[] = []
): { items: LifeRingItem[]; mergedConflicts: number; resurrectedBlocked: number } {
  const safeLocal = Array.isArray(localRings)
    ? localRings.filter((r): r is LifeRingItem => Boolean(r && typeof r.id === 'string' && typeof r.name === 'string' && r.name.trim()))
    : [];
  const safeNodes = Array.isArray(serverNodes) ? serverNodes : [];
  const deletedSet = new Set(deletedServerNodeIds.filter((x) => typeof x === 'string' && x.trim()));

  const ringNodes = safeNodes.filter(
    (n) =>
      n &&
      typeof n.id === 'string' &&
      !deletedSet.has(n.id) &&
      !n.archived &&
      n.nodeKind === 'branch' &&
      Array.isArray(n.tags) &&
      n.tags.includes('life-ring') &&
      Boolean(typeof n.title === 'string' && n.title.trim())
  );
  if (ringNodes.length === 0) return { items: safeLocal, mergedConflicts: 0, resurrectedBlocked: 0 };

  const byServerId = new Map<string, LifeRingItem>();
  const byName = new Map<string, LifeRingItem>();
  for (const r of safeLocal) {
    if (r.serverNodeId) byServerId.set(r.serverNodeId, r);
    byName.set(r.name.trim().toLowerCase(), r);
  }

  const merged: LifeRingItem[] = [...safeLocal];
  let addedIdx = safeLocal.length;
  let mergedConflicts = 0;
  let resurrectedBlocked = 0;

  for (const node of ringNodes) {
    const title = String(node.title).trim();
    const normName = title.toLowerCase();
    const serverBuckets = parseBucketsFromNotes(node.notes, node.id);
    const existing = byServerId.get(node.id) || byName.get(normName);

    if (existing) {
      const idx = merged.findIndex((r) => r.id === existing.id);
      if (idx >= 0) {
        const res = mergeBucketsPreservingBoth(existing.buckets, serverBuckets, existing.deletedNoteKeys);
        mergedConflicts += res.conflictAddedCount;
        resurrectedBlocked += res.resurrectedBlocked;
        merged[idx] = {
          ...existing,
          serverNodeId: existing.serverNodeId || node.id,
          color: normalizeRingColor(existing.color || node.visualColor, idx),
          buckets: res.merged,
        };
      }
    } else {
      merged.push({
        id: `ring-srv-${node.id}`,
        name: title,
        color: normalizeRingColor(node.visualColor, addedIdx++),
        serverNodeId: node.id,
        buckets: serverBuckets,
      });
    }
  }
  return { items: merged, mergedConflicts, resurrectedBlocked };
}

export function mergeServerRingsWithLocal(
  localRings: LifeRingItem[],
  serverNodes: ServerUniverseNodeLike[],
  deletedServerNodeIds: string[] = []
): LifeRingItem[] {
  return mergeServerRingsWithLocalDetailed(localRings, serverNodes, deletedServerNodeIds).items;
}
