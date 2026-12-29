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

export function createEmptyBuckets(): Record<LifeRingBucketKey, LifeRingNote[]> {
  return { good: [], hard: [], problems: [], improve: [] };
}

export function formatBucketsAsNotes(buckets: Record<LifeRingBucketKey, LifeRingNote[]>): string {
  return LIFE_RING_BUCKET_META.map((b) => {
    const items = buckets[b.key] || [];
    if (items.length === 0) return '';
    return `${b.label}:\n${items.map((n) => `- ${n.text}`).join('\n')}`;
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

function countBucketNotes(b: Record<LifeRingBucketKey, LifeRingNote[]>): number {
  return (b.good?.length || 0) + (b.hard?.length || 0) + (b.problems?.length || 0) + (b.improve?.length || 0);
}

/**
 * Safely merges server `life-ring` branch nodes with local rings:
 * - Never discards unsynced local rings (no `serverNodeId`).
 * - Hydrates spheres/notes created on another device (Web <-> Android).
 * - Preserves local edits if local bucket count exceeds server note count.
 */
export function mergeServerRingsWithLocal(
  localRings: LifeRingItem[],
  serverNodes: ServerUniverseNodeLike[]
): LifeRingItem[] {
  const ringNodes = serverNodes.filter(
    (n) => !n.archived && n.nodeKind === 'branch' && Array.isArray(n.tags) && n.tags.includes('life-ring') && Boolean(n.title?.trim())
  );
  if (ringNodes.length === 0) return localRings;

  const byServerId = new Map<string, LifeRingItem>();
  const byName = new Map<string, LifeRingItem>();
  for (const r of localRings) {
    if (r.serverNodeId) byServerId.set(r.serverNodeId, r);
    byName.set(r.name.trim().toLowerCase(), r);
  }

  const merged: LifeRingItem[] = [...localRings];
  let addedIdx = localRings.length;

  for (const node of ringNodes) {
    const title = String(node.title).trim();
    const normName = title.toLowerCase();
    const serverBuckets = parseBucketsFromNotes(node.notes, node.id);
    const existing = byServerId.get(node.id) || byName.get(normName);

    if (existing) {
      const idx = merged.findIndex((r) => r.id === existing.id);
      if (idx >= 0) {
        const localCount = countBucketNotes(existing.buckets);
        const serverCount = countBucketNotes(serverBuckets);
        merged[idx] = {
          ...existing,
          serverNodeId: existing.serverNodeId || node.id,
          color: normalizeRingColor(existing.color || node.visualColor, idx),
          buckets: serverCount > localCount ? serverBuckets : existing.buckets,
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
  return merged;
}
