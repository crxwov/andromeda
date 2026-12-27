/// <reference lib="webworker" />
import type { UniverseAntinomy, UniverseEdge, UniverseNode } from '../../shared/types';

export interface UniverseWorkerBuildRequest {
  type: 'build';
  requestId: number;
  nodes: UniverseNode[];
  edges: UniverseEdge[];
  antinomies: UniverseAntinomy[];
  highlightedIds?: string[] | null;
}

export interface UniverseWorkerBuildResult {
  type: 'built';
  requestId: number;
  nodeCount: number;
  positions: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  brightness: Float32Array;
  phases: Float32Array;
  twinkles: Float32Array;
  edgeVerts: Float32Array;
  edgeVertCount: number;
  antiVerts: Float32Array;
  antiVertCount: number;
  hitIndices: Int32Array;
  hitRadii: Float32Array;
  hitCount: number;
  nodeIdsOrdered: string[];
  computeMs: number;
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function hexToLinearRgb(hex: string, cache: Map<string, [number, number, number]>): [number, number, number] {
  const cached = cache.get(hex);
  if (cached) return cached;
  let r = 0x7d / 255;
  let g = 0xb1 / 255;
  let b = 0xff / 255;
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length === 6) {
    const val = parseInt(clean, 16);
    if (!Number.isNaN(val)) {
      r = ((val >> 16) & 255) / 255;
      g = ((val >> 8) & 255) / 255;
      b = (val & 255) / 255;
    }
  }
  const out: [number, number, number] = [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
  cache.set(hex, out);
  return out;
}

function kindRadius(k: UniverseNode['nodeKind']): number {
  return k === 'galaxy' ? 32 : k === 'system' ? 19 : k === 'constellation' ? 15 : 10.5;
}

function kindPriority(k: UniverseNode['nodeKind']): number {
  return k === 'galaxy' ? 0 : k === 'system' ? 1 : k === 'constellation' ? 2 : k === 'branch' || k === 'folder' ? 3 : 4;
}

export function packUniverseBuffers(req: UniverseWorkerBuildRequest): UniverseWorkerBuildResult {
  const t0 = performance.now();
  const { nodes, edges, antinomies, highlightedIds } = req;
  const hlSet = highlightedIds && highlightedIds.length > 0 ? new Set(highlightedIds) : null;

  // Priority-order indices so progressive drawRange renders galaxies/systems/constellations on Frame 1
  const order = new Int32Array(nodes.length);
  for (let i = 0; i < nodes.length; i++) order[i] = i;
  if (nodes.length > 2000) {
    const buckets: [number[], number[], number[], number[], number[]] = [[], [], [], [], []];
    for (let i = 0; i < nodes.length; i++) buckets[kindPriority(nodes[i].nodeKind)].push(i);
    let w = 0;
    for (let b = 0; b < 5; b++) {
      const arr = buckets[b];
      for (let j = 0; j < arr.length; j++) order[w++] = arr[j];
    }
  }

  const nodeCount = nodes.length;
  const positions = new Float32Array(nodeCount * 3);
  const colors = new Float32Array(nodeCount * 3);
  const sizes = new Float32Array(nodeCount);
  const brightness = new Float32Array(nodeCount);
  const phases = new Float32Array(nodeCount);
  const twinkles = new Float32Array(nodeCount);
  const hitMax = Math.min(nodeCount, 5000);
  const hitIndices = new Int32Array(hitMax);
  const hitRadii = new Float32Array(hitMax);
  const nodeIdsOrdered = new Array<string>(nodeCount);
  const idToIdx = new Map<string, number>();
  const colorCache = new Map<string, [number, number, number]>();

  for (let outIdx = 0; outIdx < nodeCount; outIdx++) {
    const srcIdx = order[outIdx];
    const n = nodes[srcIdx];
    nodeIdsOrdered[outIdx] = n.id;
    idToIdx.set(n.id, outIdx);

    const wx = n.posX;
    const wy = n.posZ * 0.5 + ((outIdx % 7) - 3) * 10;
    const wz = n.posY;
    const p3 = outIdx * 3;
    positions[p3] = wx;
    positions[p3 + 1] = wy;
    positions[p3 + 2] = wz;

    const rgb = hexToLinearRgb(n.visualColor || '#7db1ff', colorCache);
    const dim = hlSet && !hlSet.has(n.id) ? 0.25 : 1.0;
    colors[p3] = rgb[0];
    colors[p3 + 1] = rgb[1];
    colors[p3 + 2] = rgb[2];

    const kr = kindRadius(n.nodeKind);
    sizes[outIdx] = kr * Math.max(0.85, n.visualSize);
    brightness[outIdx] = (n.nodeKind === 'galaxy' ? 1.85 : n.nodeKind === 'system' ? 1.35 : 1.1) * n.visualBrightness * dim;
    phases[outIdx] = outIdx * 1.9;
    twinkles[outIdx] = 0.14;

    if (outIdx < hitMax) {
      hitIndices[outIdx] = outIdx;
      hitRadii[outIdx] = Math.max(10, kr * 0.85);
    }
  }

  // Zero-allocation pre-sized Float32Array edge packing using integer idToIdx map
  const edgeVerts = new Float32Array(edges.length * 6);
  const antiVerts = new Float32Array((edges.length + antinomies.length) * 6);
  let eW = 0;
  let aW = 0;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const ai = idToIdx.get(e.sourceId);
    const bi = idToIdx.get(e.targetId);
    if (ai === undefined || bi === undefined) continue;
    const a3 = ai * 3;
    const b3 = bi * 3;
    if (e.relationKind === 'antinomy_pair') {
      antiVerts[aW++] = positions[a3];
      antiVerts[aW++] = positions[a3 + 1];
      antiVerts[aW++] = positions[a3 + 2];
      antiVerts[aW++] = positions[b3];
      antiVerts[aW++] = positions[b3 + 1];
      antiVerts[aW++] = positions[b3 + 2];
    } else {
      edgeVerts[eW++] = positions[a3];
      edgeVerts[eW++] = positions[a3 + 1];
      edgeVerts[eW++] = positions[a3 + 2];
      edgeVerts[eW++] = positions[b3];
      edgeVerts[eW++] = positions[b3 + 1];
      edgeVerts[eW++] = positions[b3 + 2];
    }
  }
  for (let i = 0; i < antinomies.length; i++) {
    const ant = antinomies[i];
    if (!ant.poleANodeId || !ant.poleBNodeId) continue;
    const ai = idToIdx.get(ant.poleANodeId);
    const bi = idToIdx.get(ant.poleBNodeId);
    if (ai === undefined || bi === undefined) continue;
    const a3 = ai * 3;
    const b3 = bi * 3;
    antiVerts[aW++] = positions[a3];
    antiVerts[aW++] = positions[a3 + 1];
    antiVerts[aW++] = positions[a3 + 2];
    antiVerts[aW++] = positions[b3];
    antiVerts[aW++] = positions[b3 + 1];
    antiVerts[aW++] = positions[b3 + 2];
  }

  return {
    type: 'built',
    requestId: req.requestId,
    nodeCount,
    positions,
    colors,
    sizes,
    brightness,
    phases,
    twinkles,
    edgeVerts: eW === edgeVerts.length ? edgeVerts : edgeVerts.slice(0, eW),
    edgeVertCount: eW / 3,
    antiVerts: aW === antiVerts.length ? antiVerts : antiVerts.slice(0, aW),
    antiVertCount: aW / 3,
    hitIndices,
    hitRadii,
    hitCount: hitMax,
    nodeIdsOrdered,
    computeMs: Number((performance.now() - t0).toFixed(2)),
  };
}

if (typeof self !== 'undefined' && typeof (self as DedicatedWorkerGlobalScope).postMessage === 'function') {
  self.addEventListener('message', (ev: MessageEvent<UniverseWorkerBuildRequest>) => {
    const data = ev.data;
    if (!data || data.type !== 'build') return;
    const packed = packUniverseBuffers(data);
    (self as DedicatedWorkerGlobalScope).postMessage(packed, [
      packed.positions.buffer,
      packed.colors.buffer,
      packed.sizes.buffer,
      packed.brightness.buffer,
      packed.phases.buffer,
      packed.twinkles.buffer,
      packed.edgeVerts.buffer,
      packed.antiVerts.buffer,
      packed.hitIndices.buffer,
      packed.hitRadii.buffer,
    ]);
  });
}
