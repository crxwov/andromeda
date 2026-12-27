import type { UniverseEdge, UniverseNode } from '../../shared/types';

export type SemanticEdgeKind =
  | 'related_to'
  | 'emerged_after'
  | 'co_occurs_with'
  | 'influences'
  | 'contradicts'
  | 'supports'
  | 'belongs_to'
  | 'part_of'
  | 'evolves_from'
  | 'associated_with';

export type SemanticEdgeStatus =
  | 'USER_CONFIRMED'
  | 'OBSERVED'
  | 'HYPOTHETICAL'
  | 'REJECTED'
  | 'EXPIRED'
  | 'NEEDS_REVIEW';

export interface AstrocortexGraphIndex {
  nodeMap: Map<string, UniverseNode>;
  adjacency: Map<string, Set<string>>;
  edgesByNode: Map<string, UniverseEdge[]>;
  byDomain: Map<string, UniverseNode[]>;
  spatialCells: Map<string, UniverseNode[]>;
  cellSize: number;
}

export const SEMANTIC_KIND_LABELS: Record<SemanticEdgeKind, string> = {
  related_to: 'Связано с',
  emerged_after: 'Возникло после',
  co_occurs_with: 'Повторяется вместе с',
  influences: 'Влияет на (проверять)',
  contradicts: 'Противоречит',
  supports: 'Поддерживает',
  belongs_to: 'Относится к',
  part_of: 'Является частью',
  evolves_from: 'Развивается из',
  associated_with: 'Ассоциируется с',
};

export const SEMANTIC_STATUS_LABELS: Record<SemanticEdgeStatus, string> = {
  USER_CONFIRMED: 'USER_CONFIRMED',
  OBSERVED: 'OBSERVED',
  HYPOTHETICAL: 'HYPOTHETICAL',
  REJECTED: 'REJECTED',
  EXPIRED: 'EXPIRED',
  NEEDS_REVIEW: 'NEEDS_REVIEW',
};

/**
 * Pure TypeScript Astrocortex Second-Brain graph engine:
 * - O(V + E) adjacency indexing
 * - Spatial hash grid for fast viewport culling up to 10,000+ nodes
 * - Multi-hop BFS local neighborhood & cluster extraction without node duplication
 */
export function buildAstrocortexIndex(
  nodes: UniverseNode[],
  edges: UniverseEdge[],
  cellSize = 180
): AstrocortexGraphIndex {
  const nodeMap = new Map<string, UniverseNode>();
  const adjacency = new Map<string, Set<string>>();
  const edgesByNode = new Map<string, UniverseEdge[]>();
  const byDomain = new Map<string, UniverseNode[]>();
  const spatialCells = new Map<string, UniverseNode[]>();

  for (const n of nodes) {
    nodeMap.set(n.id, n);
    adjacency.set(n.id, new Set());
    edgesByNode.set(n.id, []);
    if (n.domainId) {
      if (!byDomain.has(n.domainId)) byDomain.set(n.domainId, []);
      byDomain.get(n.domainId)!.push(n);
    }
    const cx = Math.floor(n.posX / cellSize);
    const cy = Math.floor(n.posY / cellSize);
    const key = `${cx}:${cy}`;
    if (!spatialCells.has(key)) spatialCells.set(key, []);
    spatialCells.get(key)!.push(n);
  }

  for (const e of edges) {
    if (!nodeMap.has(e.sourceId) || !nodeMap.has(e.targetId)) continue;
    adjacency.get(e.sourceId)!.add(e.targetId);
    adjacency.get(e.targetId)!.add(e.sourceId);
    edgesByNode.get(e.sourceId)!.push(e);
    edgesByNode.get(e.targetId)!.push(e);
  }

  return { nodeMap, adjacency, edgesByNode, byDomain, spatialCells, cellSize };
}

export function extractLocalNeighborhood(
  index: AstrocortexGraphIndex,
  rootId: string,
  maxDepth = 2
): { nodeIds: Set<string>; depthMap: Map<string, number>; edges: UniverseEdge[] } {
  const depthMap = new Map<string, number>();
  const nodeIds = new Set<string>();
  const edgeIds = new Set<string>();
  const edges: UniverseEdge[] = [];

  if (!index.nodeMap.has(rootId)) return { nodeIds, depthMap, edges };

  depthMap.set(rootId, 0);
  nodeIds.add(rootId);
  const queue: string[] = [rootId];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const depth = depthMap.get(cur)!;
    if (depth >= maxDepth) continue;
    for (const e of index.edgesByNode.get(cur) || []) {
      if (!edgeIds.has(e.id)) {
        edgeIds.add(e.id);
        edges.push(e);
      }
      const next = e.sourceId === cur ? e.targetId : e.sourceId;
      if (!depthMap.has(next)) {
        depthMap.set(next, depth + 1);
        nodeIds.add(next);
        queue.push(next);
      }
    }
  }

  return { nodeIds, depthMap, edges };
}

export function querySpatialViewport(
  index: AstrocortexGraphIndex,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): UniverseNode[] {
  const cMinX = Math.floor(minX / index.cellSize);
  const cMaxX = Math.floor(maxX / index.cellSize);
  const cMinY = Math.floor(minY / index.cellSize);
  const cMaxY = Math.floor(maxY / index.cellSize);
  const out: UniverseNode[] = [];
  for (let cx = cMinX; cx <= cMaxX; cx++) {
    for (let cy = cMinY; cy <= cMaxY; cy++) {
      const cell = index.spatialCells.get(`${cx}:${cy}`);
      if (!cell) continue;
      for (const n of cell) {
        if (n.posX >= minX && n.posX <= maxX && n.posY >= minY && n.posY <= maxY) {
          out.push(n);
        }
      }
    }
  }
  return out;
}
