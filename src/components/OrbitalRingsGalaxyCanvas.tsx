import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type RingsGalaxyMode = 'rings' | 'web' | 'vortex' | 'timeline';

export interface RingsGalaxyNode {
  id: string;
  title: string;
  group?: string;
  color?: string;
  story?: string;
}

export interface OrbitalRingsGalaxyProps {
  mode?: RingsGalaxyMode;
  nodes?: RingsGalaxyNode[];
  paused?: boolean;
  density?: number;
  glow?: number;
  accentHex?: string;
  className?: string;
  height?: number | string;
  onSelectNode?: (nodeId: string) => void;
  interactive?: boolean;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface ProjectedPoint {
  sx: number;
  sy: number;
  sz: number;
  depthScale: number;
}

interface BgStar {
  nx: number;
  ny: number;
  size: number;
  alpha: number;
  phase: number;
  speed: number;
}

interface SmokeLayer {
  nx: number;
  ny: number;
  scaleX: number;
  scaleY: number;
  angle: number;
  alpha: number;
  driftX: number;
  driftY: number;
  rotSpeed: number;
  phase: number;
  variant: 0 | 1;
}

interface RingDef {
  radiusNorm: number;
  tiltX: number;
  tiltZ: number;
  speed: number;
  alpha: number;
}

interface RingBead {
  ringIndex: number;
  angle0: number;
  speedMult: number;
  size: number;
  alpha: number;
  phase: number;
  featured?: boolean;
  node?: RingsGalaxyNode;
}

interface DustParticle {
  band: 0 | 1;
  radiusNorm: number;
  zOffset: number;
  angle0: number;
  speed: number;
  size: number;
  alpha: number;
  phase: number;
  tiltX: number;
  tiltZ: number;
}

interface GeodesicEdge {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
}

interface WebNode {
  x: number;
  y: number;
  z: number;
  size: number;
  alpha: number;
  phase: number;
  shell: number;
  node?: RingsGalaxyNode;
}

interface WebEdge {
  a: number;
  b: number;
  alpha: number;
}

interface WebTriangle {
  a: number;
  b: number;
  c: number;
  alpha: number;
}

interface WebOrbitArc {
  radiusNorm: number;
  tiltX: number;
  tiltY: number;
  tiltZ: number;
  speed: number;
  dotCount: number;
  alpha: number;
}

interface CometDef {
  tiltX: number;
  tiltY: number;
  tiltZ: number;
  radiusNorm: number;
  eccentricity: number;
  speed: number;
  phase: number;
  tailLen: number;
  headSize: number;
}

interface VortexParticle {
  kind: 'spiral' | 'jet';
  arm: number;
  t0: number;
  speed: number;
  jitterR: number;
  jitterA: number;
  size: number;
  alpha: number;
  phase: number;
  node?: RingsGalaxyNode;
}

interface ArchedBead {
  trailIndex: 0 | 1;
  t: number;
  size: number;
  alpha: number;
  phase: number;
  node?: RingsGalaxyNode;
}

interface UpperOrb {
  nx: number;
  ny: number;
  radius: number;
  alpha: number;
  phase: number;
}

interface TimelineSpark {
  dx: number;
  dy: number;
  size: number;
  phase: number;
}

interface TimelineItem {
  laneIndex: number;
  xNorm: number;
  yJitter: number;
  size: number;
  phase: number;
  rgb: Rgb;
  sparks: TimelineSpark[];
  node: RingsGalaxyNode;
}

interface HitTarget {
  node: RingsGalaxyNode;
  sx: number;
  sy: number;
  sz: number;
  radius: number;
  rgb: Rgb;
}

interface TooltipState {
  id: string;
  title: string;
  story?: string;
  group?: string;
  accentCss: string;
}

interface CanvasSprites {
  whiteGlow: HTMLCanvasElement;
  smokeA: HTMLCanvasElement;
  smokeB: HTMLCanvasElement;
  jewelCache: Map<string, HTMLCanvasElement>;
}

const DEFAULT_ACCENT_HEX = '#f4f5f8';
const DEFAULT_LANES = ['Мысли', 'Привычки', 'Сон', 'Отношения', 'Работа', 'Отдых'] as const;
const TIMELINE_MONTHS = ['Авг', 'Сен', 'Окт', 'Ноя', 'Дек'] as const;

const BOKEH_PALETTE: readonly Rgb[] = [
  { r: 96, g: 224, b: 248 },  // electric cyan
  { r: 178, g: 156, b: 252 }, // luminous lavender
  { r: 248, g: 196, b: 108 }, // warm amber gold
  { r: 244, g: 128, b: 174 }, // neon rose
  { r: 112, g: 236, b: 178 }, // emerald mint
  { r: 234, g: 240, b: 252 }, // silver starlight
];

const DEFAULT_NODES: readonly RingsGalaxyNode[] = [
  { id: 'n-1', group: 'Мысли', title: 'Ясность утра', story: 'Тихие 15 минут до экрана задают ровный ритм всему дню.' },
  { id: 'n-2', group: 'Мысли', title: 'Точка фокуса', story: 'Одна главная задача вместо десяти открытых вкладок.' },
  { id: 'n-3', group: 'Мысли', title: 'Внутренний диалог', story: 'Заметить тревожную мысль и перевести её в конкретный шаг.' },
  { id: 'n-4', group: 'Привычки', title: 'Вода и воздух', story: 'Стакан воды и короткая разминка каждые два часа.' },
  { id: 'n-5', group: 'Привычки', title: 'Цифровой закат', story: 'Тёплый свет и без ленты новостей за час до сна.' },
  { id: 'n-6', group: 'Привычки', title: 'Вечерняя заметка', story: 'Три короткие строчки о том, что сегодня получилось.' },
  { id: 'n-7', group: 'Сон', title: 'Глубокая фаза', story: 'Прохлада в комнате сделала пробуждение заметно легче.' },
  { id: 'n-8', group: 'Сон', title: 'Ровный подъём', story: 'Стабильный час подъёма выровнял энергию к полудню.' },
  { id: 'n-9', group: 'Сон', title: 'Дневная пауза', story: '20 минут закрытых глаз вернули концентрацию.' },
  { id: 'n-10', group: 'Отношения', title: 'Честный разговор', story: 'Спокойно озвученные границы убрали накопившееся напряжение.' },
  { id: 'n-11', group: 'Отношения', title: 'Тёплый звонок', story: 'Короткий созвон без повода поддержал сильнее переписок.' },
  { id: 'n-12', group: 'Отношения', title: 'Совместная прогулка', story: 'Час пешком вдвоём без телефонов в руках.' },
  { id: 'n-13', group: 'Работа', title: 'Глубокий слот', story: 'Полтора часа тишины сдвинули проект с мёртвой точки.' },
  { id: 'n-14', group: 'Работа', title: 'Чистая архитектура', story: 'Упростил сложный модуль до трёх понятных функций.' },
  { id: 'n-15', group: 'Работа', title: 'Спокойный темп', story: 'Отказ от лишнего созвона сохранил ресурс на релиз.' },
  { id: 'n-16', group: 'Отдых', title: 'Ночное небо', story: 'Прогулка под звёздами перезагрузила голову лучше отпуска.' },
  { id: 'n-17', group: 'Отдых', title: 'Тёплый чай', story: 'Пауза с музыкой без слов в конце насыщенной недели.' },
  { id: 'n-18', group: 'Отдых', title: 'Тишина в парке', story: 'Шум листвы и ни одного уведомления за весь вечер.' },
];

// 9 concentric inclined orbital rings spanning out to the full viewport width
const RING_DEFINITIONS: readonly RingDef[] = [
  { radiusNorm: 0.13, tiltX: 0.055, tiltZ: -0.045, speed: 0.27, alpha: 0.34 },
  { radiusNorm: 0.215, tiltX: -0.04, tiltZ: 0.055, speed: 0.22, alpha: 0.32 },
  { radiusNorm: 0.31, tiltX: 0.048, tiltZ: 0.036, speed: 0.175, alpha: 0.30 },
  { radiusNorm: 0.42, tiltX: -0.055, tiltZ: -0.048, speed: 0.142, alpha: 0.28 },
  { radiusNorm: 0.535, tiltX: 0.032, tiltZ: -0.052, speed: 0.115, alpha: 0.27 },
  { radiusNorm: 0.65, tiltX: -0.028, tiltZ: 0.042, speed: 0.092, alpha: 0.25 },
  { radiusNorm: 0.76, tiltX: 0.046, tiltZ: 0.028, speed: 0.074, alpha: 0.23 },
  { radiusNorm: 0.875, tiltX: -0.038, tiltZ: -0.032, speed: 0.058, alpha: 0.21 },
  { radiusNorm: 0.99, tiltX: 0.026, tiltZ: 0.038, speed: 0.045, alpha: 0.19 },
];

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function hexToRgb(hex: string | undefined, fallback: Rgb): Rgb {
  if (!hex) return fallback;
  const cleaned = hex.trim().replace(/^#/, '');
  if (cleaned.length === 3) {
    const r = Number.parseInt(cleaned[0] + cleaned[0], 16);
    const g = Number.parseInt(cleaned[1] + cleaned[1], 16);
    const b = Number.parseInt(cleaned[2] + cleaned[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return { r, g, b };
    }
  }
  if (cleaned.length === 6) {
    const r = Number.parseInt(cleaned.slice(0, 2), 16);
    const g = Number.parseInt(cleaned.slice(2, 4), 16);
    const b = Number.parseInt(cleaned.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return { r, g, b };
    }
  }
  return fallback;
}

function rgba(rgb: Rgb, alpha: number): string {
  const a = clamp(alpha, 0, 1);
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${a.toFixed(4)})`;
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = clamp(t, 0, 1);
  return {
    r: Math.round(a.r + (b.r - a.r) * k),
    g: Math.round(a.g + (b.g - a.g) * k),
    b: Math.round(a.b + (b.b - a.b) * k),
  };
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rotate3D(
  x: number,
  y: number,
  z: number,
  rotX: number,
  rotY: number,
  rotZ: number,
): { x: number; y: number; z: number } {
  const cz = Math.cos(rotZ);
  const sz = Math.sin(rotZ);
  const x1 = x * cz - y * sz;
  const y1 = x * sz + y * cz;
  const z1 = z;

  const cy = Math.cos(rotY);
  const sy = Math.sin(rotY);
  const x2 = x1 * cy + z1 * sy;
  const y2 = y1;
  const z2 = -x1 * sy + z1 * cy;

  const cx = Math.cos(rotX);
  const sx = Math.sin(rotX);
  const x3 = x2;
  const y3 = y2 * cx - z2 * sx;
  const z3 = y2 * sx + z2 * cx;

  return { x: x3, y: y3, z: z3 };
}

function project3D(
  x: number,
  y: number,
  z: number,
  rotX: number,
  rotY: number,
  rotZ: number,
  cx: number,
  cy: number,
  fov: number,
): ProjectedPoint {
  const r = rotate3D(x, y, z, rotX, rotY, rotZ);
  const denom = Math.max(120, fov + r.z);
  const depthScale = fov / denom;
  return {
    sx: cx + r.x * depthScale,
    sy: cy + r.y * depthScale,
    sz: r.z,
    depthScale,
  };
}

function createValueNoise2D(seed: number, gridSize: number): (u: number, v: number) => number {
  const rand = mulberry32(seed);
  const grid = new Float32Array(gridSize * gridSize);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = rand();
  }
  return (u: number, v: number) => {
    const x = ((u % 1) + 1) % 1 * gridSize;
    const y = ((v % 1) + 1) % 1 * gridSize;
    const x0 = Math.floor(x) % gridSize;
    const y0 = Math.floor(y) % gridSize;
    const x1 = (x0 + 1) % gridSize;
    const y1 = (y0 + 1) % gridSize;
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const n00 = grid[y0 * gridSize + x0];
    const n10 = grid[y0 * gridSize + x1];
    const n01 = grid[y1 * gridSize + x0];
    const n11 = grid[y1 * gridSize + x1];
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  };
}

function buildSmokeTexture(seed: number): HTMLCanvasElement {
  const size = 256;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return off;

  const n1 = createValueNoise2D(seed, 5);
  const n2 = createValueNoise2D(seed + 131, 10);
  const n3 = createValueNoise2D(seed + 409, 20);
  const n4 = createValueNoise2D(seed + 911, 36);
  const img = octx.createImageData(size, size);
  const data = img.data;

  for (let py = 0; py < size; py++) {
    const ny = py / size;
    const dy = ny * 2 - 1;
    for (let px = 0; px < size; px++) {
      const nx = px / size;
      const dx = nx * 2 - 1;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const radialMask = clamp(1 - dist, 0, 1);
      const falloff = radialMask * radialMask * (3 - 2 * radialMask);

      // Domain-warped fBM for billowing smoke wisps
      const warpX = n2(nx + 0.17, ny + 0.41) * 0.16;
      const warpY = n2(nx + 0.63, ny + 0.22) * 0.16;
      const fbm =
        n1(nx + warpX, ny + warpY) * 0.48 +
        n2(nx * 1.4 + warpX, ny * 1.4 + warpY) * 0.28 +
        n3(nx * 1.8 - warpY, ny * 1.8 + warpX) * 0.16 +
        n4(nx * 2.2, ny * 2.2) * 0.08;

      const wisp = clamp((fbm - 0.34) * 1.85, 0, 1);
      const alpha = Math.round(falloff * wisp * 255);
      const shade = Math.round(168 + wisp * 62);
      const idx = (py * size + px) * 4;
      data[idx] = shade - 4;
      data[idx + 1] = shade;
      data[idx + 2] = Math.min(255, shade + 10);
      data[idx + 3] = alpha;
    }
  }
  octx.putImageData(img, 0, 0);
  return off;
}

function buildWhiteGlowSprite(): HTMLCanvasElement {
  const size = 64;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return off;

  const c = size * 0.5;
  const grad = octx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.11, 'rgba(255, 255, 255, 0.94)');
  grad.addColorStop(0.24, 'rgba(232, 238, 248, 0.52)');
  grad.addColorStop(0.48, 'rgba(210, 220, 238, 0.15)');
  grad.addColorStop(0.78, 'rgba(195, 208, 230, 0.035)');
  grad.addColorStop(1, 'rgba(195, 208, 230, 0)');
  octx.fillStyle = grad;
  octx.fillRect(0, 0, size, size);
  return off;
}

function getJewelSprite(sprites: CanvasSprites, rgb: Rgb): HTMLCanvasElement {
  const key = `${rgb.r},${rgb.g},${rgb.b}`;
  const cached = sprites.jewelCache.get(key);
  if (cached) return cached;

  const size = 56;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (octx) {
    const c = size * 0.5;
    const halo = octx.createRadialGradient(c, c, 0, c, c, c);
    halo.addColorStop(0, 'rgba(255, 255, 255, 1)');
    halo.addColorStop(0.16, rgba(mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.45), 0.95));
    halo.addColorStop(0.32, rgba(rgb, 0.62));
    halo.addColorStop(0.6, rgba(rgb, 0.16));
    halo.addColorStop(1, rgba(rgb, 0));
    octx.fillStyle = halo;
    octx.fillRect(0, 0, size, size);
  }
  sprites.jewelCache.set(key, off);
  return off;
}

function buildGeodesicSphereEdges(): GeodesicEdge[] {
  const t = (1 + Math.sqrt(5)) / 2;
  const rawVerts: Array<[number, number, number]> = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ];
  const normalize = (v: [number, number, number]): [number, number, number] => {
    const len = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / len, v[1] / len, v[2] / len];
  };
  const verts = rawVerts.map(normalize);
  const faces: Array<[number, number, number]> = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];

  const midpointCache = new Map<string, number>();
  const getMid = (i1: number, i2: number): number => {
    const a = Math.min(i1, i2);
    const b = Math.max(i1, i2);
    const key = `${a}_${b}`;
    const existing = midpointCache.get(key);
    if (existing !== undefined) return existing;
    const v1 = verts[a];
    const v2 = verts[b];
    const mid = normalize([(v1[0] + v2[0]) * 0.5, (v1[1] + v2[1]) * 0.5, (v1[2] + v2[2]) * 0.5]);
    const idx = verts.length;
    verts.push(mid);
    midpointCache.set(key, idx);
    return idx;
  };

  // Subdivide once into frequency-2 geodesic sphere
  const subFaces: Array<[number, number, number]> = [];
  for (const [i0, i1, i2] of faces) {
    const m01 = getMid(i0, i1);
    const m12 = getMid(i1, i2);
    const m20 = getMid(i2, i0);
    subFaces.push([i0, m01, m20], [i1, m12, m01], [i2, m20, m12], [m01, m12, m20]);
  }

  const seenEdges = new Set<string>();
  const edges: GeodesicEdge[] = [];
  const addEdge = (a: number, b: number) => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = `${lo}_${hi}`;
    if (seenEdges.has(key)) return;
    seenEdges.add(key);
    const va = verts[lo];
    const vb = verts[hi];
    edges.push({ ax: va[0], ay: va[1], az: va[2], bx: vb[0], by: vb[1], bz: vb[2] });
  };

  for (const [a, b, c] of subFaces) {
    addEdge(a, b);
    addEdge(b, c);
    addEdge(c, a);
  }
  return edges;
}

const GEODESIC_UNIT_EDGES = buildGeodesicSphereEdges();

function drawSpriteBead(
  ctx: CanvasRenderingContext2D,
  sprites: CanvasSprites | null,
  x: number,
  y: number,
  coreRadius: number,
  haloRadius: number,
  rgb: Rgb,
  alpha: number,
  glowMult: number,
  useWhiteSprite = true,
): void {
  const effectiveHalo = haloRadius * glowMult;
  if (sprites && effectiveHalo > 1.2) {
    const sprite = useWhiteSprite ? sprites.whiteGlow : getJewelSprite(sprites, rgb);
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(
      sprite,
      x - effectiveHalo,
      y - effectiveHalo,
      effectiveHalo * 2,
      effectiveHalo * 2,
    );
    ctx.restore();
  } else if (effectiveHalo > 0.6) {
    const grad = ctx.createRadialGradient(x, y, 0, x, y, effectiveHalo);
    grad.addColorStop(0, rgba({ r: 255, g: 255, b: 255 }, alpha * 0.95));
    grad.addColorStop(0.25, rgba(rgb, alpha * 0.55));
    grad.addColorStop(0.6, rgba(rgb, alpha * 0.14));
    grad.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, effectiveHalo, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = rgba({ r: 255, g: 255, b: 255 }, clamp(alpha * 1.18, 0, 1));
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.55, coreRadius), 0, Math.PI * 2);
  ctx.fill();
}

function drawLaserFilament(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rgb: Rgb,
  alpha: number,
  width: number,
): void {
  const grad = ctx.createLinearGradient(x1, y1, x2, y2);
  grad.addColorStop(0, rgba({ r: 255, g: 255, b: 255 }, alpha));
  grad.addColorStop(0.5, rgba(rgb, alpha * 0.72));
  grad.addColorStop(1, rgba({ r: 255, g: 255, b: 255 }, alpha * 0.92));
  ctx.strokeStyle = grad;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function evalCubicBezier(
  p0x: number,
  p0y: number,
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
  p3x: number,
  p3y: number,
  t: number,
): { x: number; y: number } {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0x + 3 * uu * t * p1x + 3 * u * tt * p2x + ttt * p3x,
    y: uuu * p0y + 3 * uu * t * p1y + 3 * u * tt * p2y + ttt * p3y,
  };
}

export const OrbitalRingsGalaxyCanvas: React.FC<OrbitalRingsGalaxyProps> = ({
  mode = 'rings',
  nodes,
  paused = false,
  density = 1,
  glow = 1,
  accentHex = DEFAULT_ACCENT_HEX,
  className = '',
  height = 480,
  onSelectNode,
  interactive = true,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tooltipElRef = useRef<HTMLDivElement | null>(null);
  const spritesRef = useRef<CanvasSprites | null>(null);

  const safeDensity = clamp(density, 0.4, 1.5);
  const safeGlow = clamp(glow, 0.3, 1.5);
  const baseAccent = useMemo(
    () => hexToRgb(accentHex, { r: 244, g: 245, b: 248 }),
    [accentHex],
  );
  const activeNodes = useMemo<readonly RingsGalaxyNode[]>(
    () => (nodes && nodes.length > 0 ? nodes : DEFAULT_NODES),
    [nodes],
  );

  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  const effectivePaused = paused || reducedMotion;

  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  // Mutable animation & interaction state kept in refs to avoid per-frame React renders
  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 800,
    height: 480,
    dpr: 1,
  });
  const timeRef = useRef<number>(0);
  const lastFrameMsRef = useRef<number>(0);
  const rafRef = useRef<number>(0);

  const pointerRef = useRef<{
    x: number;
    y: number;
    inside: boolean;
    dragging: boolean;
    dragStartX: number;
    dragStartY: number;
    dragMoved: boolean;
    dragTiltX: number;
    dragTiltY: number;
    targetX: number;
    targetY: number;
    smoothX: number;
    smoothY: number;
  }>({
    x: 0,
    y: 0,
    inside: false,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragMoved: false,
    dragTiltX: 0,
    dragTiltY: 0,
    targetX: 0,
    targetY: 0,
    smoothX: 0,
    smoothY: 0,
  });

  const hoveredIdRef = useRef<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const hitTargetsRef = useRef<HitTarget[]>([]);
  const tooltipPosRef = useRef<{ x: number; y: number } | null>(null);

  const ensureSprites = useCallback((): CanvasSprites | null => {
    if (typeof document === 'undefined') return null;
    if (!spritesRef.current) {
      spritesRef.current = {
        whiteGlow: buildWhiteGlowSprite(),
        smokeA: buildSmokeTexture(1941),
        smokeB: buildSmokeTexture(5817),
        jewelCache: new Map<string, HTMLCanvasElement>(),
      };
    }
    return spritesRef.current;
  }, []);

  // Build deterministic scene geometries whenever density / nodes change
  const sceneData = useMemo(() => {
    const rand = mulberry32(42197 + Math.round(safeDensity * 1000) + activeNodes.length * 37);

    // Distant starfield
    const bgCount = Math.round(180 * safeDensity);
    const bgStars: BgStar[] = [];
    for (let i = 0; i < bgCount; i++) {
      bgStars.push({
        nx: rand(),
        ny: rand(),
        size: 0.4 + rand() * 0.95,
        alpha: 0.14 + rand() * 0.52,
        phase: rand() * Math.PI * 2,
        speed: 0.55 + rand() * 1.5,
      });
    }

    // Layered atmospheric smoke wisps for rings mode
    const smokeLayers: SmokeLayer[] = [
      { nx: 0.24, ny: 0.24, scaleX: 0.72, scaleY: 0.48, angle: -0.35, alpha: 0.19, driftX: 0.025, driftY: 0.015, rotSpeed: 0.012, phase: 0.2, variant: 0 },
      { nx: 0.76, ny: 0.28, scaleX: 0.78, scaleY: 0.52, angle: 0.42, alpha: 0.21, driftX: -0.022, driftY: 0.018, rotSpeed: -0.01, phase: 1.7, variant: 1 },
      { nx: 0.50, ny: 0.54, scaleX: 0.92, scaleY: 0.46, angle: -0.08, alpha: 0.15, driftX: 0.018, driftY: -0.012, rotSpeed: 0.008, phase: 3.1, variant: 0 },
      { nx: 0.22, ny: 0.74, scaleX: 0.68, scaleY: 0.42, angle: 0.28, alpha: 0.17, driftX: -0.02, driftY: -0.016, rotSpeed: -0.014, phase: 4.5, variant: 1 },
      { nx: 0.78, ny: 0.72, scaleX: 0.74, scaleY: 0.44, angle: -0.26, alpha: 0.18, driftX: 0.022, driftY: 0.014, rotSpeed: 0.011, phase: 5.4, variant: 0 },
      { nx: 0.54, ny: 0.36, scaleX: 0.62, scaleY: 0.36, angle: 0.15, alpha: 0.13, driftX: -0.014, driftY: 0.02, rotSpeed: -0.009, phase: 2.4, variant: 1 },
    ];

    // Rings mode: 220-300 luminous star beads distributed across 9 concentric rings
    const ringBeads: RingBead[] = [];
    const perRingBase = [11, 15, 19, 23, 27, 31, 35, 39, 44]; // 244 beads before node additions
    for (let rIdx = 0; rIdx < RING_DEFINITIONS.length; rIdx++) {
      const count = Math.max(7, Math.round(perRingBase[rIdx] * safeDensity));
      for (let j = 0; j < count; j++) {
        ringBeads.push({
          ringIndex: rIdx,
          angle0: (j / count) * Math.PI * 2 + (rand() - 0.5) * 0.14,
          speedMult: 0.94 + rand() * 0.12,
          size: 1.05 + rand() * 1.45,
          alpha: 0.66 + rand() * 0.34,
          phase: rand() * Math.PI * 2,
          featured: rIdx >= 2 && rIdx <= 6 && j % Math.max(5, Math.floor(count / 2)) === 1,
        });
      }
    }

    // Bind interactive nodes evenly across rings 1..7
    activeNodes.forEach((node, idx) => {
      const targetIndex = (idx * 11 + 7) % ringBeads.length;
      const bead = ringBeads[targetIndex];
      if (!bead.node) {
        bead.node = node;
        bead.size = Math.max(bead.size, 2.25);
        bead.alpha = 0.98;
      } else {
        const ringIdx = 1 + (idx % (RING_DEFINITIONS.length - 2));
        ringBeads.push({
          ringIndex: ringIdx,
          angle0: (idx / Math.max(1, activeNodes.length)) * Math.PI * 2,
          speedMult: 1,
          size: 2.35,
          alpha: 0.98,
          phase: rand() * Math.PI * 2,
          node,
        });
      }
    });

    // Dense shimmering outer asteroid / star-dust belt (1,400+ micro-particles in 2 broad tilted orbital bands)
    const dustCount = Math.round(1500 * safeDensity);
    const dustParticles: DustParticle[] = [];
    for (let i = 0; i < dustCount; i++) {
      const band: 0 | 1 = i < dustCount * 0.42 ? 0 : 1;
      const baseRing = band === 0 ? RING_DEFINITIONS[4] : RING_DEFINITIONS[7];
      const radiusSpread = band === 0 ? 0.068 : 0.088;
      const centerNorm = band === 0 ? 0.525 : 0.905;
      dustParticles.push({
        band,
        radiusNorm: centerNorm + (rand() - 0.5) * radiusSpread * 2,
        zOffset: (rand() - 0.5) * (band === 0 ? 0.028 : 0.036),
        angle0: rand() * Math.PI * 2,
        speed: baseRing.speed * (0.84 + rand() * 0.34),
        size: 0.55 + Math.pow(rand(), 1.6) * 1.15,
        alpha: 0.22 + rand() * 0.58,
        phase: rand() * Math.PI * 2,
        tiltX: baseRing.tiltX + (rand() - 0.5) * 0.025,
        tiltZ: baseRing.tiltZ + (rand() - 0.5) * 0.025,
      });
    }

    // Web mode: ~110-140 3D nodes in concentric geodesic shells + edges + translucent triangles
    const webNodeCount = Math.max(72, Math.round(128 * safeDensity));
    const webNodes: WebNode[] = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < webNodeCount; i++) {
      const shell = i < webNodeCount * 0.26 ? 0 : i < webNodeCount * 0.66 ? 1 : 2;
      const shellRadius = shell === 0 ? 0.34 + rand() * 0.16 : shell === 1 ? 0.55 + rand() * 0.22 : 0.8 + rand() * 0.24;
      const yBase = 1 - (i / Math.max(1, webNodeCount - 1)) * 2;
      const rSlice = Math.sqrt(Math.max(0, 1 - yBase * yBase));
      const theta = goldenAngle * i + (rand() - 0.5) * 0.32;
      webNodes.push({
        x: Math.cos(theta) * rSlice * shellRadius,
        y: yBase * shellRadius * 0.88,
        z: Math.sin(theta) * rSlice * shellRadius,
        size: 0.95 + rand() * 1.3,
        alpha: 0.54 + rand() * 0.42,
        phase: rand() * Math.PI * 2,
        shell,
        node: i < activeNodes.length ? activeNodes[i] : undefined,
      });
    }

    const adj: number[][] = Array.from({ length: webNodes.length }, () => []);
    const webEdges: WebEdge[] = [];
    const edgeSet = new Set<string>();
    for (let i = 0; i < webNodes.length; i++) {
      const a = webNodes[i];
      const candidates: Array<{ idx: number; d2: number }> = [];
      for (let j = 0; j < webNodes.length; j++) {
        if (i === j) continue;
        const b = webNodes[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dz = a.z - b.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 0.36) {
          candidates.push({ idx: j, d2 });
        }
      }
      candidates.sort((u, v) => u.d2 - v.d2);
      const maxLinks = Math.min(4, candidates.length);
      for (let k = 0; k < maxLinks; k++) {
        const j = candidates[k].idx;
        const lo = Math.min(i, j);
        const hi = Math.max(i, j);
        const key = `${lo}_${hi}`;
        if (!edgeSet.has(key)) {
          edgeSet.add(key);
          adj[lo].push(hi);
          adj[hi].push(lo);
          webEdges.push({
            a: lo,
            b: hi,
            alpha: clamp(1 - Math.sqrt(candidates[k].d2) / 0.62, 0.14, 0.68),
          });
        }
      }
    }

    // Extract geodesic triangle sheen faces
    const webTriangles: WebTriangle[] = [];
    const triSet = new Set<string>();
    for (let i = 0; i < webNodes.length && webTriangles.length < 220; i++) {
      const neighbors = adj[i];
      for (let u = 0; u < neighbors.length; u++) {
        const j = neighbors[u];
        if (j <= i) continue;
        for (let v = u + 1; v < neighbors.length; v++) {
          const k = neighbors[v];
          if (k <= j) continue;
          const lo = Math.min(j, k);
          const hi = Math.max(j, k);
          if (edgeSet.has(`${lo}_${hi}`)) {
            const key = `${i}_${j}_${k}`;
            if (!triSet.has(key)) {
              triSet.add(key);
              webTriangles.push({
                a: i,
                b: j,
                c: k,
                alpha: 0.015 + rand() * 0.018,
              });
            }
          }
        }
      }
    }

    // 4 delicate concentric dotted orbital arcs
    const webOrbitArcs: WebOrbitArc[] = [
      { radiusNorm: 0.48, tiltX: 0.65, tiltY: 0.25, tiltZ: -0.35, speed: 0.12, dotCount: 54, alpha: 0.34 },
      { radiusNorm: 0.72, tiltX: -0.52, tiltY: 0.48, tiltZ: 0.28, speed: -0.09, dotCount: 72, alpha: 0.30 },
      { radiusNorm: 0.94, tiltX: 0.36, tiltY: -0.58, tiltZ: 0.45, speed: 0.065, dotCount: 88, alpha: 0.28 },
      { radiusNorm: 1.08, tiltX: -0.24, tiltY: -0.22, tiltZ: -0.62, speed: -0.05, dotCount: 96, alpha: 0.24 },
    ];

    // 8 smoothly orbiting bright tailed comets
    const comets: CometDef[] = [];
    for (let i = 0; i < 8; i++) {
      comets.push({
        tiltX: (rand() - 0.5) * 1.75,
        tiltY: (rand() - 0.5) * 1.35,
        tiltZ: (rand() - 0.5) * 1.5,
        radiusNorm: 0.52 + (i % 4) * 0.14 + rand() * 0.08,
        eccentricity: 0.76 + rand() * 0.2,
        speed: (0.38 + rand() * 0.34) * (i % 2 === 0 ? 1 : -1),
        phase: (i / 8) * Math.PI * 2 + rand() * 0.4,
        tailLen: 0.95 + rand() * 0.55,
        headSize: 2.0 + rand() * 0.85,
      });
    }

    // Vortex mode: ~2,600 ultra-fine crisp white dust dots (spiral vortex + sideways core jet)
    const vortexTotal = Math.round(2600 * safeDensity);
    const vortexParticles: VortexParticle[] = [];
    const spiralQuota = Math.round(vortexTotal * 0.82);
    for (let i = 0; i < vortexTotal; i++) {
      const isSpiral = i < spiralQuota;
      vortexParticles.push({
        kind: isSpiral ? 'spiral' : 'jet',
        arm: i % 6,
        t0: rand(),
        speed: isSpiral ? 0.05 + rand() * 0.035 : 0.11 + rand() * 0.07,
        jitterR: (rand() - 0.5) * (isSpiral ? 0.1 : 0.14),
        jitterA: (rand() - 0.5) * (isSpiral ? 0.44 : 0.26),
        size: 0.55 + Math.pow(rand(), 2.2) * 1.25,
        alpha: 0.2 + rand() * 0.74,
        phase: rand() * Math.PI * 2,
      });
    }

    // 2 dramatic sweeping arched trails of softly-haloed pearl-white dots
    const archedBeads: ArchedBead[] = [];
    const trailCounts: readonly [number, number] = [
      Math.max(18, Math.round(28 * safeDensity)),
      Math.max(12, Math.round(18 * safeDensity)),
    ];
    for (let tIdx = 0; tIdx < 2; tIdx++) {
      const count = trailCounts[tIdx];
      for (let i = 0; i < count; i++) {
        const u = (i + 0.5) / count;
        const sizeRamp = tIdx === 0 ? 1.15 + Math.pow(u, 1.55) * 3.1 : 1.0 + Math.sin(u * Math.PI) * 1.65;
        archedBeads.push({
          trailIndex: tIdx as 0 | 1,
          t: u,
          size: sizeRamp,
          alpha: tIdx === 0 ? 0.34 + Math.pow(u, 0.9) * 0.64 : 0.4 + Math.sin(u * Math.PI) * 0.52,
          phase: rand() * Math.PI * 2,
        });
      }
    }

    // Bind interactive nodes across the primary arched trail & prominent vortex points
    activeNodes.forEach((node, idx) => {
      if (idx < archedBeads.length) {
        archedBeads[idx].node = node;
      } else {
        const vIdx = (idx * 37) % vortexParticles.length;
        vortexParticles[vIdx].node = node;
        vortexParticles[vIdx].size = 2.2;
      }
    });

    // Graceful arc of 7 larger softly-haloed floating star orbs along the upper background edge
    const upperOrbs: UpperOrb[] = [];
    const orbCount = 7;
    for (let i = 0; i < orbCount; i++) {
      const u = i / (orbCount - 1);
      upperOrbs.push({
        nx: 0.08 + u * 0.84,
        ny: 0.11 - Math.sin(u * Math.PI) * 0.045,
        radius: 3.4 + Math.sin(u * Math.PI) * 1.1 + (i % 2) * 0.35,
        alpha: 0.72 + Math.sin(u * Math.PI) * 0.24,
        phase: rand() * Math.PI * 2,
      });
    }

    // Timeline mode: 5-7 horizontal lanes with jewel-like bead clusters
    const customGroups: string[] = [];
    for (const node of activeNodes) {
      if (node.group && !customGroups.includes(node.group)) {
        customGroups.push(node.group);
      }
    }
    const lanes = customGroups.length > 0 ? customGroups : [...DEFAULT_LANES];
    const laneBuckets = new Map<number, RingsGalaxyNode[]>();
    activeNodes.forEach((node, idx) => {
      const laneIndex = node.group
        ? Math.max(0, lanes.indexOf(node.group))
        : idx % lanes.length;
      const bucket = laneBuckets.get(laneIndex) ?? [];
      bucket.push(node);
      laneBuckets.set(laneIndex, bucket);
    });

    const timelineItems: TimelineItem[] = [];
    laneBuckets.forEach((bucket, laneIndex) => {
      const len = bucket.length;
      bucket.forEach((node, posIdx) => {
        const baseX = len === 1 ? 0.5 : 0.09 + (posIdx / (len - 1)) * 0.82;
        const xNorm = clamp(baseX + (rand() - 0.5) * 0.05, 0.05, 0.95);
        const fallbackRgb = BOKEH_PALETTE[laneIndex % BOKEH_PALETTE.length];
        const sparks: TimelineSpark[] = [];
        const sparkCount = 2 + Math.floor(rand() * 3);
        for (let s = 0; s < sparkCount; s++) {
          const ang = rand() * Math.PI * 2;
          const dist = 5 + rand() * 8.5;
          sparks.push({
            dx: Math.cos(ang) * dist,
            dy: Math.sin(ang) * dist * 0.55,
            size: 0.7 + rand() * 1.1,
            phase: rand() * Math.PI * 2,
          });
        }
        timelineItems.push({
          laneIndex,
          xNorm,
          yJitter: (rand() - 0.5) * 3.5,
          size: 2.3 + rand() * 1.1,
          phase: rand() * Math.PI * 2,
          rgb: node.color ? hexToRgb(node.color, fallbackRgb) : fallbackRgb,
          sparks,
          node,
        });
      });
    });

    return {
      bgStars,
      smokeLayers,
      ringBeads,
      dustParticles,
      webNodes,
      webEdges,
      webTriangles,
      webOrbitArcs,
      comets,
      vortexParticles,
      archedBeads,
      upperOrbs,
      lanes,
      timelineItems,
    };
  }, [activeNodes, safeDensity]);

  const syncTooltipOverlay = useCallback(
    (activeId: string | null, hitTargets: HitTarget[], width: number, heightPx: number) => {
      if (!activeId) {
        tooltipPosRef.current = null;
        setTooltip((prev) => (prev ? null : prev));
        return;
      }
      const match = hitTargets.find((h) => h.node.id === activeId);
      if (!match) {
        tooltipPosRef.current = null;
        setTooltip((prev) => (prev ? null : prev));
        return;
      }
      const accentCss = rgba(match.rgb, 0.9);
      setTooltip((prev) =>
        prev && prev.id === match.node.id
          ? prev
          : {
              id: match.node.id,
              title: match.node.title,
              story: match.node.story,
              group: match.node.group,
              accentCss,
            },
      );
      const padX = 14;
      const padY = 14;
      const estW = 228;
      const estH = match.node.story ? 76 : 40;
      const tx =
        match.sx + 16 + estW > width - padX
          ? Math.max(padX, match.sx - estW - 14)
          : Math.max(padX, match.sx + 14);
      const ty =
        match.sy - estH - 12 < padY
          ? Math.min(heightPx - estH - padY, match.sy + 14)
          : Math.max(padY, match.sy - estH - 10);
      tooltipPosRef.current = { x: tx, y: ty };
      if (tooltipElRef.current) {
        tooltipElRef.current.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
      }
    },
    [],
  );

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height: h, dpr } = sizeRef.current;
    if (width <= 0 || h <= 0) return;

    const sprites = ensureSprites();

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Smooth tilt inertia
    const ptr = pointerRef.current;
    if (interactive) {
      const hoverTiltX = ptr.inside ? ((ptr.y - h * 0.5) / Math.max(1, h)) * 0.34 : 0;
      const hoverTiltY = ptr.inside ? ((ptr.x - width * 0.5) / Math.max(1, width)) * 0.40 : 0;
      ptr.targetX = ptr.dragTiltX + hoverTiltX;
      ptr.targetY = ptr.dragTiltY + hoverTiltY;
    } else {
      ptr.targetX = 0;
      ptr.targetY = 0;
    }
    ptr.smoothX += (ptr.targetX - ptr.smoothX) * 0.1;
    ptr.smoothY += (ptr.targetY - ptr.smoothY) * 0.1;

    const t = timeRef.current;
    const cx = width * 0.5;
    const cy = h * 0.5;
    const minDim = Math.min(width, h);
    const fov = Math.max(width, h) * 1.48;
    const hitTargets: HitTarget[] = [];
    const activeId = hoveredIdRef.current ?? selectedIdRef.current;

    // 1. Background fill
    ctx.fillStyle = mode === 'vortex' ? '#000000' : '#030305';
    ctx.fillRect(0, 0, width, h);

    if (mode === 'rings') {
      // Subtle distant stars
      for (const s of sceneData.bgStars) {
        const twinkle = 0.65 + 0.35 * Math.sin(t * s.speed + s.phase);
        ctx.fillStyle = rgba(baseAccent, s.alpha * twinkle * 0.68);
        ctx.fillRect(s.nx * width, s.ny * h, s.size, s.size);
      }

      // Rich billowing dark silver-grey atmospheric smoke/nebula clouds behind the rings
      if (sprites) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (const layer of sceneData.smokeLayers) {
          const smokeTex = layer.variant === 0 ? sprites.smokeA : sprites.smokeB;
          const dx = Math.sin(t * 0.12 + layer.phase) * layer.driftX * width;
          const dy = Math.cos(t * 0.09 + layer.phase) * layer.driftY * h;
          const drawW = Math.max(width, h) * layer.scaleX;
          const drawH = Math.max(width, h) * layer.scaleY;

          ctx.save();
          ctx.translate(layer.nx * width + dx, layer.ny * h + dy);
          ctx.rotate(layer.angle + t * layer.rotSpeed);
          ctx.globalAlpha = clamp(layer.alpha * (0.72 + 0.28 * safeGlow), 0, 0.42);
          ctx.drawImage(smokeTex, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
          ctx.restore();
        }
        ctx.restore();
      }

      // Edge-to-edge sweeping concentric saucer perspective (~94-112% viewport width)
      const galaxyR = Math.max(width * 0.535, minDim * 0.56);
      const discCy = h * 0.52;
      const baseTiltX = 1.155 + ptr.smoothX;
      const baseTiltY = -0.055 + ptr.smoothY;
      const baseTiltZ = -0.09;

      // Draw 9 concentric tilted orbital ring hairlines
      const segments = 108;
      for (let rIdx = 0; rIdx < RING_DEFINITIONS.length; rIdx++) {
        const ring = RING_DEFINITIONS[rIdx];
        const rx = galaxyR * ring.radiusNorm;
        const ry = rx * 0.94;
        ctx.lineWidth = rIdx === 4 || rIdx === 7 ? 0.9 : 0.68;
        for (let seg = 0; seg < segments; seg++) {
          const a0 = (seg / segments) * Math.PI * 2;
          const a1 = ((seg + 1) / segments) * Math.PI * 2;
          const r0 = rotate3D(Math.cos(a0) * rx, Math.sin(a0) * ry, 0, ring.tiltX, 0, ring.tiltZ);
          const r1 = rotate3D(Math.cos(a1) * rx, Math.sin(a1) * ry, 0, ring.tiltX, 0, ring.tiltZ);
          const p0 = project3D(r0.x, r0.y, r0.z, baseTiltX, baseTiltY, baseTiltZ, cx, discCy, fov);
          const p1 = project3D(r1.x, r1.y, r1.z, baseTiltX, baseTiltY, baseTiltZ, cx, discCy, fov);

          const depthFactor = clamp(0.68 - (p0.sz + p1.sz) / (galaxyR * 2.2), 0.2, 1.15);
          ctx.strokeStyle = rgba(baseAccent, ring.alpha * depthFactor);
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.lineTo(p1.sx, p1.sy);
          ctx.stroke();
        }
      }

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Dense shimmering asteroid / star-dust belts (1,500+ micro-particles in 2 broad tilted orbital bands)
      for (const d of sceneData.dustParticles) {
        const r = galaxyR * d.radiusNorm;
        const angle = d.angle0 + t * d.speed;
        const local = rotate3D(
          Math.cos(angle) * r,
          Math.sin(angle) * r * 0.94,
          d.zOffset * galaxyR,
          d.tiltX,
          0,
          d.tiltZ,
        );
        const p = project3D(local.x, local.y, local.z, baseTiltX, baseTiltY, baseTiltZ, cx, discCy, fov);
        if (p.sx < -8 || p.sx > width + 8 || p.sy < -8 || p.sy > h + 8) continue;

        const shimmer = 0.5 + 0.5 * Math.sin(t * 2.2 + d.phase);
        const depthAlpha = clamp(0.86 - p.sz / (galaxyR * 1.9), 0.2, 1.12);
        const dotSize = d.size * p.depthScale;
        ctx.fillStyle = rgba(baseAccent, d.alpha * shimmer * depthAlpha * (0.72 + 0.28 * safeGlow));
        ctx.fillRect(p.sx, p.sy, dotSize, dotSize);
      }

      // Luminous geodesic wireframe core sphere + bright inner core aura
      const coreCenter = project3D(0, 0, 0, baseTiltX, baseTiltY, baseTiltZ, cx, discCy, fov);
      const coreRadius = clamp(minDim * 0.048, 16, 28);
      const coreHalo = coreRadius * (3.5 * safeGlow);
      const coreGrad = ctx.createRadialGradient(
        coreCenter.sx,
        coreCenter.sy,
        0,
        coreCenter.sx,
        coreCenter.sy,
        coreHalo,
      );
      coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
      coreGrad.addColorStop(0.18, rgba(baseAccent, 0.55));
      coreGrad.addColorStop(0.48, rgba(baseAccent, 0.16));
      coreGrad.addColorStop(1, rgba(baseAccent, 0));
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(coreCenter.sx, coreCenter.sy, coreHalo, 0, Math.PI * 2);
      ctx.fill();

      const sphereSpinY = t * 0.36 + ptr.smoothY;
      const sphereSpinX = 0.26 + ptr.smoothX * 0.85;
      ctx.lineWidth = 0.72;
      for (const edge of GEODESIC_UNIT_EDGES) {
        const p0 = project3D(
          edge.ax * coreRadius,
          edge.ay * coreRadius,
          edge.az * coreRadius,
          sphereSpinX,
          sphereSpinY,
          0.12,
          coreCenter.sx,
          coreCenter.sy,
          fov,
        );
        const p1 = project3D(
          edge.bx * coreRadius,
          edge.by * coreRadius,
          edge.bz * coreRadius,
          sphereSpinX,
          sphereSpinY,
          0.12,
          coreCenter.sx,
          coreCenter.sy,
          fov,
        );
        const avgZ = (p0.sz + p1.sz) * 0.5;
        const edgeAlpha = avgZ < 0 ? 0.76 : 0.22;
        ctx.strokeStyle = rgba({ r: 255, g: 255, b: 255 }, edgeAlpha);
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.stroke();
      }

      // Orbiting luminous star beads & interactive targets
      const projectedBeads: Array<{
        sx: number;
        sy: number;
        sz: number;
        featured?: boolean;
        node?: RingsGalaxyNode;
        rgb: Rgb;
      }> = [];
      for (const bead of sceneData.ringBeads) {
        const ring = RING_DEFINITIONS[bead.ringIndex];
        const rx = galaxyR * ring.radiusNorm;
        const angle = bead.angle0 + t * ring.speed * bead.speedMult;
        const local = rotate3D(
          Math.cos(angle) * rx,
          Math.sin(angle) * rx * 0.94,
          0,
          ring.tiltX,
          0,
          ring.tiltZ,
        );
        const p = project3D(local.x, local.y, local.z, baseTiltX, baseTiltY, baseTiltZ, cx, discCy, fov);
        if (p.sx < -24 || p.sx > width + 24 || p.sy < -24 || p.sy > h + 24) continue;

        const twinkle = 0.78 + 0.22 * Math.sin(t * 2.3 + bead.phase);
        const depthAlpha = clamp(0.98 - p.sz / (galaxyR * 2.1), 0.34, 1.15);
        const beadRgb = bead.node?.color ? hexToRgb(bead.node.color, baseAccent) : baseAccent;
        const isFocused = bead.node && activeId === bead.node.id;
        const radius = bead.size * p.depthScale * (isFocused ? 1.5 : 1);
        const useWhiteSprite = !bead.node?.color;

        drawSpriteBead(
          ctx,
          sprites,
          p.sx,
          p.sy,
          radius,
          radius * (bead.node ? 4.8 : 3.6),
          beadRgb,
          bead.alpha * twinkle * depthAlpha,
          safeGlow,
          useWhiteSprite,
        );

        projectedBeads.push({
          sx: p.sx,
          sy: p.sy,
          sz: p.sz,
          featured: bead.featured,
          node: bead.node,
          rgb: beadRgb,
        });

        if (bead.node) {
          hitTargets.push({
            node: bead.node,
            sx: p.sx,
            sy: p.sy,
            sz: p.sz,
            radius: Math.max(12, radius * 4.5),
            rgb: beadRgb,
          });
        }
      }

      // Delicate ambient laser filament rays from featured front beads back to core & neighbors (like v4 18.9s)
      const anchor =
        (activeId && hitTargets.find((hTarget) => hTarget.node.id === activeId)) ||
        projectedBeads.find((b) => b.featured && b.sz < 0 && b.sx > width * 0.16 && b.sx < width * 0.84) ||
        projectedBeads.find((b) => b.node);

      if (anchor) {
        const isInteractiveFocus = Boolean(activeId && 'node' in anchor && anchor.node?.id === activeId);
        const rayAlpha = isInteractiveFocus ? 0.85 : 0.32 + 0.1 * Math.sin(t * 1.4);
        drawLaserFilament(
          ctx,
          anchor.sx,
          anchor.sy,
          coreCenter.sx,
          coreCenter.sy,
          { r: 255, g: 255, b: 255 },
          rayAlpha,
          isInteractiveFocus ? 1.15 : 0.72,
        );

        const neighbors = projectedBeads
          .filter((b) => Math.hypot(b.sx - anchor.sx, b.sy - anchor.sy) > 8)
          .map((b) => ({
            b,
            dist: Math.hypot(b.sx - anchor.sx, b.sy - anchor.sy),
          }))
          .sort((u, v) => u.dist - v.dist)
          .slice(0, isInteractiveFocus ? 6 : 5);

        for (const { b } of neighbors) {
          drawLaserFilament(
            ctx,
            anchor.sx,
            anchor.sy,
            b.sx,
            b.sy,
            baseAccent,
            isInteractiveFocus ? 0.68 : 0.24,
            isInteractiveFocus ? 0.85 : 0.58,
          );
          if (isInteractiveFocus) {
            ctx.strokeStyle = rgba({ r: 255, g: 255, b: 255 }, 0.52);
            ctx.lineWidth = 0.75;
            ctx.beginPath();
            ctx.arc(b.sx, b.sy, 5.5, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        if (isInteractiveFocus) {
          ctx.strokeStyle = rgba({ r: 255, g: 255, b: 255 }, 0.9);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(anchor.sx, anchor.sy, 9.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      ctx.restore();
    } else if (mode === 'web') {
      // Subtle stars
      for (const s of sceneData.bgStars) {
        const twinkle = 0.6 + 0.4 * Math.sin(t * s.speed + s.phase);
        ctx.fillStyle = rgba(baseAccent, s.alpha * twinkle * 0.55);
        ctx.fillRect(s.nx * width, s.ny * h, s.size, s.size);
      }

      const webR = minDim * 0.43;
      const rotX = 0.26 + Math.sin(t * 0.15) * 0.11 + ptr.smoothX;
      const rotY = t * 0.16 + ptr.smoothY;
      const rotZ = 0.08;

      const projectedWeb = sceneData.webNodes.map((wn) => {
        const breathe = 1 + 0.022 * Math.sin(t * 1.05 + wn.phase);
        return {
          wn,
          p: project3D(
            wn.x * webR * breathe,
            wn.y * webR * breathe,
            wn.z * webR * breathe,
            rotX,
            rotY,
            rotZ,
            cx,
            cy,
            fov,
          ),
        };
      });

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Delicate translucent geodesic triangle sheen fills
      for (const tri of sceneData.webTriangles) {
        const pa = projectedWeb[tri.a].p;
        const pb = projectedWeb[tri.b].p;
        const pc = projectedWeb[tri.c].p;
        const avgZ = (pa.sz + pb.sz + pc.sz) / 3;
        const depthFade = clamp(0.85 - avgZ / (webR * 2.1), 0.18, 1);
        ctx.fillStyle = rgba(baseAccent, tri.alpha * depthFade);
        ctx.beginPath();
        ctx.moveTo(pa.sx, pa.sy);
        ctx.lineTo(pb.sx, pb.sy);
        ctx.lineTo(pc.sx, pc.sy);
        ctx.closePath();
        ctx.fill();
      }

      // Crisp faint white/silver triangulation edges
      ctx.lineWidth = 0.62;
      for (const edge of sceneData.webEdges) {
        const pa = projectedWeb[edge.a].p;
        const pb = projectedWeb[edge.b].p;
        const avgZ = (pa.sz + pb.sz) * 0.5;
        const depthFade = clamp(0.9 - avgZ / (webR * 2.0), 0.14, 1);
        ctx.strokeStyle = rgba(baseAccent, edge.alpha * depthFade * 0.64);
        ctx.beginPath();
        ctx.moveTo(pa.sx, pa.sy);
        ctx.lineTo(pb.sx, pb.sy);
        ctx.stroke();
      }

      // 4 delicate concentric dotted orbital arcs
      for (const arc of sceneData.webOrbitArcs) {
        const arcR = webR * arc.radiusNorm;
        const spin = t * arc.speed;
        for (let i = 0; i < arc.dotCount; i++) {
          const ang = (i / arc.dotCount) * Math.PI * 2 + spin;
          const local = rotate3D(Math.cos(ang) * arcR, Math.sin(ang) * arcR, 0, arc.tiltX, arc.tiltY, arc.tiltZ);
          const p = project3D(local.x, local.y, local.z, rotX * 0.55, ptr.smoothY * 0.6, 0, cx, cy, fov);
          const depthFade = clamp(0.85 - p.sz / (webR * 2.2), 0.18, 1);
          ctx.fillStyle = rgba(baseAccent, arc.alpha * depthFade);
          ctx.fillRect(p.sx, p.sy, 1.15 * p.depthScale, 1.15 * p.depthScale);
        }
      }

      // Blinding pure-white central star core with layered concentric bloom halos
      const outerBloomR = clamp(minDim * 0.24 * safeGlow, 48, 148);
      const outerGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, outerBloomR);
      outerGrad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
      outerGrad.addColorStop(0.14, 'rgba(255, 255, 255, 0.72)');
      outerGrad.addColorStop(0.32, rgba(baseAccent, 0.28));
      outerGrad.addColorStop(0.62, rgba(baseAccent, 0.08));
      outerGrad.addColorStop(1, rgba(baseAccent, 0));
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, outerBloomR, 0, Math.PI * 2);
      ctx.fill();

      const innerCoreR = clamp(minDim * 0.055 * safeGlow, 14, 38);
      const innerGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, innerCoreR);
      innerGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      innerGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.96)');
      innerGrad.addColorStop(0.8, 'rgba(244, 248, 255, 0.45)');
      innerGrad.addColorStop(1, 'rgba(244, 248, 255, 0)');
      ctx.fillStyle = innerGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, innerCoreR, 0, Math.PI * 2);
      ctx.fill();

      // Subtle diffraction flare lines on central core
      const spikeLen = outerBloomR * 0.68;
      drawLaserFilament(ctx, cx - spikeLen, cy, cx + spikeLen, cy, baseAccent, 0.36, 0.85);
      drawLaserFilament(ctx, cx, cy - spikeLen * 0.78, cx, cy + spikeLen * 0.78, baseAccent, 0.34, 0.85);

      // Web star nodes
      for (const item of projectedWeb) {
        const { wn, p } = item;
        const depthAlpha = clamp(0.95 - p.sz / (webR * 2.2), 0.28, 1.1);
        const rgb = wn.node?.color ? hexToRgb(wn.node.color, baseAccent) : baseAccent;
        const isFocused = wn.node && activeId === wn.node.id;
        const r = wn.size * p.depthScale * (isFocused ? 1.55 : 1);
        drawSpriteBead(
          ctx,
          sprites,
          p.sx,
          p.sy,
          r,
          r * 3.5,
          rgb,
          wn.alpha * depthAlpha,
          safeGlow,
          !wn.node?.color,
        );
        if (wn.node) {
          hitTargets.push({
            node: wn.node,
            sx: p.sx,
            sy: p.sy,
            sz: p.sz,
            radius: Math.max(12, r * 4.5),
            rgb,
          });
        }
      }

      // 8 smoothly orbiting bright tailed comets with fading curved trails
      const tailSegments = 24;
      for (const comet of sceneData.comets) {
        const orbitR = minDim * 0.46 * comet.radiusNorm;
        const headAngle = comet.phase + t * comet.speed;
        const stepDir = comet.speed >= 0 ? -1 : 1;
        const pts: ProjectedPoint[] = [];
        for (let s = 0; s <= tailSegments; s++) {
          const frac = s / tailSegments;
          const ang = headAngle + stepDir * frac * comet.tailLen;
          const local = rotate3D(
            Math.cos(ang) * orbitR,
            Math.sin(ang) * orbitR * comet.eccentricity,
            0,
            comet.tiltX,
            comet.tiltY,
            comet.tiltZ,
          );
          pts.push(project3D(local.x, local.y, local.z, rotX * 0.65, ptr.smoothY, 0, cx, cy, fov));
        }

        for (let s = 0; s < tailSegments; s++) {
          const frac = s / tailSegments;
          const fade = Math.pow(1 - frac, 1.9);
          ctx.strokeStyle = rgba({ r: 255, g: 255, b: 255 }, fade * 0.8);
          ctx.lineWidth = Math.max(0.4, comet.headSize * (1 - frac * 0.88));
          ctx.beginPath();
          ctx.moveTo(pts[s].sx, pts[s].sy);
          ctx.lineTo(pts[s + 1].sx, pts[s + 1].sy);
          ctx.stroke();
        }
        drawSpriteBead(
          ctx,
          sprites,
          pts[0].sx,
          pts[0].sy,
          comet.headSize * pts[0].depthScale,
          comet.headSize * 5.4,
          { r: 255, g: 255, b: 255 },
          0.98,
          safeGlow,
          true,
        );
      }

      if (activeId) {
        const activeTarget = hitTargets.find((hTarget) => hTarget.node.id === activeId);
        if (activeTarget) {
          drawLaserFilament(ctx, activeTarget.sx, activeTarget.sy, cx, cy, { r: 255, g: 255, b: 255 }, 0.82, 1.1);
          const near = projectedWeb
            .filter((item) => Math.hypot(item.p.sx - activeTarget.sx, item.p.sy - activeTarget.sy) > 6)
            .sort(
              (u, v) =>
                Math.hypot(u.p.sx - activeTarget.sx, u.p.sy - activeTarget.sy) -
                Math.hypot(v.p.sx - activeTarget.sx, v.p.sy - activeTarget.sy),
            )
            .slice(0, 4);
          for (const item of near) {
            drawLaserFilament(ctx, activeTarget.sx, activeTarget.sy, item.p.sx, item.p.sy, baseAccent, 0.65, 0.85);
          }
          ctx.strokeStyle = rgba({ r: 255, g: 255, b: 255 }, 0.9);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(activeTarget.sx, activeTarget.sy, 9.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    } else if (mode === 'vortex') {
      // Sparse deep-space stars
      for (const s of sceneData.bgStars) {
        const twinkle = 0.65 + 0.35 * Math.sin(t * s.speed + s.phase);
        ctx.fillStyle = rgba({ r: 255, g: 255, b: 255 }, s.alpha * twinkle * 0.6);
        ctx.fillRect(s.nx * width, s.ny * h, s.size, s.size);
      }

      const vcx = width * 0.50 + ptr.smoothY * 18;
      const vcy = h * 0.58 + ptr.smoothX * 16;
      const maxR = Math.max(width, h) * 0.58;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Glowing bright sideways core jet & coiled eye (matching media_1798235284375_37326582.jpg)
      const eyeR = clamp(minDim * 0.12 * safeGlow, 24, 84);
      const eyeGrad = ctx.createRadialGradient(vcx + 12, vcy, 0, vcx + 12, vcy, eyeR);
      eyeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
      eyeGrad.addColorStop(0.22, 'rgba(244, 247, 255, 0.64)');
      eyeGrad.addColorStop(0.55, rgba(baseAccent, 0.18));
      eyeGrad.addColorStop(1, rgba(baseAccent, 0));
      ctx.fillStyle = eyeGrad;
      ctx.beginPath();
      ctx.arc(vcx + 12, vcy, eyeR, 0, Math.PI * 2);
      ctx.fill();

      // Sideways horizontal core outflow streak
      const jetW = Math.max(width * 0.36, 160);
      const jetGrad = ctx.createLinearGradient(vcx - 16, vcy, vcx + jetW, vcy - 8);
      jetGrad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
      jetGrad.addColorStop(0.28, 'rgba(236, 240, 248, 0.28)');
      jetGrad.addColorStop(1, 'rgba(236, 240, 248, 0)');
      ctx.strokeStyle = jetGrad;
      ctx.lineWidth = clamp(minDim * 0.025, 6, 14);
      ctx.beginPath();
      ctx.moveTo(vcx - 8, vcy);
      ctx.quadraticCurveTo(vcx + jetW * 0.45, vcy - 6, vcx + jetW, vcy - 2);
      ctx.stroke();

      // ~2,600 ultra-fine crisp white dust dots curving along logarithmic spiral arms & sideways core jet
      const spiralTwist = 5.4;
      const armCount = 6;
      const vortexPoints: Array<{ sx: number; sy: number; node?: RingsGalaxyNode }> = [];
      for (const vp of sceneData.vortexParticles) {
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let depthScale = 1;
        let radialNorm = 0.5;

        if (vp.kind === 'spiral') {
          const flow = (vp.t0 - t * vp.speed) % 1;
          radialNorm = flow < 0 ? flow + 1 : flow;
          const r = Math.max(4, Math.pow(radialNorm, 1.42) * maxR + vp.jitterR * maxR);
          const angle =
            (vp.arm / armCount) * Math.PI * 2 +
            (1 - radialNorm) * spiralTwist +
            vp.jitterA +
            t * 0.16;
          const lx = Math.cos(angle) * r;
          const ly = Math.sin(angle) * r * 0.76;
          const p = project3D(lx, ly, 0, 0.42 + ptr.smoothX * 0.6, ptr.smoothY * 0.5, -0.18, vcx, vcy, fov);
          sx = p.sx;
          sy = p.sy;
          sz = p.sz;
          depthScale = p.depthScale;
        } else {
          // Sideways rightward core jet particles fanning from the bright eye
          const flow = (vp.t0 + t * vp.speed) % 1;
          radialNorm = flow;
          const dist = Math.pow(flow, 1.15) * (width * 0.52);
          const fanSpread = (0.04 + flow * 0.24) * minDim;
          const lx = dist;
          const ly = vp.jitterA * fanSpread * 0.85 + Math.sin(flow * 4 + vp.phase) * 4;
          const p = project3D(lx, ly, vp.jitterR * 40, 0.15 + ptr.smoothX * 0.4, ptr.smoothY * 0.35, -0.04, vcx + 8, vcy - 4, fov);
          sx = p.sx;
          sy = p.sy;
          sz = p.sz;
          depthScale = p.depthScale;
        }

        if (sx < -6 || sx > width + 6 || sy < -6 || sy > h + 6) continue;

        const edgeFade = vp.kind === 'spiral'
          ? Math.sin(clamp(radialNorm, 0.02, 0.98) * Math.PI)
          : Math.pow(1 - radialNorm, 0.75);
        const twinkle = 0.72 + 0.28 * Math.sin(t * 2.4 + vp.phase);
        const alpha = vp.alpha * (0.34 + 0.66 * edgeFade) * twinkle;

        if (vp.node) {
          const rgb = vp.node.color ? hexToRgb(vp.node.color, baseAccent) : baseAccent;
          const isFocused = activeId === vp.node.id;
          const dotR = vp.size * depthScale * (isFocused ? 1.55 : 1);
          drawSpriteBead(ctx, sprites, sx, sy, dotR, dotR * 3.6, rgb, alpha, safeGlow, !vp.node.color);
          hitTargets.push({
            node: vp.node,
            sx,
            sy,
            sz,
            radius: Math.max(12, dotR * 4.5),
            rgb,
          });
          vortexPoints.push({ sx, sy, node: vp.node });
        } else {
          const dotSize = vp.size * depthScale;
          ctx.fillStyle = rgba({ r: 255, g: 255, b: 255 }, alpha);
          ctx.fillRect(sx, sy, dotSize, dotSize);
          if (vp.size > 1.55) {
            vortexPoints.push({ sx, sy });
          }
        }
      }

      // 2 dramatic sweeping arched trails of softly-haloed pearl-white dots curving above & from the core
      const trails: ReadonlyArray<readonly [number, number, number, number, number, number, number, number]> = [
        [
          width * 0.08,
          h * 0.42,
          width * 0.30,
          h * 0.20,
          width * 0.68,
          h * 0.22,
          width * 0.94,
          h * 0.34,
        ],
        [
          vcx - minDim * 0.04,
          vcy - minDim * 0.02,
          vcx - minDim * 0.14,
          vcy - minDim * 0.22,
          vcx - minDim * 0.02,
          h * 0.24,
          width * 0.62,
          h * 0.24,
        ],
      ];

      for (const ab of sceneData.archedBeads) {
        const tr = trails[ab.trailIndex];
        const drift = (ab.t + t * (ab.trailIndex === 0 ? 0.018 : 0.022)) % 1;
        const pt = evalCubicBezier(tr[0], tr[1], tr[2], tr[3], tr[4], tr[5], tr[6], tr[7], drift);
        const sx = pt.x + ptr.smoothY * 14;
        const sy = pt.y + ptr.smoothX * 14;
        const pulse = 0.82 + 0.18 * Math.sin(t * 2.1 + ab.phase);
        const rgb = ab.node?.color ? hexToRgb(ab.node.color, baseAccent) : baseAccent;
        const isFocused = ab.node && activeId === ab.node.id;
        const r = ab.size * (isFocused ? 1.5 : 1);
        drawSpriteBead(
          ctx,
          sprites,
          sx,
          sy,
          r,
          r * 5.4,
          rgb,
          ab.alpha * pulse,
          safeGlow,
          !ab.node?.color,
        );
        if (ab.node) {
          hitTargets.push({
            node: ab.node,
            sx,
            sy,
            sz: -10,
            radius: Math.max(12, r * 4.8),
            rgb,
          });
        }
      }

      // Tasteful arc of larger softly-haloed floating star orbs along the upper background edge
      for (const orb of sceneData.upperOrbs) {
        const ox = orb.nx * width + Math.sin(t * 0.4 + orb.phase) * 4 + ptr.smoothY * 8;
        const oy = orb.ny * h + Math.cos(t * 0.35 + orb.phase) * 3 + ptr.smoothX * 6;
        const pulse = 0.85 + 0.15 * Math.sin(t * 1.4 + orb.phase);
        drawSpriteBead(
          ctx,
          sprites,
          ox,
          oy,
          orb.radius,
          orb.radius * 6.4,
          { r: 255, g: 255, b: 255 },
          orb.alpha * pulse,
          safeGlow,
          true,
        );
      }

      if (activeId) {
        const activeTarget = hitTargets.find((hTarget) => hTarget.node.id === activeId);
        if (activeTarget) {
          drawLaserFilament(ctx, activeTarget.sx, activeTarget.sy, vcx, vcy, { r: 255, g: 255, b: 255 }, 0.82, 1.1);
          const near = vortexPoints
            .filter((vp) => Math.hypot(vp.sx - activeTarget.sx, vp.sy - activeTarget.sy) > 6)
            .sort(
              (u, v) =>
                Math.hypot(u.sx - activeTarget.sx, u.sy - activeTarget.sy) -
                Math.hypot(v.sx - activeTarget.sx, v.sy - activeTarget.sy),
            )
            .slice(0, 3);
          for (const np of near) {
            drawLaserFilament(ctx, activeTarget.sx, activeTarget.sy, np.sx, np.sy, baseAccent, 0.58, 0.8);
          }
          ctx.strokeStyle = rgba({ r: 255, g: 255, b: 255 }, 0.9);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(activeTarget.sx, activeTarget.sy, 9.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    } else {
      // Mode 'timeline': sleek horizontal tracks, jewel-like bead clusters, vertical grid ticks & Russian month axis
      for (const s of sceneData.bgStars) {
        const twinkle = 0.55 + 0.45 * Math.sin(t * s.speed + s.phase);
        ctx.fillStyle = rgba(baseAccent, s.alpha * twinkle * 0.32);
        ctx.fillRect(s.nx * width, s.ny * h, s.size * 0.85, s.size * 0.85);
      }

      const laneCount = Math.max(1, sceneData.lanes.length);
      const padLeft = Math.min(120, Math.max(82, width * 0.14));
      const padRight = Math.max(30, width * 0.055);
      const padTop = Math.max(44, h * 0.16);
      const padBottom = Math.max(52, h * 0.19);
      const trackStartX = padLeft + 14;
      const trackEndX = Math.max(trackStartX + 48, width - padRight);
      const trackWidth = trackEndX - trackStartX;
      const usableH = Math.max(72, h - padTop - padBottom);
      const laneStep = laneCount === 1 ? 0 : usableH / (laneCount - 1);
      const gridBottomY = (laneCount === 1 ? h * 0.5 : padTop + (laneCount - 1) * laneStep) + 18;

      // Subtle vertical grid ticks & Russian month labels along the bottom axis
      ctx.font = '500 10px ui-sans-serif, system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let m = 0; m < TIMELINE_MONTHS.length; m++) {
        const gx = trackStartX + ((m + 0.5) / TIMELINE_MONTHS.length) * trackWidth;
        ctx.strokeStyle = rgba(baseAccent, 0.055);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(gx, padTop - 12);
        ctx.lineTo(gx, gridBottomY);
        ctx.stroke();

        ctx.strokeStyle = rgba(baseAccent, 0.16);
        ctx.beginPath();
        ctx.moveTo(gx, gridBottomY - 3);
        ctx.lineTo(gx, gridBottomY + 3);
        ctx.stroke();

        ctx.fillStyle = rgba(baseAccent, 0.44);
        ctx.fillText(TIMELINE_MONTHS[m], gx, gridBottomY + 7);
      }

      // Horizontal hairline rails & Russian lane labels
      ctx.font = '500 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';

      for (let i = 0; i < laneCount; i++) {
        const ly = laneCount === 1 ? h * 0.5 : padTop + i * laneStep;
        const laneRgb = BOKEH_PALETTE[i % BOKEH_PALETTE.length];

        ctx.fillStyle = rgba(baseAccent, 0.72);
        ctx.fillText(sceneData.lanes[i], padLeft - 10, ly);

        // Delicate colored hairline track
        const railGrad = ctx.createLinearGradient(trackStartX, ly, trackEndX, ly);
        railGrad.addColorStop(0, rgba(laneRgb, 0.46));
        railGrad.addColorStop(0.55, rgba(laneRgb, 0.22));
        railGrad.addColorStop(1, rgba(laneRgb, 0.06));
        ctx.strokeStyle = railGrad;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(trackStartX, ly);
        ctx.lineTo(trackEndX, ly);
        ctx.stroke();

        // Subtle traveling fiber-optic pulse along the rail
        const pulseX = trackStartX + (((t * 0.08 + i * 0.19) % 1) * trackWidth);
        const pulseGrad = ctx.createLinearGradient(pulseX - 30, ly, pulseX + 30, ly);
        pulseGrad.addColorStop(0, rgba(laneRgb, 0));
        pulseGrad.addColorStop(0.5, rgba(laneRgb, 0.55));
        pulseGrad.addColorStop(1, rgba(laneRgb, 0));
        ctx.strokeStyle = pulseGrad;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(Math.max(trackStartX, pulseX - 30), ly);
        ctx.lineTo(Math.min(trackEndX, pulseX + 30), ly);
        ctx.stroke();

        // Crisp lane anchor jewel
        ctx.fillStyle = rgba(laneRgb, 0.85);
        ctx.beginPath();
        ctx.arc(trackStartX, ly, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Jewel-like bead clusters: razor-sharp pure-white pinpoint + tight colored neon aura + micro-sparks
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const item of sceneData.timelineItems) {
        const ly = laneCount === 1 ? h * 0.5 : padTop + item.laneIndex * laneStep;
        const driftX = Math.sin(t * 0.6 + item.phase) * 2.2;
        const driftY = Math.cos(t * 0.75 + item.phase) * 1.1;
        const sx = trackStartX + item.xNorm * trackWidth + driftX;
        const sy = ly + item.yJitter + driftY;
        const isFocused = activeId === item.node.id;
        const breathe = 0.9 + 0.1 * Math.sin(t * 2.0 + item.phase);
        const coreR = item.size * breathe * (isFocused ? 1.35 : 1);
        const tightAuraR = coreR * 4.2;

        drawSpriteBead(
          ctx,
          sprites,
          sx,
          sy,
          coreR * 0.82,
          tightAuraR,
          item.rgb,
          isFocused ? 1 : 0.92,
          safeGlow,
          false,
        );

        // Micro-sparks around each bead cluster
        for (const sp of item.sparks) {
          const sparkTwinkle = 0.45 + 0.55 * Math.sin(t * 2.6 + sp.phase);
          const spx = sx + sp.dx;
          const spy = sy + sp.dy;
          ctx.fillStyle = rgba(mixRgb(item.rgb, { r: 255, g: 255, b: 255 }, 0.45), 0.72 * sparkTwinkle);
          ctx.beginPath();
          ctx.arc(spx, spy, sp.size, 0, Math.PI * 2);
          ctx.fill();
        }

        if (isFocused) {
          drawLaserFilament(ctx, trackStartX, ly, sx, sy, item.rgb, 0.78, 1.05);
          ctx.strokeStyle = rgba({ r: 255, g: 255, b: 255 }, 0.92);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(sx, sy, coreR * 3.1, 0, Math.PI * 2);
          ctx.stroke();
        }

        hitTargets.push({
          node: item.node,
          sx,
          sy,
          sz: 0,
          radius: Math.max(14, coreR * 5),
          rgb: item.rgb,
        });
      }
      ctx.restore();
    }

    hitTargetsRef.current = hitTargets;
    syncTooltipOverlay(activeId, hitTargets, width, h);
    ctx.restore();
  }, [baseAccent, ensureSprites, interactive, mode, safeGlow, sceneData, syncTooltipOverlay]);

  // Synchronous initial draw inside resize() + ResizeObserver
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const heightPx = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      sizeRef.current = { width, height: heightPx, dpr };
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(heightPx * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${heightPx}px`;
      drawFrame();
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);
    window.addEventListener('resize', resize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [drawFrame]);

  // Smooth RAF animation loop (respects paused and prefers-reduced-motion)
  useEffect(() => {
    if (effectivePaused) {
      drawFrame();
      return;
    }
    lastFrameMsRef.current = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastFrameMsRef.current) / 1000));
      lastFrameMsRef.current = now;
      timeRef.current += dt;
      drawFrame();
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, [drawFrame, effectivePaused]);

  const findNearestHit = useCallback((x: number, y: number): HitTarget | null => {
    let best: HitTarget | null = null;
    let bestDist = Infinity;
    for (const target of hitTargetsRef.current) {
      const d = Math.hypot(target.sx - x, target.sy - y);
      if (d <= target.radius && d < bestDist) {
        best = target;
        bestDist = d;
      }
    }
    return best;
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!interactive) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const ptr = pointerRef.current;

      if (ptr.dragging) {
        const dx = x - ptr.dragStartX;
        const dy = y - ptr.dragStartY;
        if (Math.hypot(dx, dy) > 4) {
          ptr.dragMoved = true;
        }
        ptr.dragTiltY = clamp(ptr.dragTiltY + (x - ptr.x) * 0.0045, -0.85, 0.85);
        ptr.dragTiltX = clamp(ptr.dragTiltX + (y - ptr.y) * 0.0045, -0.65, 0.65);
      }

      ptr.x = x;
      ptr.y = y;
      ptr.inside = true;

      const hit = findNearestHit(x, y);
      const nextHoverId = hit ? hit.node.id : null;
      if (hoveredIdRef.current !== nextHoverId) {
        hoveredIdRef.current = nextHoverId;
        if (effectivePaused) drawFrame();
      } else if (effectivePaused && ptr.dragging) {
        drawFrame();
      }
      e.currentTarget.style.cursor = ptr.dragging ? 'grabbing' : hit ? 'pointer' : 'grab';
    },
    [drawFrame, effectivePaused, findNearestHit, interactive],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!interactive) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const ptr = pointerRef.current;
      ptr.x = x;
      ptr.y = y;
      ptr.inside = true;
      ptr.dragging = true;
      ptr.dragMoved = false;
      ptr.dragStartX = x;
      ptr.dragStartY = y;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [interactive],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!interactive) return;
      const ptr = pointerRef.current;
      const wasClick = !ptr.dragMoved;
      ptr.dragging = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (wasClick) {
        const rect = e.currentTarget.getBoundingClientRect();
        const hit = findNearestHit(e.clientX - rect.left, e.clientY - rect.top);
        if (hit) {
          selectedIdRef.current = hit.node.id;
          hoveredIdRef.current = hit.node.id;
          onSelectNode?.(hit.node.id);
        } else {
          selectedIdRef.current = null;
          hoveredIdRef.current = null;
        }
        if (effectivePaused) drawFrame();
      }
    },
    [drawFrame, effectivePaused, findNearestHit, interactive, onSelectNode],
  );

  const handlePointerLeave = useCallback(() => {
    const ptr = pointerRef.current;
    ptr.inside = false;
    ptr.dragging = false;
    hoveredIdRef.current = null;
    if (effectivePaused) drawFrame();
  }, [drawFrame, effectivePaused]);

  const containerStyle: React.CSSProperties = {
    position: 'relative',
    width: '100%',
    height: typeof height === 'number' ? `${height}px` : height,
    backgroundColor: mode === 'vortex' ? '#000000' : '#030305',
    overflow: 'hidden',
    userSelect: 'none',
    touchAction: interactive ? 'pan-y' : 'auto',
  };

  return (
    <div ref={containerRef} className={className} style={containerStyle}>
      <canvas
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        style={{ display: 'block', width: '100%', height: '100%' }}
      />
      {tooltip && (
        <div
          ref={tooltipElRef}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            transform: tooltipPosRef.current
              ? `translate3d(${tooltipPosRef.current.x.toFixed(1)}px, ${tooltipPosRef.current.y.toFixed(1)}px, 0)`
              : 'translate3d(-9999px, -9999px, 0)',
            pointerEvents: 'none',
            maxWidth: 236,
            padding: '8px 11px',
            borderRadius: 10,
            backgroundColor: 'rgba(6, 7, 11, 0.92)',
            border: '1px solid rgba(244, 245, 248, 0.2)',
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(8px)',
            color: '#f4f5f8',
            zIndex: 4,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                backgroundColor: tooltip.accentCss,
                boxShadow: `0 0 8px ${tooltip.accentCss}`,
                flexShrink: 0,
              }}
            />
            <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.01em', lineHeight: 1.25 }}>
              {tooltip.title}
            </span>
          </div>
          {tooltip.story && (
            <div
              style={{
                marginTop: 4,
                fontSize: 11,
                lineHeight: 1.38,
                color: 'rgba(226, 230, 238, 0.78)',
              }}
            >
              {tooltip.story}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default OrbitalRingsGalaxyCanvas;
