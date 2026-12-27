import React, { useEffect, useMemo, useRef, useState } from 'react';

export type UniverseVisualPalette =
  | 'frost'
  | 'aurora'
  | 'aurora_soft'
  | 'obsidian_amber'
  | 'monochrome';

export type SoloLivingTreeTone = 'positive' | 'hard' | 'neutral' | 'insight';

export interface SoloLivingTreeNode {
  id: string;
  title: string;
  kind?: string;
  starType?: string;
  domainId?: string;
  story?: string;
  tone?: SoloLivingTreeTone;
  dateLabel?: string;
}

export interface SoloLivingTreeEdge {
  id?: string;
  sourceId?: string;
  targetId?: string;
  fromNodeId?: string;
  toNodeId?: string;
}

export interface SoloLivingTreeProps {
  nodes: SoloLivingTreeNode[];
  edges: SoloLivingTreeEdge[];
  palette?: UniverseVisualPalette;
  nodeColors?: Record<string, string>;
  density?: number; // 0.3..1.5
  glow?: number; // 0.2..1.5
  paused?: boolean;
  onSelectNode?: (nodeId: string) => void;
  height?: number | string;
}

interface NebulaCloudSpec {
  dx: number;
  dy: number;
  rx: number;
  ryRatio: number;
  rotation: number;
  color: string;
  phase: number;
  weight: number;
}

interface PaletteSpec {
  bg: string;
  bgInner: string;
  trunkCore: string;
  trunkMid: string;
  trunkEdge: string;
  trunkSheen: string;
  haloOuter: string;
  haloAccent: string;
  collarColor: string;
  coreHot: string;
  gridLine: string;
  gridTick: string;
  label: string;
  tip: string;
  veinAccent: string;
  ringAccent: string;
  moteColors: readonly string[];
  rippleColors: readonly string[];
  nebulaClouds: readonly NebulaCloudSpec[];
  mode: 'frost' | 'aurora' | 'monochrome' | 'amber';
}

const AURORA_PALETTE: PaletteSpec = {
  bg: '#03040A',
  bgInner: '#0C0A1E',
  trunkCore: '#1D1838',
  trunkMid: '#372D66',
  trunkEdge: '#5B4696',
  trunkSheen: '#F3E8FF',
  haloOuter: '#9B5CF6',
  haloAccent: '#2DD4BF',
  collarColor: '#5EEAD4',
  coreHot: '#FFFFFF',
  gridLine: 'rgba(210, 232, 248, 0.032)',
  gridTick: 'rgba(182, 158, 248, 0.18)',
  label: 'rgba(222, 234, 250, 0.38)',
  tip: '#FFFFFF',
  veinAccent: '#9BE8D8',
  ringAccent: '#C4B5FD',
  moteColors: ['#FFFFFF', '#E9D5FF', '#34D399', '#FDBA74', '#F472B6', '#67E8F9'],
  rippleColors: ['#A5F3FC', '#C4B5FD', '#5EEAD4'],
  nebulaClouds: [
    { dx: -0.14, dy: -0.11, rx: 0.42, ryRatio: 0.56, rotation: -0.35, color: '#7C3AED', phase: 0.2, weight: 1.0 },
    { dx: 0.14, dy: -0.07, rx: 0.4, ryRatio: 0.58, rotation: 0.38, color: '#10B981', phase: 1.5, weight: 0.95 },
    { dx: -0.03, dy: -0.17, rx: 0.36, ryRatio: 0.52, rotation: 0.12, color: '#EC4899', phase: 2.8, weight: 0.84 },
    { dx: 0.08, dy: 0.05, rx: 0.34, ryRatio: 0.62, rotation: -0.22, color: '#F59E0B', phase: 3.9, weight: 0.82 },
    { dx: -0.17, dy: 0.04, rx: 0.32, ryRatio: 0.65, rotation: 0.28, color: '#14B8A6', phase: 4.8, weight: 0.82 },
    { dx: 0.01, dy: 0.01, rx: 0.3, ryRatio: 0.72, rotation: 0.0, color: '#FB7185', phase: 5.5, weight: 0.68 },
  ],
  mode: 'aurora',
};

const PALETTES: Record<UniverseVisualPalette, PaletteSpec> = {
  frost: {
    bg: '#020306',
    bgInner: '#051120',
    trunkCore: '#E8F7FF',
    trunkMid: '#56BDE9',
    trunkEdge: '#154770',
    trunkSheen: '#FFFFFF',
    haloOuter: '#38BDF8',
    haloAccent: '#7CE0FF',
    collarColor: '#67E8F9',
    coreHot: '#FFFFFF',
    gridLine: 'rgba(186, 232, 255, 0.028)',
    gridTick: 'rgba(148, 224, 255, 0.18)',
    label: 'rgba(208, 238, 255, 0.38)',
    tip: '#FFFFFF',
    veinAccent: '#7CE0FF',
    ringAccent: '#9EE9FF',
    moteColors: ['#FFFFFF', '#E6F9FF', '#BAE6FD', '#7DD3FC', '#38BDF8', '#E0F2FE'],
    rippleColors: ['#E0F9FF', '#7DD3FC', '#38BDF8'],
    nebulaClouds: [
      { dx: -0.12, dy: -0.09, rx: 0.42, ryRatio: 0.58, rotation: -0.28, color: '#0369A1', phase: 0.3, weight: 1.0 },
      { dx: 0.13, dy: -0.06, rx: 0.4, ryRatio: 0.6, rotation: 0.32, color: '#0EA5E9', phase: 1.8, weight: 0.92 },
      { dx: 0.0, dy: -0.16, rx: 0.38, ryRatio: 0.55, rotation: 0.08, color: '#1E1B4B', phase: 3.1, weight: 1.05 },
      { dx: 0.0, dy: 0.02, rx: 0.34, ryRatio: 0.72, rotation: 0.0, color: '#38BDF8', phase: 4.4, weight: 0.75 },
      { dx: -0.06, dy: 0.06, rx: 0.28, ryRatio: 0.68, rotation: -0.15, color: '#7DD3FC', phase: 5.2, weight: 0.58 },
    ],
    mode: 'frost',
  },
  aurora: AURORA_PALETTE,
  aurora_soft: AURORA_PALETTE,
  obsidian_amber: {
    bg: '#060608',
    bgInner: '#120D0B',
    trunkCore: '#1C1410',
    trunkMid: '#36241B',
    trunkEdge: '#593A27',
    trunkSheen: '#FDE68A',
    haloOuter: '#F59E0B',
    haloAccent: '#FBBF24',
    collarColor: '#FDE68A',
    coreHot: '#FFFBEB',
    gridLine: 'rgba(247, 239, 226, 0.032)',
    gridTick: 'rgba(235, 185, 119, 0.18)',
    label: 'rgba(247, 239, 226, 0.38)',
    tip: '#FFFBEB',
    veinAccent: '#EBB977',
    ringAccent: '#FCD34D',
    moteColors: ['#FFFBEB', '#FEF3C7', '#FDE68A', '#F59E0B', '#FBBF24', '#FFFFFF'],
    rippleColors: ['#FEF3C7', '#FBBF24', '#D97706'],
    nebulaClouds: [
      { dx: -0.11, dy: -0.08, rx: 0.38, ryRatio: 0.6, rotation: -0.25, color: '#92400E', phase: 0.4, weight: 0.95 },
      { dx: 0.12, dy: -0.04, rx: 0.36, ryRatio: 0.62, rotation: 0.3, color: '#D97706', phase: 2.0, weight: 0.82 },
      { dx: 0.0, dy: 0.02, rx: 0.3, ryRatio: 0.72, rotation: 0.0, color: '#F59E0B', phase: 3.6, weight: 0.66 },
    ],
    mode: 'amber',
  },
  monochrome: {
    bg: '#050507',
    bgInner: '#101217',
    trunkCore: '#1B1F27',
    trunkMid: '#363D4B',
    trunkEdge: '#566073',
    trunkSheen: '#FFFFFF',
    haloOuter: '#94A3B8',
    haloAccent: '#CBD5E1',
    collarColor: '#E2E8F0',
    coreHot: '#FFFFFF',
    gridLine: 'rgba(255, 255, 255, 0.03)',
    gridTick: 'rgba(255, 255, 255, 0.16)',
    label: 'rgba(235, 238, 242, 0.38)',
    tip: '#FFFFFF',
    veinAccent: '#E2E8F0',
    ringAccent: '#CBD5E1',
    moteColors: ['#FFFFFF', '#F8FAFC', '#E2E8F0', '#CBD5E1', '#94A3B8', '#FFFFFF'],
    rippleColors: ['#F1F5F9', '#CBD5E1', '#94A3B8'],
    nebulaClouds: [
      { dx: -0.12, dy: -0.08, rx: 0.42, ryRatio: 0.58, rotation: -0.3, color: '#334155', phase: 0.3, weight: 1.0 },
      { dx: 0.12, dy: -0.05, rx: 0.38, ryRatio: 0.6, rotation: 0.28, color: '#475569', phase: 1.9, weight: 0.92 },
      { dx: 0.0, dy: -0.12, rx: 0.36, ryRatio: 0.56, rotation: 0.05, color: '#64748B', phase: 3.3, weight: 0.85 },
      { dx: 0.0, dy: 0.02, rx: 0.32, ryRatio: 0.72, rotation: 0.0, color: '#94A3B8', phase: 4.7, weight: 0.62 },
    ],
    mode: 'monochrome',
  },
};

const TONE_ORDER: readonly SoloLivingTreeTone[] = ['positive', 'insight', 'neutral', 'hard'];

const TONE_META: Record<
  SoloLivingTreeTone,
  { color: string; label: string; shortLabel: string }
> = {
  positive: {
    color: '#84cfa0',
    label: 'Хороший момент',
    shortLabel: 'Хороший момент',
  },
  hard: {
    color: '#df6b5f',
    label: 'Трудный момент',
    shortLabel: 'Трудный момент',
  },
  insight: {
    color: '#ebb977',
    label: 'Озарение',
    shortLabel: 'Озарение',
  },
  neutral: {
    color: '#9ecad8',
    label: 'Событие',
    shortLabel: 'Событие',
  },
};

interface BranchSegment {
  index: number;
  parentIndex: number | null;
  parentT: number;
  depth: number;
  dx: number;
  dy: number;
  ctrlBiasX: number;
  ctrlBiasY: number;
  baseX0: number;
  baseY0: number;
  baseCx: number;
  baseCy: number;
  baseX1: number;
  baseY1: number;
  width: number;
  startOrder: number;
  endOrder: number;
  swayPhase: number;
  swayFreq: number;
  swayAmp: number;
  tremblePhase: number;
  trembleFreq: number;
  pulseOffset: number;
  tone: SoloLivingTreeTone;
  hasStory: boolean;
}

interface RootSegment {
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  width: number;
  startOrder: number;
  pulseOffset: number;
  tone: SoloLivingTreeTone;
}

interface TrunkVein {
  xOffset: number;
  sway: number;
  phase: number;
  speed: number;
  tone: SoloLivingTreeTone;
}

interface MappedNodeAnchor {
  node: SoloLivingTreeNode;
  tone: SoloLivingTreeTone;
  branchIndex: number;
  branchT: number;
  branchChain: number[];
  radius: number;
  order: number;
  phase: number;
}

interface ScreenNodePos {
  node: SoloLivingTreeNode;
  tone: SoloLivingTreeTone;
  branchIndex: number;
  branchChain: number[];
  x: number;
  y: number;
  r: number;
  color: string;
}

interface ActiveCardInfo {
  node: SoloLivingTreeNode;
  tone: SoloLivingTreeTone;
  x: number;
  y: number;
  color: string;
  pinned: boolean;
}

interface DecorativeTwig {
  parentIndex: number;
  parentT: number;
  dx: number;
  dy: number;
  ctrlBiasX: number;
  ctrlBiasY: number;
  width: number;
  startOrder: number;
  endOrder: number;
  swayPhase: number;
  swayFreq: number;
  swayAmp: number;
  pulseOffset: number;
  tone: SoloLivingTreeTone;
}

interface TreeTopology {
  branches: BranchSegment[];
  decorativeTwigs: DecorativeTwig[];
  roots: RootSegment[];
  veins: TrunkVein[];
  nodeAnchors: MappedNodeAnchor[];
  nodeIndexById: Map<string, number>;
  edgePairs: Array<[number, number]>;
  toneCounts: Record<SoloLivingTreeTone, number>;
}

interface LiveBranchCoords {
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  glow: number;
}

interface PointerState {
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetActive: number;
  strength: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createPrng(seed: number): () => number {
  let s = seed || 1337;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseColorRgb(color: string): [number, number, number] | null {
  const trimmed = color.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('#')) {
    const clean = trimmed.slice(1);
    if (clean.length === 3 || clean.length === 4) {
      const r = parseInt(clean[0] + clean[0], 16);
      const g = parseInt(clean[1] + clean[1], 16);
      const b = parseInt(clean[2] + clean[2], 16);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return [r, g, b];
      }
      return null;
    }
    if (clean.length === 6 || clean.length === 8) {
      const r = parseInt(clean.slice(0, 2), 16);
      const g = parseInt(clean.slice(2, 4), 16);
      const b = parseInt(clean.slice(4, 6), 16);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return [r, g, b];
      }
      return null;
    }
    return null;
  }

  const rgbMatch = /^rgba?\(\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)/i.exec(
    trimmed
  );
  if (rgbMatch) {
    const r = clamp(Math.round(Number(rgbMatch[1])), 0, 255);
    const g = clamp(Math.round(Number(rgbMatch[2])), 0, 255);
    const b = clamp(Math.round(Number(rgbMatch[3])), 0, 255);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return [r, g, b];
    }
  }

  return null;
}

function hexToRgba(hex: string, alpha: number): string {
  const parsed = parseColorRgb(hex);
  const [r, g, b] = parsed ?? [235, 185, 119];
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function resolveNodeColor(
  nodeId: string,
  tone: SoloLivingTreeTone,
  customColors?: Record<string, string>
): string {
  const custom = customColors?.[nodeId];
  if (custom && parseColorRgb(custom)) {
    return custom.trim();
  }
  return TONE_META[tone].color;
}

function easeOutCubic(t: number): number {
  const inv = 1 - clamp(t, 0, 1);
  return 1 - inv * inv * inv;
}

function quadPoint(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  t: number
): [number, number] {
  const mt = 1 - t;
  return [
    mt * mt * x0 + 2 * mt * t * cx + t * t * x1,
    mt * mt * y0 + 2 * mt * t * cy + t * t * y1,
  ];
}

const HARD_PATTERNS = [
  'тревог',
  'страх',
  'боль',
  'напряж',
  'устал',
  'кризис',
  'обид',
  'конфликт',
  'ссор',
  'выгор',
  'тяжел',
  'трудн',
  'гнев',
  'злост',
  'стыд',
  'виноват',
  'чувство вин',
  'одиноч',
  'срыв',
  'потер',
  'печал',
  'груст',
  'паник',
  'давлен',
  'хаос',
  'hard',
  'pain',
  'stress',
  'anxiet',
  'signal',
  'tension',
  'crisis',
  'fear',
  'conflict',
  'shadow',
  'blocker',
  'burnout',
  'sad',
  'anger',
];

const INSIGHT_PATTERNS = [
  'озарен',
  'инсайт',
  'ценност',
  'смысл',
  'границ',
  'осознан',
  'вывод',
  'урок',
  'цель',
  'цели',
  'ясност',
  'принцип',
  'приоритет',
  'ядро',
  'insight',
  'value',
  'anchor',
  'core',
  'goal',
  'lesson',
  'clarity',
  'principle',
  'wisdom',
];

const POSITIVE_PATTERNS = [
  'радост',
  'покой',
  'спокой',
  'тепл',
  'любов',
  'поддерж',
  'близост',
  'счаст',
  'благодар',
  'отдых',
  'сон',
  'восстанов',
  'ресурс',
  'успех',
  'побед',
  'гармон',
  'легк',
  'живой',
  'вдохнов',
  'забот',
  'хорош',
  'прият',
  'уют',
  'довери',
  'joy',
  'calm',
  'love',
  'support',
  'rest',
  'sleep',
  'resource',
  'happy',
  'warm',
  'peace',
  'gratitude',
  'win',
  'positive',
  'care',
  'growth',
  'bridge',
  'relation',
];

function matchesAny(haystack: string, patterns: readonly string[]): boolean {
  for (let i = 0; i < patterns.length; i += 1) {
    if (haystack.includes(patterns[i])) return true;
  }
  return false;
}

function inferNodeTone(node: SoloLivingTreeNode): SoloLivingTreeTone {
  if (
    node.tone === 'positive' ||
    node.tone === 'hard' ||
    node.tone === 'neutral' ||
    node.tone === 'insight'
  ) {
    return node.tone;
  }

  const kindText = `${node.kind ?? ''} ${node.starType ?? ''}`.toLowerCase();
  const titleText = `${node.title} ${node.domainId ?? ''} ${node.story ?? ''}`.toLowerCase();

  // Check explicit strong kind/starType markers first
  if (
    kindText.includes('signal') ||
    kindText.includes('hard') ||
    kindText.includes('tension') ||
    kindText.includes('pain') ||
    kindText.includes('crisis') ||
    kindText.includes('blocker')
  ) {
    return 'hard';
  }
  if (
    kindText.includes('insight') ||
    kindText.includes('value') ||
    kindText.includes('goal') ||
    kindText.includes('anchor') ||
    kindText.includes('core')
  ) {
    if (matchesAny(titleText, HARD_PATTERNS)) return 'hard';
    return 'insight';
  }
  if (
    kindText.includes('resource') ||
    kindText.includes('relation') ||
    kindText.includes('bridge') ||
    kindText.includes('joy') ||
    kindText.includes('calm') ||
    kindText.includes('positive')
  ) {
    if (matchesAny(titleText, HARD_PATTERNS)) return 'hard';
    return 'positive';
  }

  // Fallback to semantic keywords across title, domain, and story
  const fullText = `${kindText} ${titleText}`;
  if (matchesAny(fullText, HARD_PATTERNS)) return 'hard';
  if (matchesAny(fullText, POSITIVE_PATTERNS)) return 'positive';
  if (matchesAny(fullText, INSIGHT_PATTERNS)) return 'insight';

  return 'neutral';
}

function traceTrunkPath(
  ctx: CanvasRenderingContext2D,
  cxCenter: number,
  trunkBaseY: number,
  trunkTopY: number,
  heightPx: number,
  swayTop: number,
  baseW: number,
  topW: number
): void {
  ctx.beginPath();
  ctx.moveTo(cxCenter - baseW, trunkBaseY);
  ctx.bezierCurveTo(
    cxCenter - baseW * 0.52,
    heightPx * 0.655,
    cxCenter - topW * 0.92 + swayTop * 0.5,
    heightPx * 0.585,
    cxCenter - topW + swayTop,
    trunkTopY
  );
  ctx.lineTo(cxCenter + topW + swayTop, trunkTopY);
  ctx.bezierCurveTo(
    cxCenter + topW * 0.92 + swayTop * 0.5,
    heightPx * 0.585,
    cxCenter + baseW * 0.52,
    heightPx * 0.655,
    cxCenter + baseW,
    trunkBaseY
  );
  ctx.closePath();
}

function buildTreeTopology(
  nodes: SoloLivingTreeNode[],
  edges: SoloLivingTreeEdge[],
  density: number
): TreeTopology {
  const seedKey = `${nodes.length}:${edges.length}:${density.toFixed(2)}:${nodes
    .slice(0, 24)
    .map((n) => `${n.id}:${n.tone ?? ''}`)
    .join('|')}`;
  const rand = createPrng(hashString(seedKey));

  const clampedDensity = clamp(density, 0.3, 1.5);
  const nodeFactor = clamp(Math.log2(nodes.length + 2) / 3.2, 0.65, 1.35);
  const richness = clampedDensity * nodeFactor;

  const branches: BranchSegment[] = [];
  const tipBranchIndices: number[] = [];

  const maxDepth = richness > 0.85 ? 3 : 2;
  const crownBaseX = 0.5;
  const crownBaseY = 0.525;

  const spawnBranch = (
    parentIndex: number | null,
    parentT: number,
    x0: number,
    y0: number,
    angle: number,
    length: number,
    depth: number,
    sideBias: number,
    startOrder: number
  ): number => {
    const idx = branches.length;
    const endOrder = clamp(startOrder + 0.16, 0, 0.94);
    const curveBend = (rand() - 0.5) * 0.26 + sideBias * 0.14;
    const midAngle = angle + curveBend;
    const dx = Math.cos(angle) * length;
    const dy = Math.sin(angle) * length;
    const cx = x0 + Math.cos(midAngle) * length * 0.54;
    const cy = y0 + Math.sin(midAngle) * length * 0.54;
    const x1 = x0 + dx;
    const y1 = y0 + dy;

    const ctrlBiasX = cx - (x0 + dx * 0.5);
    const ctrlBiasY = cy - (y0 + dy * 0.5);

    const swayFreq = 0.8 + depth * 0.68 + rand() * 0.25;
    const swayAmp = 0.0022 + depth * 0.0034;

    branches.push({
      index: idx,
      parentIndex,
      parentT,
      depth,
      dx,
      dy,
      ctrlBiasX,
      ctrlBiasY,
      baseX0: x0,
      baseY0: y0,
      baseCx: cx,
      baseCy: cy,
      baseX1: x1,
      baseY1: y1,
      width: Math.max(0.8, (5.4 - depth * 1.25) * (0.88 + richness * 0.12)),
      startOrder,
      endOrder,
      swayPhase: rand() * Math.PI * 2,
      swayFreq,
      swayAmp,
      tremblePhase: rand() * Math.PI * 2,
      trembleFreq: 4.2 + depth * 1.3 + rand() * 2.1,
      pulseOffset: rand(),
      tone: 'neutral',
      hasStory: false,
    });

    if (depth >= maxDepth) {
      tipBranchIndices.push(idx);
      return idx;
    }

    if (depth >= 2) {
      tipBranchIndices.push(idx);
    }

    const childCount = depth === 0 ? 2 : rand() < 0.42 * richness ? 3 : 2;
    const spreadBase = depth === 0 ? 0.44 : 0.36 - depth * 0.04;

    for (let c = 0; c < childCount; c += 1) {
      const ratio = childCount > 1 ? c / (childCount - 1) - 0.5 : 0;
      const jitter = (rand() - 0.5) * 0.14;
      const childAngle = clamp(
        angle + ratio * spreadBase * 2 + jitter - (y1 > 0.47 ? 0.08 : 0),
        -Math.PI + 0.18,
        -0.18
      );
      const childLength = length * (0.66 + rand() * 0.15);
      const branchT = depth === 0 ? 0.84 + rand() * 0.16 : 0.66 + rand() * 0.34;
      const [bx, by] = quadPoint(x0, y0, cx, cy, x1, y1, branchT);
      spawnBranch(
        idx,
        branchT,
        bx,
        by,
        childAngle,
        childLength,
        depth + 1,
        ratio,
        endOrder * 0.82
      );
    }

    return idx;
  };

  // Symmetrical sweeping crown boughs + central spire
  const mainPairCount = richness > 0.78 ? 3 : 2;
  for (let i = 0; i < mainPairCount; i += 1) {
    const spread = 0.34 + i * 0.3 + (rand() - 0.5) * 0.05;
    const len = 0.155 - i * 0.015 + rand() * 0.016;
    const startY = crownBaseY + i * 0.018;
    spawnBranch(
      null,
      1,
      crownBaseX - 0.004,
      startY,
      -Math.PI / 2 - spread,
      len,
      0,
      -1,
      0.16 + i * 0.04
    );
    spawnBranch(
      null,
      1,
      crownBaseX + 0.004,
      startY,
      -Math.PI / 2 + spread,
      len,
      0,
      1,
      0.16 + i * 0.04
    );
  }
  // Central vertical heart spire
  spawnBranch(
    null,
    1,
    crownBaseX,
    crownBaseY - 0.01,
    -Math.PI / 2 + (rand() - 0.5) * 0.07,
    0.135,
    0,
    0,
    0.18
  );

  // If there are more real story nodes than outer twigs, grow dedicated fine outer twigs
  // so every single story star sits at the tip of its own living twig.
  if (nodes.length > tipBranchIndices.length && tipBranchIndices.length > 0) {
    const needed = nodes.length - tipBranchIndices.length;
    const existingTips = [...tipBranchIndices];
    for (let k = 0; k < needed; k += 1) {
      const hostIdx = existingTips[(k * 5 + 1) % existingTips.length];
      const host = branches[hostIdx];
      const parentT = 0.55 + ((k % 4) * 0.12);
      const [bx, by] = quadPoint(
        host.baseX0,
        host.baseY0,
        host.baseCx,
        host.baseCy,
        host.baseX1,
        host.baseY1,
        parentT
      );
      const hostAngle = Math.atan2(host.dy, host.dx);
      const side = k % 2 === 0 ? -1 : 1;
      const twigAngle = clamp(
        hostAngle + side * (0.34 + rand() * 0.28),
        -Math.PI + 0.14,
        -0.14
      );
      const twigLen = 0.036 + rand() * 0.024;
      const dx = Math.cos(twigAngle) * twigLen;
      const dy = Math.sin(twigAngle) * twigLen;
      const midA = twigAngle + side * 0.1;
      const cx = bx + Math.cos(midA) * twigLen * 0.54;
      const cy = by + Math.sin(midA) * twigLen * 0.54;
      const newIdx = branches.length;
      const newDepth = Math.min(3, host.depth + 1);
      branches.push({
        index: newIdx,
        parentIndex: hostIdx,
        parentT,
        depth: newDepth,
        dx,
        dy,
        ctrlBiasX: cx - (bx + dx * 0.5),
        ctrlBiasY: cy - (by + dy * 0.5),
        baseX0: bx,
        baseY0: by,
        baseCx: cx,
        baseCy: cy,
        baseX1: bx + dx,
        baseY1: by + dy,
        width: Math.max(0.75, host.width * 0.72),
        startOrder: host.endOrder * 0.85,
        endOrder: clamp(host.endOrder + 0.1, 0, 0.96),
        swayPhase: rand() * Math.PI * 2,
        swayFreq: 2.3 + rand() * 1.4,
        swayAmp: 0.011 + rand() * 0.005,
        tremblePhase: rand() * Math.PI * 2,
        trembleFreq: 5.2 + rand() * 2.4,
        pulseOffset: rand(),
        tone: 'neutral',
        hasStory: false,
      });
      tipBranchIndices.push(newIdx);
    }
  }

  // Classify every node and count semantic tones
  const toneCounts: Record<SoloLivingTreeTone, number> = {
    positive: 0,
    hard: 0,
    insight: 0,
    neutral: 0,
  };

  const nodeAnchors: MappedNodeAnchor[] = [];
  const nodeIndexById = new Map<string, number>();

  // Helper to get branch chain from trunk-split to tip
  const buildChain = (tipIdx: number): number[] => {
    const chain: number[] = [];
    let cur: number | null = tipIdx;
    let guard = 0;
    while (cur !== null && guard < 12) {
      chain.push(cur);
      cur = branches[cur].parentIndex;
      guard += 1;
    }
    chain.reverse();
    return chain;
  };

  // Spread story nodes evenly across available tip branches
  const tipCount = tipBranchIndices.length;
  nodes.forEach((node, idx) => {
    const tone = inferNodeTone(node);
    toneCounts[tone] += 1;

    const nodeHash = hashString(node.id);
    const chosenTip =
      tipCount > 0
        ? tipBranchIndices[(idx * 7 + (nodeHash % tipCount)) % tipCount]
        : 0;
    const branch = branches[chosenTip];
    const branchChain = tipCount > 0 ? buildChain(chosenTip) : [];

    // Mark branch chain as carrying this story tone
    for (const bIdx of branchChain) {
      const seg = branches[bIdx];
      if (!seg.hasStory) {
        seg.tone = tone;
        seg.hasStory = true;
      }
    }
    if (branch) {
      branch.tone = tone;
      branch.hasStory = true;
    }

    const radius =
      node.starType === 'core' || node.kind === 'anchor'
        ? 4.6
        : 3.4 + (nodeHash % 3) * 0.45;

    nodeIndexById.set(node.id, idx);
    nodeAnchors.push({
      node,
      tone,
      branchIndex: chosenTip,
      branchT: tipCount > 0 ? 0.94 + ((nodeHash % 6) * 0.01) : 1,
      branchChain,
      radius,
      order: branch ? clamp(branch.endOrder * 0.94, 0.28, 0.96) : 0.6,
      phase: (nodeHash % 628) / 100,
    });
  });

  // Assign default tones to any branches without direct stories so their veins harmonize
  const activeTones = TONE_ORDER.filter((t) => toneCounts[t] > 0);
  const fallbackPool: readonly SoloLivingTreeTone[] =
    activeTones.length > 0 ? activeTones : ['insight', 'positive', 'neutral'];
  branches.forEach((br, idx) => {
    if (!br.hasStory) {
      br.tone = fallbackPool[idx % fallbackPool.length];
    }
  });

  // Flaring organic roots colored by real tone pool
  const roots: RootSegment[] = [];
  const rootPairs = Math.max(5, Math.round(6 * clamp(clampedDensity, 0.7, 1.35)));
  for (let r = 0; r < rootPairs; r += 1) {
    const frac = (r + 0.5) / rootPairs;
    for (const dir of [-1, 1]) {
      const startX = 0.5 + dir * (0.007 + frac * 0.015);
      const startY = 0.736 + frac * 0.009;
      const targetX = 0.5 + dir * (0.036 + frac * 0.185 + (rand() - 0.5) * 0.022);
      const targetY = 0.794 + (1 - frac) * 0.018 + rand() * 0.012;
      const cx = (startX + targetX) * 0.5 + dir * 0.014;
      const cy = startY + 0.034;
      const tone = fallbackPool[(r + (dir > 0 ? 1 : 0)) % fallbackPool.length];
      roots.push({
        x0: startX,
        y0: startY,
        cx,
        cy,
        x1: targetX,
        y1: targetY,
        width: 3.3 - frac * 1.85,
        startOrder: 0.08 + frac * 0.1,
        pulseOffset: rand(),
        tone,
      });
    }
  }

  // Fine decorative hairline sub-twigs branching softly from the canopy structure
  const decorativeTwigs: DecorativeTwig[] = [];
  const hostBranches = branches.filter((b) => b.depth >= 1);
  const twigTargetCount = Math.round(clamp(88 + richness * 42, 85, 148));
  if (hostBranches.length > 0) {
    for (let tIdx = 0; tIdx < twigTargetCount; tIdx += 1) {
      const host = hostBranches[(tIdx * 3 + Math.floor(rand() * 5)) % hostBranches.length];
      const parentT = 0.28 + rand() * 0.68;
      const hostAngle = Math.atan2(host.dy, host.dx);
      const side = tIdx % 2 === 0 ? -1 : 1;
      const twigAngle = clamp(
        hostAngle + side * (0.28 + rand() * 0.48),
        -Math.PI + 0.1,
        -0.1
      );
      const twigLen = (0.02 + rand() * 0.032) * (host.depth >= 2 ? 0.85 : 1.08);
      const dx = Math.cos(twigAngle) * twigLen;
      const dy = Math.sin(twigAngle) * twigLen;
      const midA = twigAngle + side * (0.08 + rand() * 0.12);
      const ctrlBiasX = Math.cos(midA) * twigLen * 0.54 - dx * 0.5;
      const ctrlBiasY = Math.sin(midA) * twigLen * 0.54 - dy * 0.5;
      decorativeTwigs.push({
        parentIndex: host.index,
        parentT,
        dx,
        dy,
        ctrlBiasX,
        ctrlBiasY,
        width: 0.45 + rand() * 0.42,
        startOrder: clamp(host.startOrder + (host.endOrder - host.startOrder) * 0.45, 0.25, 0.9),
        endOrder: clamp(host.endOrder + 0.08, 0.4, 0.98),
        swayPhase: rand() * Math.PI * 2,
        swayFreq: 2.1 + rand() * 1.6,
        swayAmp: 0.005 + rand() * 0.006,
        pulseOffset: rand(),
        tone: host.tone,
      });
    }
  }

  // Vertical hairline trunk veins carrying root energy upward
  const veins: TrunkVein[] = Array.from({ length: 7 }, (_, idx) => ({
    xOffset: ((idx / 6) - 0.5) * 0.022,
    sway: (rand() - 0.5) * 0.005,
    phase: rand() * Math.PI * 2,
    speed: 0.28 + rand() * 0.34,
    tone: fallbackPool[idx % fallbackPool.length],
  }));

  // Resolve real edges between mapped nodes
  const edgePairs: Array<[number, number]> = [];
  for (const edge of edges) {
    const src = edge.sourceId ?? edge.fromNodeId;
    const dst = edge.targetId ?? edge.toNodeId;
    if (!src || !dst || src === dst) continue;
    const a = nodeIndexById.get(src);
    const b = nodeIndexById.get(dst);
    if (a !== undefined && b !== undefined) {
      edgePairs.push([a, b]);
    }
  }

  return {
    branches,
    decorativeTwigs,
    roots,
    veins,
    nodeAnchors,
    nodeIndexById,
    edgePairs,
    toneCounts,
  };
}

export const SoloLivingTree: React.FC<SoloLivingTreeProps> = ({
  nodes,
  edges,
  palette = 'obsidian_amber',
  nodeColors,
  density = 1,
  glow = 1,
  paused = false,
  onSelectNode,
  height = 460,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenNodesRef = useRef<ScreenNodePos[]>([]);
  const hoveredIdRef = useRef<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 640, height: 460 });
  const renderOnceRef = useRef<(() => void) | null>(null);
  const nodeColorsRef = useRef<Record<string, string> | undefined>(nodeColors);
  nodeColorsRef.current = nodeColors;

  const pointerRef = useRef<PointerState>({
    targetX: 0,
    targetY: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    targetActive: 0,
    strength: 0,
  });

  const [activeCard, setActiveCard] = useState<ActiveCardInfo | null>(null);

  const clampedDensity = clamp(density, 0.3, 1.5);
  const clampedGlow = clamp(glow, 0.2, 1.5);

  const topology = useMemo(
    () => buildTreeTopology(nodes, edges, clampedDensity),
    [nodes, edges, clampedDensity]
  );

  const paletteSpec = PALETTES[palette] ?? PALETTES.obsidian_amber;

  useEffect(() => {
    renderOnceRef.current?.();
    setActiveCard((prev) => {
      if (!prev) return prev;
      const nextColor = resolveNodeColor(prev.node.id, prev.tone, nodeColors);
      return nextColor === prev.color ? prev : { ...prev, color: nextColor };
    });
  }, [nodeColors]);

  useEffect(() => {
    if (selectedIdRef.current && !topology.nodeIndexById.has(selectedIdRef.current)) {
      selectedIdRef.current = null;
      setActiveCard(null);
    }
    if (hoveredIdRef.current && !topology.nodeIndexById.has(hoveredIdRef.current)) {
      hoveredIdRef.current = null;
    }
  }, [topology]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = container.clientWidth || 640;
    let heightPx = container.clientHeight || 460;

    // Spring state for each branch segment so twigs bend and rebound organically
    const branchCount = topology.branches.length;
    const bendX = new Float32Array(branchCount);
    const bendY = new Float32Array(branchCount);
    const velX = new Float32Array(branchCount);
    const velY = new Float32Array(branchCount);
    const liveBranches: LiveBranchCoords[] = Array.from({ length: branchCount }, () => ({
      x0: 0,
      y0: 0,
      cx: 0,
      cy: 0,
      x1: 0,
      y1: 0,
      glow: 0,
    }));

    // Deterministic luminous stardust & blossom motes (480..640) for lush World Tree crown
    const moteRand = createPrng(hashString(`motes:${palette}:${nodes.length}:${clampedDensity.toFixed(2)}`));
    const moteCount = Math.round(clamp(480 + clampedDensity * 60, 460, 640));
    const motes = Array.from({ length: moteCount }, (_, idx) => {
      const zone = moteRand();
      let xFrac: number;
      let yFrac: number;
      if (zone < 0.78) {
        // Dense organic canopy / blossom cloud arching above and around the boughs
        const angle = -Math.PI * (0.04 + moteRand() * 0.92);
        const radial = Math.pow(moteRand(), 0.58);
        xFrac = 0.5 + Math.cos(angle) * (0.35 * radial) + (moteRand() - 0.5) * 0.04;
        yFrac = 0.455 + Math.sin(angle) * (0.33 * radial) + (moteRand() - 0.5) * 0.03;
      } else if (zone < 0.92) {
        // Outer high-altitude stardust aura framing the crown
        xFrac = 0.1 + moteRand() * 0.8;
        yFrac = 0.07 + moteRand() * 0.44;
      } else {
        // Delicate rising energy sparks around the base collar and flaring roots
        xFrac = 0.34 + moteRand() * 0.32;
        yFrac = 0.63 + moteRand() * 0.17;
      }
      const isDiamond = moteRand() < 0.14;
      const hasHalo = isDiamond || moteRand() < 0.24;
      return {
        xFrac: clamp(xFrac, 0.05, 0.95),
        yFrac: clamp(yFrac, 0.06, 0.84),
        r: isDiamond ? 0.9 + moteRand() * 0.85 : 0.45 + moteRand() * 1.15,
        speed: 0.008 + moteRand() * 0.018,
        drift: 2.5 + moteRand() * 8.5,
        phase: moteRand() * Math.PI * 2,
        twinkleFreq: 1.3 + moteRand() * 2.4,
        isDiamond,
        hasHalo,
        baseAlpha: 0.28 + moteRand() * 0.62,
        colorIndex: idx % 6,
      };
    });

    let rafId = 0;
    let lastTs = performance.now();
    let elapsedSim = 0;
    const mountStart = performance.now();

    const drawFrame = (now: number, scheduleNext: boolean): void => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const isMotionActive = !paused && !prefersReducedMotion;
      if (isMotionActive) {
        elapsedSim += dt;
      }

      const growth =
        prefersReducedMotion || paused
          ? 1
          : Math.max(0.08, easeOutCubic((now - mountStart) / 1100));
      const swayTime = prefersReducedMotion ? 0 : elapsedSim;

      // Update smoothed pointer spring
      const ptr = pointerRef.current;
      const prevPtrX = ptr.x;
      const prevPtrY = ptr.y;
      if (ptr.strength < 0.01 && ptr.targetActive > 0.5) {
        ptr.x = ptr.targetX;
        ptr.y = ptr.targetY;
      } else {
        const ptrLerp = 1 - Math.exp(-16 * dt);
        ptr.x += (ptr.targetX - ptr.x) * ptrLerp;
        ptr.y += (ptr.targetY - ptr.y) * ptrLerp;
      }
      ptr.vx = clamp((ptr.x - prevPtrX) / dt, -900, 900);
      ptr.vy = clamp((ptr.y - prevPtrY) / dt, -900, 900);
      const strLerp = 1 - Math.exp(-(ptr.targetActive > 0.5 ? 14 : 6) * dt);
      ptr.strength += (ptr.targetActive - ptr.strength) * strLerp;

      // Identify active branch chain from hovered or selected story node
      const focusNodeId = hoveredIdRef.current ?? selectedIdRef.current;
      const focusedAnchorIdx =
        focusNodeId !== null ? topology.nodeIndexById.get(focusNodeId) : undefined;
      const activeBranchSet = new Set<number>();
      if (focusedAnchorIdx !== undefined) {
        const anchor = topology.nodeAnchors[focusedAnchorIdx];
        if (anchor) {
          for (const bIdx of anchor.branchChain) {
            activeBranchSet.add(bIdx);
          }
        }
      }

      // 1. Matte obsidian radial background
      ctx.fillStyle = paletteSpec.bg;
      ctx.fillRect(0, 0, width, heightPx);

      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        heightPx * 0.42,
        width * 0.04,
        width * 0.5,
        heightPx * 0.48,
        Math.max(width, heightPx) * 0.64
      );
      bgGrad.addColorStop(0, paletteSpec.bgInner);
      bgGrad.addColorStop(1, paletteSpec.bg);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, heightPx);

      const cxCenter = width * 0.5;
      const cyCrown = heightPx * 0.34;
      const minDim = Math.min(width, heightPx);

      // 1b. Atmospheric nebula curtains / arctic mist / silver smoke behind the canopy
      if (paletteSpec.nebulaClouds.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const baseNebulaAlpha =
          paletteSpec.mode === 'aurora'
            ? 0.25
            : paletteSpec.mode === 'frost'
              ? 0.22
              : paletteSpec.mode === 'monochrome'
                ? 0.16
                : 0.18;
        const nebulaAlpha = clamp(
          baseNebulaAlpha * clampedGlow * (0.38 + 0.62 * growth),
          0,
          0.44
        );

        for (const cloud of paletteSpec.nebulaClouds) {
          const driftX = Math.sin(swayTime * 0.2 + cloud.phase) * width * 0.02;
          const driftY = Math.cos(swayTime * 0.16 + cloud.phase) * heightPx * 0.015;
          const breath = 0.9 + 0.1 * Math.sin(swayTime * 0.36 + cloud.phase);
          const gx = cxCenter + cloud.dx * width + driftX;
          const gy = cyCrown + cloud.dy * heightPx + driftY;
          const gr = minDim * cloud.rx * breath;

          ctx.save();
          ctx.translate(gx, gy);
          ctx.rotate(cloud.rotation + Math.sin(swayTime * 0.12 + cloud.phase) * 0.04);
          ctx.scale(1, cloud.ryRatio);
          const nGrad = ctx.createRadialGradient(0, 0, gr * 0.05, 0, 0, gr);
          nGrad.addColorStop(0, hexToRgba(cloud.color, nebulaAlpha * cloud.weight));
          nGrad.addColorStop(
            0.46,
            hexToRgba(cloud.color, nebulaAlpha * cloud.weight * 0.38)
          );
          nGrad.addColorStop(1, hexToRgba(cloud.color, 0));
          ctx.fillStyle = nGrad;
          ctx.beginPath();
          ctx.arc(0, 0, gr, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }

      // 2. Subtle telemetry hairline grid & concentric canopy arcs
      ctx.save();
      ctx.strokeStyle = paletteSpec.gridLine;
      ctx.lineWidth = 1;

      for (const vx of [0.18, 0.34, 0.5, 0.66, 0.82]) {
        const px = Math.round(width * vx) + 0.5;
        ctx.beginPath();
        ctx.moveTo(px, 16);
        ctx.lineTo(px, heightPx - 14);
        ctx.stroke();
      }
      for (const hy of [0.15, 0.5, 0.72, 0.82]) {
        const py = Math.round(heightPx * hy) + 0.5;
        ctx.beginPath();
        ctx.moveTo(18, py);
        ctx.lineTo(width - 18, py);
        ctx.stroke();
      }

      for (const rMul of [0.22, 0.36]) {
        ctx.beginPath();
        ctx.arc(cxCenter, cyCrown, minDim * rMul, Math.PI * 1.06, Math.PI * 1.94);
        ctx.stroke();
      }

      ctx.strokeStyle = paletteSpec.gridTick;
      for (const vx of [0.18, 0.5, 0.82]) {
        for (const hy of [0.15, 0.72, 0.82]) {
          const tx = Math.round(width * vx) + 0.5;
          const ty = Math.round(heightPx * hy) + 0.5;
          ctx.beginPath();
          ctx.moveTo(tx - 3.5, ty);
          ctx.lineTo(tx + 3.5, ty);
          ctx.moveTo(tx, ty - 3.5);
          ctx.lineTo(tx, ty + 3.5);
          ctx.stroke();
        }
      }

      ctx.fillStyle = paletteSpec.label;
      ctx.font = '500 10px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillText('КРОНА · ВЕТВИ · КОРНИ', 20, 14);

      ctx.textAlign = 'right';
      ctx.fillText(`СИТУАЦИИ ${nodes.length} · СВЯЗИ ${edges.length}`, width - 20, 14);
      ctx.restore();

      // 3. Clean floor concentric wave ripples + multi-pass additive bloom trunk + base energy collar
      const trunkGrow = clamp(growth / 0.36, 0, 1);
      const trunkBaseY = heightPx * 0.745;
      const trunkTopY = heightPx * (0.745 - 0.22 * trunkGrow);

      {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const ringCenterY = trunkBaseY + heightPx * 0.022;
        const maxRingRx = Math.min(width * 0.4, minDim * 0.56);
        const ringAspect = 0.22;
        const ringCount = 6;

        let basePtrBoost = 0;
        if (ptr.strength > 0.01) {
          const distBase = Math.hypot(ptr.x - cxCenter, (ptr.y - ringCenterY) / ringAspect);
          if (distBase < maxRingRx * 1.1) {
            basePtrBoost = (1 - distBase / (maxRingRx * 1.1)) * ptr.strength;
          }
        }

        // Luminous ground pool beneath the World Tree trunk collar
        ctx.save();
        ctx.translate(cxCenter, ringCenterY);
        ctx.scale(1, ringAspect * 1.12);
        const poolR = maxRingRx * 0.65;
        const poolGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, poolR);
        poolGrad.addColorStop(
          0,
          hexToRgba(paletteSpec.coreHot, clamp(0.32 * clampedGlow * trunkGrow, 0, 0.52))
        );
        poolGrad.addColorStop(
          0.35,
          hexToRgba(paletteSpec.collarColor, clamp(0.2 * clampedGlow * trunkGrow, 0, 0.38))
        );
        poolGrad.addColorStop(1, hexToRgba(paletteSpec.haloOuter, 0));
        ctx.fillStyle = poolGrad;
        ctx.beginPath();
        ctx.arc(0, 0, poolR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Subtle static structural ripple guides so floor geometry reads cleanly at t=0
        for (const frac of [0.36, 0.64, 0.92]) {
          const sRx = maxRingRx * frac * trunkGrow;
          if (sRx < 8) continue;
          ctx.beginPath();
          ctx.ellipse(cxCenter, ringCenterY, sRx, sRx * ringAspect, 0, 0, Math.PI * 2);
          ctx.strokeStyle = hexToRgba(
            paletteSpec.rippleColors[1] ?? paletteSpec.ringAccent,
            clamp(0.11 * clampedGlow * trunkGrow, 0, 0.22)
          );
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }

        // Concentric expanding circular wave ripples (perspective ellipse)
        for (let rIdx = 0; rIdx < ringCount; rIdx += 1) {
          const phase = (swayTime * 0.14 + rIdx / ringCount) % 1;
          const easeR = 0.11 + 0.89 * phase;
          const rx = maxRingRx * easeR * trunkGrow;
          const ry = rx * ringAspect;
          if (rx < 6) continue;

          const envelope = Math.sin(phase * Math.PI);
          const ringAlpha = clamp(
            envelope * (0.36 + basePtrBoost * 0.24) * clampedGlow * trunkGrow,
            0,
            0.78
          );
          const ringColor =
            paletteSpec.rippleColors[rIdx % paletteSpec.rippleColors.length];

          // Soft outer glow halo of wave ring
          ctx.beginPath();
          ctx.ellipse(cxCenter, ringCenterY, rx, ry, 0, 0, Math.PI * 2);
          ctx.strokeStyle = hexToRgba(ringColor, ringAlpha * 0.34);
          ctx.lineWidth = 3.2;
          ctx.stroke();

          // Crisp luminous wave crest
          ctx.beginPath();
          ctx.ellipse(cxCenter, ringCenterY, rx, ry, 0, 0, Math.PI * 2);
          ctx.strokeStyle = hexToRgba(
            rIdx % 2 === 0 ? paletteSpec.coreHot : ringColor,
            ringAlpha * 0.86
          );
          ctx.lineWidth = 1.05;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Gentle trunk sway + subtle pointer lean
      let trunkPointerLean = 0;
      if (ptr.strength > 0.01) {
        const trunkDist = Math.hypot(ptr.x - cxCenter, ptr.y - heightPx * 0.59);
        const trunkRadius = minDim * 0.28;
        if (trunkDist < trunkRadius) {
          const falloff = Math.pow(1 - trunkDist / trunkRadius, 2) * ptr.strength;
          const dirX = cxCenter - ptr.x >= 0 ? 1 : -1;
          trunkPointerLean = dirX * falloff * 5;
        }
      }
      const swayTop =
        (Math.sin(swayTime * 0.65) * 2.0 + trunkPointerLean) * trunkGrow;

      const trunkWidthBase = Math.max(12, Math.min(23, width * 0.025));
      const trunkWidthTop = Math.max(5.5, trunkWidthBase * 0.46);
      const hasFocusedNode = focusedAnchorIdx !== undefined;

      // Subtle base structural silhouette under additive bloom for crisp definition
      ctx.save();
      traceTrunkPath(
        ctx,
        cxCenter,
        trunkBaseY,
        trunkTopY,
        heightPx,
        swayTop,
        trunkWidthBase,
        trunkWidthTop
      );
      const trunkGrad = ctx.createLinearGradient(
        cxCenter - trunkWidthBase,
        trunkTopY,
        cxCenter + trunkWidthBase,
        trunkBaseY
      );
      trunkGrad.addColorStop(0, paletteSpec.trunkEdge);
      trunkGrad.addColorStop(0.5, paletteSpec.trunkCore);
      trunkGrad.addColorStop(1, paletteSpec.trunkEdge);
      ctx.fillStyle = trunkGrad;
      ctx.fill();

      // Multi-pass additive bloom trunk (outer halo -> saturated mid -> blazing white hot core)
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      // Vertical trunk aura column
      const trunkMidY = (trunkBaseY + trunkTopY) * 0.5;
      const trunkAuraR = Math.max(trunkBaseY - trunkTopY, trunkWidthBase * 4.5);
      const colGrad = ctx.createRadialGradient(
        cxCenter + swayTop * 0.4,
        trunkMidY,
        trunkWidthTop * 0.6,
        cxCenter + swayTop * 0.4,
        trunkMidY,
        trunkAuraR * 0.68
      );
      colGrad.addColorStop(
        0,
        hexToRgba(paletteSpec.haloAccent, clamp(0.28 * clampedGlow * trunkGrow, 0, 0.48))
      );
      colGrad.addColorStop(
        0.5,
        hexToRgba(paletteSpec.haloOuter, clamp(0.14 * clampedGlow * trunkGrow, 0, 0.28))
      );
      colGrad.addColorStop(1, hexToRgba(paletteSpec.haloOuter, 0));
      ctx.fillStyle = colGrad;
      ctx.beginPath();
      ctx.arc(cxCenter + swayTop * 0.4, trunkMidY, trunkAuraR * 0.68, 0, Math.PI * 2);
      ctx.fill();

      // Pass 1: Wide soft outer halo
      traceTrunkPath(
        ctx,
        cxCenter,
        trunkBaseY,
        trunkTopY,
        heightPx,
        swayTop,
        trunkWidthBase,
        trunkWidthTop
      );
      ctx.strokeStyle = hexToRgba(
        paletteSpec.haloOuter,
        clamp(0.24 * clampedGlow * trunkGrow, 0, 0.5)
      );
      ctx.lineWidth = trunkWidthBase * 1.45;
      ctx.stroke();

      // Pass 2: Saturated mid glow
      traceTrunkPath(
        ctx,
        cxCenter,
        trunkBaseY,
        trunkTopY,
        heightPx,
        swayTop,
        trunkWidthBase * 0.88,
        trunkWidthTop * 0.9
      );
      const midBloomGrad = ctx.createLinearGradient(cxCenter, trunkBaseY, cxCenter, trunkTopY);
      midBloomGrad.addColorStop(
        0,
        hexToRgba(paletteSpec.haloAccent, clamp(0.62 * clampedGlow * trunkGrow, 0, 0.92))
      );
      midBloomGrad.addColorStop(
        1,
        hexToRgba(paletteSpec.haloOuter, clamp(0.48 * clampedGlow * trunkGrow, 0, 0.82))
      );
      ctx.fillStyle = midBloomGrad;
      ctx.fill();
      ctx.strokeStyle = hexToRgba(
        paletteSpec.haloAccent,
        clamp(0.36 * clampedGlow * trunkGrow, 0, 0.72)
      );
      ctx.lineWidth = trunkWidthBase * 0.42;
      ctx.stroke();

      // Pass 3: Blazing pure-white hot core
      traceTrunkPath(
        ctx,
        cxCenter,
        trunkBaseY,
        trunkTopY,
        heightPx,
        swayTop,
        trunkWidthBase * 0.52,
        trunkWidthTop * 0.64
      );
      ctx.fillStyle = hexToRgba(
        paletteSpec.coreHot,
        clamp(0.92 * clampedGlow * trunkGrow, 0, 0.98)
      );
      ctx.fill();

      // Luminous upward internal energy veins & particles inside trunk
      for (const vein of topology.veins) {
        const vx = cxCenter + vein.xOffset * width;
        const veinColor =
          paletteSpec.mode === 'aurora' ? TONE_META[vein.tone].color : paletteSpec.haloAccent;
        const veinBoost = hasFocusedNode ? 1.45 : 1;
        ctx.beginPath();
        ctx.moveTo(vx, trunkBaseY);
        ctx.quadraticCurveTo(
          vx + vein.sway * width + swayTop * 0.45,
          trunkMidY,
          vx * 0.45 + (cxCenter + swayTop) * 0.55,
          trunkTopY
        );
        ctx.strokeStyle = hexToRgba(
          veinColor,
          clamp(0.4 * veinBoost * clampedGlow * trunkGrow, 0, 0.88)
        );
        ctx.lineWidth = hasFocusedNode ? 1.2 : 0.95;
        ctx.stroke();

        if (trunkGrow > 0.5) {
          const speedMul = hasFocusedNode ? 1.55 : 1;
          const tFlow = 1 - ((swayTime * vein.speed * speedMul + vein.phase) % 1);
          const [px, py] = quadPoint(
            vx,
            trunkBaseY,
            vx + vein.sway * width + swayTop * 0.45,
            trunkMidY,
            vx * 0.45 + (cxCenter + swayTop) * 0.55,
            trunkTopY,
            tFlow
          );
          ctx.fillStyle = hexToRgba(paletteSpec.coreHot, 0.9 * clampedGlow);
          ctx.beginPath();
          ctx.arc(px, py, 1.45, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Glowing luminous energy orb / ring collar right at the base of the trunk
      if (trunkGrow > 0.08) {
        const collarPulse = 0.92 + 0.08 * Math.sin(swayTime * 1.4);
        const collarR = trunkWidthBase * 3.1 * collarPulse * trunkGrow;
        const collarY = trunkBaseY - 1;

        const orbOuter = ctx.createRadialGradient(
          cxCenter,
          collarY,
          trunkWidthBase * 0.25,
          cxCenter,
          collarY,
          collarR
        );
        orbOuter.addColorStop(
          0,
          hexToRgba(paletteSpec.coreHot, clamp(0.88 * clampedGlow * trunkGrow, 0, 0.98))
        );
        orbOuter.addColorStop(
          0.26,
          hexToRgba(paletteSpec.collarColor, clamp(0.62 * clampedGlow * trunkGrow, 0, 0.88))
        );
        orbOuter.addColorStop(
          0.56,
          hexToRgba(paletteSpec.haloOuter, clamp(0.24 * clampedGlow * trunkGrow, 0, 0.45))
        );
        orbOuter.addColorStop(1, hexToRgba(paletteSpec.haloOuter, 0));
        ctx.fillStyle = orbOuter;
        ctx.beginPath();
        ctx.arc(cxCenter, collarY, collarR, 0, Math.PI * 2);
        ctx.fill();

        // Crisp glowing elliptical energy collar ring hugging trunk base
        const ringRx = trunkWidthBase * 1.48 * trunkGrow;
        const ringRy = trunkWidthBase * 0.44 * trunkGrow;
        ctx.beginPath();
        ctx.ellipse(cxCenter, trunkBaseY + 1, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.strokeStyle = hexToRgba(
          paletteSpec.collarColor,
          clamp(0.42 * clampedGlow * trunkGrow, 0, 0.72)
        );
        ctx.lineWidth = 3.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(cxCenter, trunkBaseY + 1, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.strokeStyle = hexToRgba(
          paletteSpec.coreHot,
          clamp(0.85 * clampedGlow * trunkGrow, 0, 0.96)
        );
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.restore();

      // 4. Flaring luminous roots + upward root-to-trunk pulses
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const root of topology.roots) {
        const segP = clamp((growth - root.startOrder) / 0.35, 0, 1);
        if (segP <= 0.01) continue;
        const rx0 = root.x0 * width;
        const ry0 = root.y0 * heightPx;
        const rcx = root.cx * width;
        const rcy = root.cy * heightPx;
        const rx1 = rx0 + (root.x1 * width - rx0) * segP;
        const ry1 = ry0 + (root.y1 * heightPx - ry0) * segP;

        const rootHaloColor =
          paletteSpec.mode === 'aurora' ? TONE_META[root.tone].color : paletteSpec.haloAccent;

        // Soft outer root halo
        ctx.beginPath();
        ctx.moveTo(rx0, ry0);
        ctx.quadraticCurveTo(rcx, rcy, rx1, ry1);
        ctx.strokeStyle = hexToRgba(
          rootHaloColor,
          clamp(0.24 * clampedGlow * segP, 0, 0.48)
        );
        ctx.lineWidth = root.width * 2.2;
        ctx.stroke();

        // Luminous mid root tendril
        ctx.beginPath();
        ctx.moveTo(rx0, ry0);
        ctx.quadraticCurveTo(rcx, rcy, rx1, ry1);
        ctx.strokeStyle = hexToRgba(
          paletteSpec.haloAccent,
          clamp(0.45 * clampedGlow * segP, 0, 0.78)
        );
        ctx.lineWidth = root.width * 0.9;
        ctx.stroke();

        // Crisp white-hot root core filament
        ctx.beginPath();
        ctx.moveTo(rx0, ry0);
        ctx.quadraticCurveTo(rcx, rcy, rx1, ry1);
        ctx.strokeStyle = hexToRgba(
          paletteSpec.coreHot,
          clamp(0.68 * clampedGlow * segP, 0, 0.92)
        );
        ctx.lineWidth = Math.max(0.65, root.width * 0.36);
        ctx.stroke();

        // Upward pulse flowing from root tip inward toward trunk collar
        if (segP > 0.75) {
          const tUp = 1 - ((swayTime * 0.38 + root.pulseOffset) % 1);
          const [px, py] = quadPoint(rx0, ry0, rcx, rcy, rx1, ry1, tUp);
          ctx.fillStyle = hexToRgba(paletteSpec.coreHot, 0.85 * clampedGlow);
          ctx.beginPath();
          ctx.arc(px, py, 1.35, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 5. Hierarchical living branches & delicate outer twigs with spring/pointer physics
      const influenceRadius = minDim * 0.23;
      const windGust = Math.sin(swayTime * 0.48) * 0.55 + Math.cos(swayTime * 0.27) * 0.45;

      for (let i = 0; i < branchCount; i += 1) {
        const br = topology.branches[i];
        const segP = clamp(
          (growth - br.startOrder) / Math.max(0.16, br.endOrder - br.startOrder),
          0,
          1
        );

        let x0: number;
        let y0: number;
        if (br.parentIndex === null) {
          x0 = br.baseX0 * width + swayTop;
          y0 = br.baseY0 * heightPx - (1 - trunkGrow) * heightPx * 0.04;
        } else {
          const parentLive = liveBranches[br.parentIndex];
          const [px, py] = quadPoint(
            parentLive.x0,
            parentLive.y0,
            parentLive.cx,
            parentLive.cy,
            parentLive.x1,
            parentLive.y1,
            br.parentT
          );
          x0 = px;
          y0 = py;
        }

        const restX1 = x0 + br.dx * width * segP;
        const restY1 = y0 + br.dy * heightPx * segP;
        const restMidX = (x0 + restX1) * 0.5;
        const restMidY = (y0 + restY1) * 0.5;

        // Multi-harmonic organic wind sway (delicacy scales with depth)
        const windAmpPx = br.swayAmp * width * segP;
        const primarySway =
          Math.sin(swayTime * br.swayFreq + br.swayPhase + windGust * 0.4) * windAmpPx;
        const secondaryTremble =
          br.depth >= 2
            ? Math.sin(swayTime * br.trembleFreq + br.tremblePhase) *
              windAmpPx *
              (0.28 + br.depth * 0.08)
            : 0;
        const swayX = primarySway + secondaryTremble;
        const swayY =
          Math.cos(swayTime * (br.swayFreq * 0.82) + br.swayPhase) * windAmpPx * 0.34;

        // Direct cursor/finger repulsion + illumination
        let targetRepelX = 0;
        let targetRepelY = 0;
        let pointerGlow = 0;
        if (ptr.strength > 0.01 && segP > 0.2) {
          const distTip = Math.hypot(restX1 - ptr.x, restY1 - ptr.y);
          const distMid = Math.hypot(restMidX - ptr.x, restMidY - ptr.y);
          const d = Math.min(distTip, distMid);
          const localR = influenceRadius * (0.85 + br.depth * 0.14);
          if (d < localR) {
            const norm = 1 - d / localR;
            const force = norm * norm * ptr.strength;
            pointerGlow = norm * ptr.strength;
            const rx = restX1 - ptr.x;
            const ry = restY1 - ptr.y;
            const rLen = Math.max(1, Math.hypot(rx, ry));
            const elasticity = 7 + br.depth * 7.5;
            targetRepelX = (rx / rLen) * force * elasticity + ptr.vx * 0.014 * force;
            targetRepelY = (ry / rLen) * force * elasticity * 0.8 + ptr.vy * 0.012 * force;
          }
        }

        // Integrate spring displacement for this branch/twig
        if (isMotionActive || ptr.strength > 0.01) {
          const stiffness = 68 + br.depth * 20;
          const damping = 8.4 - br.depth * 0.65;
          const ax = (targetRepelX - bendX[i]) * stiffness - velX[i] * damping;
          const ay = (targetRepelY - bendY[i]) * stiffness - velY[i] * damping;
          velX[i] += ax * dt;
          velY[i] += ay * dt;
          bendX[i] += velX[i] * dt;
          bendY[i] += velY[i] * dt;
        }

        const x1 = restX1 + swayX + bendX[i];
        const y1 = restY1 + swayY + bendY[i];
        const cx =
          (x0 + x1) * 0.5 + br.ctrlBiasX * width * segP + (swayX + bendX[i]) * 0.25;
        const cy =
          (y0 + y1) * 0.5 + br.ctrlBiasY * heightPx * segP + (swayY + bendY[i]) * 0.25;

        const isFocusedBranch = activeBranchSet.has(i);
        liveBranches[i].x0 = x0;
        liveBranches[i].y0 = y0;
        liveBranches[i].cx = cx;
        liveBranches[i].cy = cy;
        liveBranches[i].x1 = x1;
        liveBranches[i].y1 = y1;
        liveBranches[i].glow = Math.max(pointerGlow, isFocusedBranch ? 1 : 0);

        if (segP <= 0.01) continue;

        const toneColor = TONE_META[br.tone].color;
        const pulse = 0.74 + 0.26 * Math.sin(swayTime * 1.9 + br.pulseOffset * 6.28);
        const boost = 1 + pointerGlow * 1.1 + (isFocusedBranch ? 1.35 : 0);
        const outerColor =
          paletteSpec.mode === 'aurora' ? toneColor : paletteSpec.haloOuter;
        const midColor =
          paletteSpec.mode === 'aurora' ? toneColor : paletteSpec.haloAccent;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';

        // Pass 1: Wide soft additive outer halo
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx, cy, x1, y1);
        ctx.strokeStyle = hexToRgba(
          outerColor,
          clamp((0.18 + 0.08 * pulse) * boost * clampedGlow * segP, 0, 0.52)
        );
        ctx.lineWidth = br.width * 2.35;
        ctx.stroke();

        // Pass 2: Saturated luminous mid glow
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx, cy, x1, y1);
        ctx.strokeStyle = hexToRgba(
          midColor,
          clamp((0.46 + 0.14 * pulse) * boost * clampedGlow * segP, 0, 0.88)
        );
        ctx.lineWidth = br.width * 1.05;
        ctx.stroke();

        // Pass 3: Blazing pure-white hot core filament
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx, cy, x1, y1);
        ctx.strokeStyle = hexToRgba(
          paletteSpec.coreHot,
          clamp((0.68 + 0.2 * pulse) * boost * clampedGlow * segP, 0, 0.98)
        );
        ctx.lineWidth = Math.max(0.6, br.width * (isFocusedBranch ? 0.54 : 0.4));
        ctx.stroke();

        // Soft additive radial bloom around major branch forks
        if (br.depth <= 1 && segP > 0.72) {
          const forkR = (16 - br.depth * 3.5) * clampedGlow * segP;
          const forkGrad = ctx.createRadialGradient(x1, y1, 0, x1, y1, forkR);
          forkGrad.addColorStop(
            0,
            hexToRgba(paletteSpec.coreHot, clamp(0.28 * clampedGlow * segP, 0, 0.48))
          );
          forkGrad.addColorStop(
            0.45,
            hexToRgba(outerColor, clamp(0.14 * clampedGlow * segP, 0, 0.28))
          );
          forkGrad.addColorStop(1, hexToRgba(outerColor, 0));
          ctx.fillStyle = forkGrad;
          ctx.beginPath();
          ctx.arc(x1, y1, forkR, 0, Math.PI * 2);
          ctx.fill();
        }

        // Upward synaptic pulse flowing along branches connected to real stories
        if (segP > 0.85 && (br.hasStory || isFocusedBranch || pointerGlow > 0.2)) {
          const pulseSpeed = isFocusedBranch ? 0.95 : 0.42 + pointerGlow * 0.3;
          const tSpark = (swayTime * pulseSpeed + br.pulseOffset) % 1;
          const [sx, sy] = quadPoint(x0, y0, cx, cy, x1, y1, tSpark);
          ctx.fillStyle = hexToRgba(
            paletteSpec.coreHot,
            clamp((0.62 + pointerGlow * 0.32) * clampedGlow, 0, 0.98)
          );
          ctx.beginPath();
          ctx.arc(sx, sy, isFocusedBranch ? 1.7 : 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 5a. Fine decorative hairline sub-twigs branching softly from the canopy
      if (topology.decorativeTwigs.length > 0 && growth > 0.24) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        for (const twig of topology.decorativeTwigs) {
          const segP = clamp(
            (growth - twig.startOrder) / Math.max(0.14, twig.endOrder - twig.startOrder),
            0,
            1
          );
          if (segP <= 0.02) continue;
          const parentLive = liveBranches[twig.parentIndex];
          if (!parentLive) continue;
          const [tx0, ty0] = quadPoint(
            parentLive.x0,
            parentLive.y0,
            parentLive.cx,
            parentLive.cy,
            parentLive.x1,
            parentLive.y1,
            twig.parentT
          );
          const flutterX =
            Math.sin(swayTime * twig.swayFreq + twig.swayPhase) * twig.swayAmp * width * segP;
          const flutterY =
            Math.cos(swayTime * (twig.swayFreq * 0.8) + twig.swayPhase) *
            twig.swayAmp *
            heightPx *
            0.35 *
            segP;
          const tx1 = tx0 + twig.dx * width * segP + flutterX;
          const ty1 = ty0 + twig.dy * heightPx * segP + flutterY;
          const tcx = (tx0 + tx1) * 0.5 + twig.ctrlBiasX * width * segP;
          const tcy = (ty0 + ty1) * 0.5 + twig.ctrlBiasY * heightPx * segP;

          const parentGlow = parentLive.glow;
          const twigColor =
            paletteSpec.mode === 'aurora'
              ? TONE_META[twig.tone].color
              : paletteSpec.haloAccent;

          ctx.beginPath();
          ctx.moveTo(tx0, ty0);
          ctx.quadraticCurveTo(tcx, tcy, tx1, ty1);
          ctx.strokeStyle = hexToRgba(
            twigColor,
            clamp((0.24 + parentGlow * 0.25) * clampedGlow * segP, 0, 0.58)
          );
          ctx.lineWidth = twig.width * 1.9;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(tx0, ty0);
          ctx.quadraticCurveTo(tcx, tcy, tx1, ty1);
          ctx.strokeStyle = hexToRgba(
            paletteSpec.coreHot,
            clamp((0.44 + parentGlow * 0.32) * clampedGlow * segP, 0, 0.86)
          );
          ctx.lineWidth = twig.width;
          ctx.stroke();
        }
        ctx.restore();
      }

      // 5b. Shimmering translucent starlight & blossom dust motes (460..640)
      if (motes.length > 0 && growth > 0.22) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const moteAppear = clamp((growth - 0.22) / 0.78, 0, 1);
        const paletteMotes = paletteSpec.moteColors;
        for (const mote of motes) {
          const lift = (swayTime * mote.speed + mote.phase / (Math.PI * 2)) % 1;
          const mx =
            mote.xFrac * width +
            Math.sin(swayTime * 0.55 + mote.phase) * mote.drift;
          const my = (mote.yFrac - lift * 0.08) * heightPx;
          const twinkle =
            0.38 + 0.62 * (0.5 + 0.5 * Math.sin(swayTime * mote.twinkleFreq + mote.phase));
          const fadeEdge = 0.35 + 0.65 * Math.sin(lift * Math.PI);
          const alpha = clamp(
            mote.baseAlpha * twinkle * fadeEdge * clampedGlow * moteAppear,
            0,
            0.94
          );
          const mColor = paletteMotes[mote.colorIndex % paletteMotes.length];

          if (mote.hasHalo) {
            ctx.fillStyle = hexToRgba(mColor, alpha * 0.24);
            ctx.beginPath();
            ctx.arc(mx, my, mote.r * 2.8, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.fillStyle = hexToRgba(mColor, alpha);
          ctx.beginPath();
          ctx.arc(mx, my, mote.r, 0, Math.PI * 2);
          ctx.fill();

          if (mote.isDiamond && alpha > 0.28) {
            const arm = mote.r * 3.1;
            ctx.strokeStyle = hexToRgba(paletteSpec.coreHot, alpha * 0.72);
            ctx.lineWidth = 0.65;
            ctx.beginPath();
            ctx.moveTo(mx - arm, my);
            ctx.lineTo(mx + arm, my);
            ctx.moveTo(mx, my - arm);
            ctx.lineTo(mx, my + arm);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 6. Compute real story-node positions directly attached to their live twig tips
      const customNodeColors = nodeColorsRef.current;
      const computedNodePositions: ScreenNodePos[] = topology.nodeAnchors.map((anchor) => {
        const liveBr = liveBranches[anchor.branchIndex];
        let x: number;
        let y: number;
        if (liveBr) {
          const [tx, ty] = quadPoint(
            liveBr.x0,
            liveBr.y0,
            liveBr.cx,
            liveBr.cy,
            liveBr.x1,
            liveBr.y1,
            anchor.branchT
          );
          x = tx;
          y = ty;
        } else {
          x = width * 0.5;
          y = heightPx * 0.32;
        }
        const appear = clamp((growth - anchor.order * 0.58) / 0.42, 0, 1);
        const color = resolveNodeColor(anchor.node.id, anchor.tone, customNodeColors);
        return {
          node: anchor.node,
          tone: anchor.tone,
          branchIndex: anchor.branchIndex,
          branchChain: anchor.branchChain,
          x,
          y,
          r: anchor.radius * (0.45 + 0.55 * appear),
          color,
        };
      });

      // 7. Synaptic story-to-story connection arcs
      if (growth > 0.42 && topology.edgePairs.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const baseEdgeAlpha = clamp((growth - 0.42) / 0.58, 0, 1) * 0.17 * clampedGlow;
        for (const [ai, bi] of topology.edgePairs) {
          const a = computedNodePositions[ai];
          const b = computedNodePositions[bi];
          if (!a || !b) continue;
          const isLinkedToFocus =
            focusNodeId !== null &&
            (a.node.id === focusNodeId || b.node.id === focusNodeId);
          const mx = (a.x + b.x) * 0.5;
          const my = Math.min(a.y, b.y) - Math.abs(a.x - b.x) * 0.11;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(mx, my, b.x, b.y);
          ctx.lineWidth = isLinkedToFocus ? 1.25 : 0.8;
          ctx.strokeStyle = hexToRgba(
            a.color,
            isLinkedToFocus ? clamp(baseEdgeAlpha * 3.1, 0, 0.72) : baseEdgeAlpha
          );
          ctx.stroke();
        }
        ctx.restore();
      }

      // 8. Real story stars / buds (every luminous point is a real situation)
      ctx.save();
      screenNodesRef.current = computedNodePositions;
      for (let i = 0; i < computedNodePositions.length; i += 1) {
        const pos = computedNodePositions[i];
        const anchor = topology.nodeAnchors[i];
        const appear = clamp((growth - anchor.order * 0.58) / 0.42, 0, 1);
        if (appear <= 0.02) continue;

        const isHovered = hoveredIdRef.current === pos.node.id;
        const isSelected = selectedIdRef.current === pos.node.id;
        const branchGlow = liveBranches[pos.branchIndex]?.glow ?? 0;
        const isActive = isHovered || isSelected;
        const pulse = 0.8 + 0.2 * Math.sin(swayTime * 2.1 + anchor.phase);
        const haloScale = isActive ? 6.0 : 4.1 + branchGlow * 1.4;
        const haloR = pos.r * haloScale * clampedGlow;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const grad = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, haloR);
        grad.addColorStop(
          0,
          hexToRgba(
            pos.color,
            clamp((isActive ? 0.96 : 0.72 + branchGlow * 0.24) * pulse * appear, 0, 1)
          )
        );
        grad.addColorStop(0.45, hexToRgba(pos.color, (0.24 + branchGlow * 0.14) * appear));
        grad.addColorStop(1, hexToRgba(pos.color, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, haloR, 0, Math.PI * 2);
        ctx.fill();

        // Delicate 4-point star sparkle glint on story stars
        const glintArm = pos.r * (isActive ? 3.2 : 2.1) * pulse * appear;
        ctx.strokeStyle = hexToRgba(paletteSpec.coreHot, (isActive ? 0.82 : 0.46) * appear);
        ctx.lineWidth = isActive ? 1.0 : 0.7;
        ctx.beginPath();
        ctx.moveTo(pos.x - glintArm, pos.y);
        ctx.lineTo(pos.x + glintArm, pos.y);
        ctx.moveTo(pos.x, pos.y - glintArm);
        ctx.lineTo(pos.x, pos.y + glintArm);
        ctx.stroke();
        ctx.restore();

        // Tinted core ring
        ctx.fillStyle = hexToRgba(pos.color, 0.94 * appear);
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, pos.r * (isActive ? 1.32 : 0.95), 0, Math.PI * 2);
        ctx.fill();

        // Crisp luminous seed center
        ctx.fillStyle = hexToRgba(paletteSpec.tip, 0.98 * appear);
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, pos.r * (isActive ? 0.72 : 0.5), 0, Math.PI * 2);
        ctx.fill();

        if (isActive) {
          ctx.strokeStyle = hexToRgba(pos.color, 0.92);
          ctx.lineWidth = 1.35;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, pos.r * 2.35, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();

      if (scheduleNext && isMotionActive) {
        rafId = window.requestAnimationFrame((ts) => drawFrame(ts, true));
      } else if (scheduleNext) {
        rafId = 0;
      }
    };

    const resizeCanvas = (): void => {
      width = Math.max(240, container.clientWidth || 640);
      heightPx = Math.max(240, container.clientHeight || 460);
      sizeRef.current = { width, height: heightPx };
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(heightPx * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${heightPx}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFrame(performance.now(), false);
    };

    resizeCanvas();

    const scheduleSingleRender = (): void => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame((ts) => {
        rafId = 0;
        drawFrame(ts, false);
      });
    };

    renderOnceRef.current = () => {
      if (paused || prefersReducedMotion) {
        scheduleSingleRender();
      }
    };

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            resizeCanvas();
          })
        : null;
    observer?.observe(container);

    // Continuous loop when active (initial frame was already drawn synchronously in resizeCanvas)
    if (!paused && !prefersReducedMotion) {
      rafId = window.requestAnimationFrame((ts) => drawFrame(ts, true));
    }

    return () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      renderOnceRef.current = null;
      observer?.disconnect();
    };
  }, [topology, paletteSpec, palette, clampedDensity, clampedGlow, paused, nodes.length, edges.length]);

  const getLocalCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  const findHitNode = (px: number, py: number, hitPadding: number): ScreenNodePos | null => {
    let best: ScreenNodePos | null = null;
    let bestDist = hitPadding + 8;
    for (const item of screenNodesRef.current) {
      const dist = Math.hypot(item.x - px, item.y - py);
      const hitRadius = Math.max(hitPadding, item.r * 3.4);
      if (dist <= hitRadius && dist < bestDist) {
        best = item;
        bestDist = dist;
      }
    }
    return best;
  };

  const updatePointerTarget = (clientX: number, clientY: number, isTouch: boolean): void => {
    const local = getLocalCoords(clientX, clientY);
    if (!local) return;

    pointerRef.current.targetX = local.x;
    pointerRef.current.targetY = local.y;
    pointerRef.current.targetActive = 1;

    const hit = findHitNode(local.x, local.y, isTouch ? 22 : 16);
    if (hit) {
      if (hoveredIdRef.current !== hit.node.id) {
        hoveredIdRef.current = hit.node.id;
        setActiveCard({
          node: hit.node,
          tone: hit.tone,
          x: hit.x,
          y: hit.y,
          color: hit.color,
          pinned: selectedIdRef.current === hit.node.id,
        });
      }
    } else if (hoveredIdRef.current !== null) {
      hoveredIdRef.current = null;
      syncCardToSelected();
    }

    renderOnceRef.current?.();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    updatePointerTarget(e.clientX, e.clientY, e.pointerType === 'touch');
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    updatePointerTarget(e.clientX, e.clientY, e.pointerType === 'touch');
  };

  const syncCardToSelected = (): void => {
    if (selectedIdRef.current !== null) {
      const selectedPos = screenNodesRef.current.find(
        (item) => item.node.id === selectedIdRef.current
      );
      if (selectedPos) {
        setActiveCard({
          node: selectedPos.node,
          tone: selectedPos.tone,
          x: selectedPos.x,
          y: selectedPos.y,
          color: selectedPos.color,
          pinned: true,
        });
        return;
      }
    }
    setActiveCard(null);
  };

  const handlePointerLeave = (): void => {
    pointerRef.current.targetActive = 0;
    hoveredIdRef.current = null;
    syncCardToSelected();
    renderOnceRef.current?.();
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>): void => {
    const touch = e.touches[0];
    if (!touch) return;
    updatePointerTarget(touch.clientX, touch.clientY, true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>): void => {
    const touch = e.touches[0];
    if (!touch) return;
    updatePointerTarget(touch.clientX, touch.clientY, true);
  };

  const handleTouchEnd = (): void => {
    pointerRef.current.targetActive = 0;
    hoveredIdRef.current = null;
    syncCardToSelected();
    renderOnceRef.current?.();
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>): void => {
    const local = getLocalCoords(e.clientX, e.clientY);
    if (!local) return;
    const hit = findHitNode(local.x, local.y, 20);
    if (hit) {
      selectedIdRef.current = hit.node.id;
      setActiveCard({
        node: hit.node,
        tone: hit.tone,
        x: hit.x,
        y: hit.y,
        color: hit.color,
        pinned: true,
      });
      onSelectNode?.(hit.node.id);
    } else if (selectedIdRef.current !== null) {
      selectedIdRef.current = null;
      if (hoveredIdRef.current === null) {
        setActiveCard(null);
      }
    }
    renderOnceRef.current?.();
  };

  const containerWidth = sizeRef.current.width;
  const containerHeight = sizeRef.current.height;
  const cardWidth = Math.min(264, Math.max(196, containerWidth - 28));
  const cardLeft = activeCard
    ? clamp(
        activeCard.x + 14 > containerWidth - cardWidth - 12
          ? activeCard.x - cardWidth - 14
          : activeCard.x + 14,
        12,
        Math.max(12, containerWidth - cardWidth - 12)
      )
    : 12;
  const cardTop = activeCard
    ? clamp(activeCard.y - 54, 14, Math.max(14, containerHeight - 132))
    : 14;

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        height: typeof height === 'number' ? `${height}px` : height,
        overflow: 'hidden',
        borderRadius: 14,
        backgroundColor: paletteSpec.bg,
        userSelect: 'none',
      }}
    >
      <canvas
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onPointerLeave={handlePointerLeave}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onClick={handleClick}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          cursor: activeCard ? 'pointer' : 'default',
        }}
      />

      {activeCard && (
        <div
          style={{
            position: 'absolute',
            left: cardLeft,
            top: cardTop,
            width: cardWidth,
            pointerEvents: 'none',
            background: 'rgba(10, 10, 14, 0.92)',
            border: `1px solid ${hexToRgba(activeCard.color, 0.45)}`,
            boxShadow: `0 10px 30px rgba(0, 0, 0, 0.72), 0 0 18px ${hexToRgba(
              activeCard.color,
              0.16
            )}`,
            borderRadius: 10,
            padding: '9px 12px',
            backdropFilter: 'blur(10px)',
            zIndex: 10,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 4,
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 10,
                fontWeight: 600,
                letterSpacing: '0.03em',
                color: activeCard.color,
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  backgroundColor: activeCard.color,
                  boxShadow: `0 0 8px ${activeCard.color}`,
                }}
              />
              {TONE_META[activeCard.tone].label}
            </span>
            {activeCard.node.dateLabel && (
              <span
                style={{
                  fontSize: 10,
                  color: 'rgba(245, 245, 247, 0.48)',
                  fontFamily:
                    '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
                  whiteSpace: 'nowrap',
                }}
              >
                {activeCard.node.dateLabel}
              </span>
            )}
          </div>

          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: '#F5F5F7',
              lineHeight: 1.32,
            }}
          >
            {activeCard.node.title}
          </div>

          {activeCard.node.story && (
            <div
              style={{
                marginTop: 4,
                fontSize: 11.5,
                color: 'rgba(235, 237, 242, 0.74)',
                lineHeight: 1.38,
                display: '-webkit-box',
                WebkitLineClamp: 3,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {activeCard.node.story}
            </div>
          )}
        </div>
      )}

      <div
        style={{
          position: 'absolute',
          left: 16,
          bottom: 10,
          right: 16,
          pointerEvents: 'none',
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          zIndex: 5,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '4px 10px',
            fontSize: 10.5,
            lineHeight: 1.3,
            color: 'rgba(245, 245, 247, 0.72)',
          }}
        >
          {(
            [
              ['positive', 'Хороший момент'],
              ['hard', 'Трудный момент'],
              ['insight', 'Озарение'],
              ['neutral', 'Событие'],
            ] as const
          ).map(([toneKey, label], idx) => (
            <span
              key={toneKey}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              {idx > 0 && (
                <span style={{ color: 'rgba(245, 245, 247, 0.3)', marginRight: 3 }}>·</span>
              )}
              <span
                style={{
                  width: 5.5,
                  height: 5.5,
                  borderRadius: '50%',
                  backgroundColor: TONE_META[toneKey].color,
                  boxShadow: `0 0 6px ${hexToRgba(TONE_META[toneKey].color, 0.6)}`,
                }}
              />
              <span>{label}</span>
            </span>
          ))}
        </div>
        <div
          style={{
            fontSize: 9.5,
            color: 'rgba(245, 245, 247, 0.42)',
            lineHeight: 1.25,
          }}
        >
          Каждая точка — живая ситуация, а не декор
        </div>
      </div>
    </div>
  );
};

export default SoloLivingTree;
