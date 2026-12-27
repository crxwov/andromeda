import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface DuoTwinGalaxiesProps {
  myLabel?: string; // default "Ты"
  partnerLabel?: string; // default "Близкий человек"
  sharedCount?: number;
  bridgesCount?: number;
  casesCount?: number;
  paused?: boolean;
  compact?: boolean;
  classicRibbon?: boolean;
  onSelectZone?: (zone: 'me' | 'partner' | 'shared') => void;
  height?: number | string;
}

type ZoneId = 'me' | 'partner' | 'shared';

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

interface BgStar {
  nx: number;
  ny: number;
  depth: number;
  size: number;
  alpha: number;
  phase: number;
  speed: number;
  color: RgbColor;
}

interface HeroStar {
  nx: number;
  ny: number;
  depth: number;
  size: number;
  phase: number;
  color: RgbColor;
}

interface GalaxyParticle {
  baseRadius: number;
  baseAngle: number;
  armIndex: number;
  angularSpeed: number;
  zOffset: number;
  size: number;
  alpha: number;
  twinklePhase: number;
  twinkleSpeed: number;
  kind: 'pinpoint' | 'bright' | 'glint' | 'dust';
  color: RgbColor;
}

interface BridgeFilamentSpec {
  stream: 0 | 1;
  offsetFactor: number; // subtle spread around primary S-curve
  archFactor: number;   // subtle variation in arc height
  width: number;        // 0.45..0.70 px
  alpha: number;
  phase: number;
}

interface BridgeParticle {
  filamentIdx: number;
  t: number; // 0..1 progress along tidal filament
  speed: number;
  lateralOffset: number;
  size: number;
  alpha: number;
  phase: number;
  featured: boolean;
  glint: boolean;
  extra: boolean;
  color: RgbColor;
}

interface GalaxyModel {
  zone: 'me' | 'partner';
  tiltX: number;
  rollZ: number;
  spinDir: 1 | -1;
  particles: GalaxyParticle[];
}

interface ProjectedPoint {
  x: number;
  y: number;
  depth: number;
  scale: number;
}

interface GalaxyCenter {
  x: number;
  y: number;
  radius: number;
  tiltX: number;
  rollZ: number;
}

interface SceneMetrics {
  width: number;
  height: number;
  dpr: number;
  me: GalaxyCenter;
  partner: GalaxyCenter;
  sharedCenter: { x: number; y: number; rx: number; ry: number };
}

interface SpriteAtlas {
  coreBloom: HTMLCanvasElement;
  coreHot: HTMLCanvasElement;
  glowSharp: HTMLCanvasElement;
  glowSoft: HTMLCanvasElement;
  glint: HTMLCanvasElement;
  dust: HTMLCanvasElement;
}

interface PointerState {
  active: boolean;
  px: number;
  py: number;
  nx: number;
  ny: number;
  smoothNx: number;
  smoothNy: number;
  smoothPx: number;
  smoothPy: number;
  influence: number;
}

const MAX_DPR = 2;

// Pure Obsidian Monochrome Palette (#FFFFFF -> #737373, #030303 void)
const C_WHITE: RgbColor = { r: 255, g: 255, b: 255 };
const C_PLATINUM: RgbColor = { r: 244, g: 245, b: 248 };
const C_SILVER_ICE: RgbColor = { r: 220, g: 224, b: 232 };
const C_SILVER_MID: RgbColor = { r: 168, g: 176, b: 190 };
const C_SLATE: RgbColor = { r: 115, g: 115, b: 115 };
const C_OBSIDIAN_DUST: RgbColor = { r: 4, g: 5, b: 7 };

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpColor(a: RgbColor, b: RgbColor, t: number): RgbColor {
  const k = clamp(t, 0, 1);
  return {
    r: Math.round(lerp(a.r, b.r, k)),
    g: Math.round(lerp(a.g, b.g, k)),
    b: Math.round(lerp(a.b, b.b, k)),
  };
}

function rgbaStr(c: RgbColor, alpha: number): string {
  return `rgba(${c.r},${c.g},${c.b},${clamp(alpha, 0, 1).toFixed(3)})`;
}

function makeRadialSprite(
  size: number,
  stops: Array<[number, RgbColor, number]>,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color, alpha] of stops) {
    grad.addColorStop(offset, rgbaStr(color, alpha));
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

function makeGlintSprite(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const half = size * 0.5;

  const rad = ctx.createRadialGradient(half, half, 0, half, half, half * 0.45);
  rad.addColorStop(0, rgbaStr(C_WHITE, 1));
  rad.addColorStop(0.22, rgbaStr(C_PLATINUM, 0.52));
  rad.addColorStop(0.6, rgbaStr(C_SILVER_ICE, 0.1));
  rad.addColorStop(1, rgbaStr(C_SILVER_ICE, 0));
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  // Razor-sharp 4-point optical diffraction spikes
  const gradV = ctx.createLinearGradient(half, 0, half, size);
  gradV.addColorStop(0, rgbaStr(C_WHITE, 0));
  gradV.addColorStop(0.5, rgbaStr(C_WHITE, 0.85));
  gradV.addColorStop(1, rgbaStr(C_WHITE, 0));
  ctx.strokeStyle = gradV;
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(half, size * 0.04);
  ctx.lineTo(half, size * 0.96);
  ctx.stroke();

  const gradH = ctx.createLinearGradient(0, half, size, half);
  gradH.addColorStop(0, rgbaStr(C_WHITE, 0));
  gradH.addColorStop(0.5, rgbaStr(C_WHITE, 0.85));
  gradH.addColorStop(1, rgbaStr(C_WHITE, 0));
  ctx.strokeStyle = gradH;
  ctx.beginPath();
  ctx.moveTo(size * 0.04, half);
  ctx.lineTo(size * 0.96, half);
  ctx.stroke();

  return canvas;
}

function buildSpriteAtlas(): SpriteAtlas {
  return {
    coreBloom: makeRadialSprite(128, [
      [0, C_WHITE, 0.92],
      [0.14, C_PLATINUM, 0.62],
      [0.36, C_SILVER_ICE, 0.22],
      [0.68, C_SILVER_MID, 0.055],
      [1, C_SILVER_MID, 0],
    ]),
    coreHot: makeRadialSprite(64, [
      [0, C_WHITE, 1.0],
      [0.16, C_WHITE, 0.86],
      [0.42, C_PLATINUM, 0.26],
      [1, C_PLATINUM, 0],
    ]),
    glowSharp: makeRadialSprite(32, [
      [0, C_WHITE, 1.0],
      [0.2, C_PLATINUM, 0.74],
      [0.48, C_SILVER_ICE, 0.16],
      [1, C_SILVER_ICE, 0],
    ]),
    glowSoft: makeRadialSprite(48, [
      [0, C_WHITE, 0.56],
      [0.34, C_SILVER_ICE, 0.2],
      [0.72, C_SILVER_MID, 0.045],
      [1, C_SILVER_MID, 0],
    ]),
    glint: makeGlintSprite(48),
    dust: makeRadialSprite(48, [
      [0, C_OBSIDIAN_DUST, 0.86],
      [0.48, C_OBSIDIAN_DUST, 0.46],
      [1, C_OBSIDIAN_DUST, 0],
    ]),
  };
}

function buildBackgroundStars(seed: number): BgStar[] {
  const rand = createSeededRandom(seed);
  const stars: BgStar[] = [];
  const palette: RgbColor[] = [
    C_WHITE,
    C_PLATINUM,
    C_SILVER_ICE,
    C_SILVER_MID,
    C_SLATE,
  ];
  for (let i = 0; i < 340; i += 1) {
    stars.push({
      nx: rand(),
      ny: rand(),
      depth: 0.18 + rand() * 0.82,
      size: 0.45 + Math.pow(rand(), 2.5) * 0.85,
      alpha: 0.16 + rand() * 0.52,
      phase: rand() * Math.PI * 2,
      speed: 0.45 + rand() * 1.35,
      color: palette[Math.floor(rand() * palette.length)],
    });
  }
  return stars;
}

function buildHeroStars(): HeroStar[] {
  return [
    { nx: 0.082, ny: 0.155, depth: 0.9, size: 11.5, phase: 0.4, color: C_WHITE },
    { nx: 0.918, ny: 0.195, depth: 0.85, size: 12.5, phase: 1.9, color: C_PLATINUM },
    { nx: 0.118, ny: 0.845, depth: 0.72, size: 9.5, phase: 3.1, color: C_SILVER_ICE },
    { nx: 0.878, ny: 0.825, depth: 0.78, size: 10.5, phase: 4.5, color: C_PLATINUM },
  ];
}

function createGalaxyParticles(
  zone: 'me' | 'partner',
  seed: number,
): GalaxyParticle[] {
  const rand = createSeededRandom(seed);
  const particles: GalaxyParticle[] = [];
  const isMe = zone === 'me';

  const palette: RgbColor[] = [
    C_WHITE,
    C_PLATINUM,
    C_SILVER_ICE,
    C_SILVER_MID,
  ];

  // Crisp logarithmic spiral pitch parameter
  const pitch = 0.4;

  // 1. Dense inner core bulge & bar swarm (razor-sharp micro-stars)
  for (let i = 0; i < 360; i += 1) {
    const r = Math.pow(rand(), 2.1) * 0.24;
    const angle = rand() * Math.PI * 2;
    const bright = rand() > 0.9;
    particles.push({
      baseRadius: r,
      baseAngle: angle,
      armIndex: 0,
      angularSpeed: (isMe ? 1 : -1) * (0.14 + (1 - r) * 0.16),
      zOffset: (rand() - 0.5) * 0.075 * (1 - r * 2.4),
      size: bright ? 0.95 + rand() * 0.75 : 0.45 + rand() * 0.65,
      alpha: bright ? 0.68 + rand() * 0.3 : 0.32 + rand() * 0.48,
      twinklePhase: rand() * Math.PI * 2,
      twinkleSpeed: 1.0 + rand() * 1.8,
      kind: bright ? 'bright' : 'pinpoint',
      color: r < 0.1 ? C_WHITE : C_PLATINUM,
    });
  }

  // 2. Two primary grand-design logarithmic arms + 2 crisp secondary spurs
  const armCount = 4;
  for (let arm = 0; arm < armCount; arm += 1) {
    const isPrimary = arm < 2;
    const count = isPrimary ? 520 : 195;
    const armPhase =
      arm === 0
        ? 0
        : arm === 1
          ? Math.PI
          : arm === 2
            ? Math.PI * 0.48
            : Math.PI * 1.48;

    for (let i = 0; i < count; i += 1) {
      const frac = 0.1 + Math.pow(rand(), 0.88) * 0.92;
      const spiralTheta = Math.log(1 + frac * 6.8) / pitch;
      // Tighter Gaussian-like scatter for defined spiral filaments
      const gSpread = ((rand() + rand()) / 2 - 0.5) * 2;
      const spread = gSpread * (isPrimary ? 0.24 : 0.34) * (0.36 + frac * 0.78);
      const angle = armPhase + spiralTheta * (isMe ? 1 : -1) + spread;

      const colorT = clamp(frac * 1.08 + (rand() - 0.5) * 0.2, 0, 1);
      const color =
        colorT < 0.3
          ? lerpColor(palette[0], palette[1], colorT / 0.3)
          : colorT < 0.68
            ? lerpColor(palette[1], palette[2], (colorT - 0.3) / 0.38)
            : lerpColor(palette[2], palette[3], (colorT - 0.68) / 0.32);

      const roll = rand();
      const isGlint = isPrimary && roll > 0.976 && frac > 0.2 && frac < 0.86;
      const isBright = !isGlint && roll > 0.885 && frac > 0.14;

      particles.push({
        baseRadius: clamp(frac + (rand() - 0.5) * 0.035, 0.09, 1.06),
        baseAngle: angle,
        armIndex: arm,
        angularSpeed: (isMe ? 1 : -1) * (0.045 + 0.075 * (1 - frac * 0.65)),
        zOffset: (rand() - 0.5) * 0.02,
        size: isGlint
          ? 2.2 + rand() * 1.4
          : isBright
            ? 1.0 + rand() * 0.85
            : 0.45 + Math.pow(rand(), 1.9) * 0.78,
        alpha: isGlint
          ? 0.74 + rand() * 0.24
          : isBright
            ? 0.55 + rand() * 0.38
            : 0.24 + rand() * 0.56,
        twinklePhase: rand() * Math.PI * 2,
        twinkleSpeed: 0.9 + rand() * 2.1,
        kind: isGlint ? 'glint' : isBright ? 'bright' : 'pinpoint',
        color,
      });
    }

    // Crisp dark dust-lane extinction arcs tucked along the inner concave edge of primary arms
    if (isPrimary) {
      for (let d = 0; d < 64; d += 1) {
        const frac = 0.14 + (d / 64) * 0.74 + (rand() - 0.5) * 0.02;
        const spiralTheta = Math.log(1 + frac * 6.8) / pitch;
        const innerOffset = (isMe ? -1 : 1) * (0.12 + rand() * 0.06);
        const angle = armPhase + spiralTheta * (isMe ? 1 : -1) + innerOffset;
        particles.push({
          baseRadius: frac * 0.92,
          baseAngle: angle,
          armIndex: arm,
          angularSpeed: (isMe ? 1 : -1) * (0.045 + 0.075 * (1 - frac * 0.65)),
          zOffset: (rand() - 0.5) * 0.008,
          size: 5.5 + rand() * 5.2,
          alpha: 0.48 + rand() * 0.28,
          twinklePhase: rand() * Math.PI * 2,
          twinkleSpeed: 0.4,
          kind: 'dust',
          color: C_OBSIDIAN_DUST,
        });
      }
    }
  }

  // 3. Outer halo micro-stars
  for (let i = 0; i < 120; i += 1) {
    const r = 0.76 + rand() * 0.58;
    const angle = rand() * Math.PI * 2;
    particles.push({
      baseRadius: r,
      baseAngle: angle,
      armIndex: 0,
      angularSpeed: (isMe ? 1 : -1) * (0.018 + rand() * 0.02),
      zOffset: (rand() - 0.5) * 0.2,
      size: 0.45 + rand() * 0.65,
      alpha: 0.14 + rand() * 0.3,
      twinklePhase: rand() * Math.PI * 2,
      twinkleSpeed: 0.7 + rand() * 1.4,
      kind: 'pinpoint',
      color: rand() > 0.5 ? C_SILVER_ICE : C_SILVER_MID,
    });
  }

  return particles;
}

function buildBridgeFilaments(): BridgeFilamentSpec[] {
  // 8 razor-thin gossamer curved stellar filament arcs (4 upper S-stream, 4 lower S-stream)
  return [
    { stream: 0, offsetFactor: -0.22, archFactor: 1.09, width: 0.48, alpha: 0.12, phase: 0.2 },
    { stream: 0, offsetFactor: -0.06, archFactor: 1.02, width: 0.66, alpha: 0.22, phase: 1.1 },
    { stream: 0, offsetFactor: 0.08, archFactor: 0.96, width: 0.58, alpha: 0.18, phase: 2.4 },
    { stream: 0, offsetFactor: 0.24, archFactor: 0.89, width: 0.45, alpha: 0.11, phase: 3.7 },
    { stream: 1, offsetFactor: -0.22, archFactor: 1.08, width: 0.46, alpha: 0.11, phase: 0.9 },
    { stream: 1, offsetFactor: -0.07, archFactor: 1.01, width: 0.64, alpha: 0.21, phase: 2.1 },
    { stream: 1, offsetFactor: 0.09, archFactor: 0.95, width: 0.56, alpha: 0.17, phase: 3.3 },
    { stream: 1, offsetFactor: 0.24, archFactor: 0.88, width: 0.45, alpha: 0.10, phase: 4.6 },
  ];
}

function buildBridgeParticles(seed: number): BridgeParticle[] {
  const rand = createSeededRandom(seed);
  const items: BridgeParticle[] = [];
  const total = 380;
  const palette: RgbColor[] = [C_WHITE, C_PLATINUM, C_SILVER_ICE, C_SILVER_MID];

  for (let i = 0; i < total; i += 1) {
    const filamentIdx = i % 8;
    const roll = rand();
    const glint = roll > 0.968;
    const featured = !glint && roll > 0.86;
    items.push({
      filamentIdx,
      t: rand(),
      speed: 0.02 + rand() * 0.024,
      lateralOffset: ((rand() + rand()) / 2 - 0.5) * 2.0,
      size: glint ? 2.1 + rand() * 1.1 : featured ? 0.95 + rand() * 0.7 : 0.45 + Math.pow(rand(), 1.8) * 0.75,
      alpha: glint ? 0.78 + rand() * 0.22 : featured ? 0.58 + rand() * 0.34 : 0.28 + rand() * 0.52,
      phase: rand() * Math.PI * 2,
      featured,
      glint,
      extra: i >= 245,
      color: palette[Math.floor(rand() * palette.length)],
    });
  }
  return items;
}

function projectGalaxyPoint(
  center: GalaxyCenter,
  rxLocal: number,
  ryLocal: number,
  rzLocal: number,
  tiltDeltaX: number,
  tiltDeltaZ: number,
): ProjectedPoint {
  const tilt = center.tiltX + tiltDeltaX;
  const roll = center.rollZ + tiltDeltaZ;

  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  const yTilted = ryLocal * cosT - rzLocal * sinT;
  const zTilted = ryLocal * sinT + rzLocal * cosT;

  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const xSky = rxLocal * cosR - yTilted * sinR;
  const ySky = rxLocal * sinR + yTilted * cosR;

  const persp = 1 / (1 - zTilted * 0.24);
  return {
    x: center.x + xSky * center.radius * persp,
    y: center.y + ySky * center.radius * persp,
    depth: zTilted,
    scale: persp,
  };
}

function evalCubicBezier(
  p0x: number,
  p0y: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  p3x: number,
  p3y: number,
  t: number,
): { x: number; y: number; tx: number; ty: number } {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const x =
    uu * u * p0x + 3 * uu * t * c1x + 3 * u * tt * c2x + tt * t * p3x;
  const y =
    uu * u * p0y + 3 * uu * t * c1y + 3 * u * tt * c2y + tt * t * p3y;

  const tx =
    3 * uu * (c1x - p0x) + 6 * u * t * (c2x - c1x) + 3 * tt * (p3x - c2x);
  const ty =
    3 * uu * (c1y - p0y) + 6 * u * t * (c2y - c1y) + 3 * tt * (p3y - c2y);

  return { x, y, tx, ty };
}

function computeSceneMetrics(
  width: number,
  height: number,
  dpr: number,
  timeSec: number,
  smoothNx: number,
  smoothNy: number,
  compact: boolean,
): SceneMetrics {
  const orbitAngle = timeSec * 0.14;
  const wobbleX = Math.cos(orbitAngle) * width * 0.008;
  const wobbleY = Math.sin(orbitAngle) * height * 0.014;

  const baseRadius = clamp(
    Math.min(width * 0.215, height * (compact ? 0.38 : 0.345)),
    76,
    172,
  );

  const meX = width * 0.255 + wobbleX - smoothNx * 7;
  const meY = height * 0.465 + wobbleY - smoothNy * 5;

  const partnerX = width * 0.745 - wobbleX - smoothNx * 7;
  const partnerY = height * 0.48 - wobbleY - smoothNy * 5;

  const sharedCenter = {
    x: (meX + partnerX) * 0.5,
    y: (meY + partnerY) * 0.5,
    rx: Math.abs(partnerX - meX) * 0.34,
    ry: baseRadius * 0.62,
  };

  return {
    width,
    height,
    dpr,
    me: {
      x: meX,
      y: meY,
      radius: baseRadius,
      tiltX: 1.06,
      rollZ: -0.44,
    },
    partner: {
      x: partnerX,
      y: partnerY,
      radius: baseRadius * 0.96,
      tiltX: 1.01,
      rollZ: 0.48,
    },
    sharedCenter,
  };
}

function hitTestZone(
  x: number,
  y: number,
  metrics: SceneMetrics,
): ZoneId | null {
  const checkEllipse = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    roll: number,
  ): number => {
    const dx = x - cx;
    const dy = y - cy;
    const cosR = Math.cos(-roll);
    const sinR = Math.sin(-roll);
    const lx = dx * cosR - dy * sinR;
    const ly = dx * sinR + dy * cosR;
    return (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry);
  };

  const dMe = checkEllipse(
    metrics.me.x,
    metrics.me.y,
    metrics.me.radius * 1.05,
    metrics.me.radius * 0.72,
    metrics.me.rollZ,
  );
  const dPartner = checkEllipse(
    metrics.partner.x,
    metrics.partner.y,
    metrics.partner.radius * 1.05,
    metrics.partner.radius * 0.72,
    metrics.partner.rollZ,
  );
  const dShared = checkEllipse(
    metrics.sharedCenter.x,
    metrics.sharedCenter.y,
    metrics.sharedCenter.rx,
    metrics.sharedCenter.ry,
    0,
  );

  if (dMe <= 0.78) return 'me';
  if (dPartner <= 0.78) return 'partner';
  if (dShared <= 1.0) return 'shared';
  if (dMe <= 1.12) return 'me';
  if (dPartner <= 1.12) return 'partner';
  return null;
}

export const DuoTwinGalaxiesCanvas: React.FC<DuoTwinGalaxiesProps> = ({
  myLabel = 'Ты',
  partnerLabel = 'Близкий человек',
  sharedCount = 0,
  bridgesCount = 0,
  casesCount = 0,
  paused = false,
  compact = false,
  classicRibbon = false,
  onSelectZone,
  height,
}) => {
  const classicRibbonRef = useRef<boolean>(classicRibbon);
  useEffect(() => {
    classicRibbonRef.current = classicRibbon;
  }, [classicRibbon]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [isPaused, setIsPaused] = useState<boolean>(paused);
  const [hoveredZone, setHoveredZone] = useState<ZoneId | null>(null);
  const [selectedZone, setSelectedZone] = useState<ZoneId | null>(null);

  useEffect(() => {
    setIsPaused(paused);
  }, [paused]);

  const pausedRef = useRef<boolean>(isPaused);
  pausedRef.current = isPaused;

  const hoveredRef = useRef<ZoneId | null>(hoveredZone);
  hoveredRef.current = hoveredZone;

  const selectedRef = useRef<ZoneId | null>(selectedZone);
  selectedRef.current = selectedZone;

  const labelsRef = useRef<{ myLabel: string; partnerLabel: string }>({
    myLabel,
    partnerLabel,
  });
  labelsRef.current = { myLabel, partnerLabel };

  const countsRef = useRef<{ shared: number; bridges: number; cases: number }>({
    shared: sharedCount,
    bridges: bridgesCount,
    cases: casesCount,
  });
  countsRef.current = {
    shared: sharedCount,
    bridges: bridgesCount,
    cases: casesCount,
  };

  const compactRef = useRef<boolean>(compact);
  compactRef.current = compact;

  const onSelectZoneRef = useRef(onSelectZone);
  onSelectZoneRef.current = onSelectZone;

  const simRef = useRef<{
    atlas: SpriteAtlas | null;
    bgStars: BgStar[];
    heroStars: HeroStar[];
    meGalaxy: GalaxyModel;
    partnerGalaxy: GalaxyModel;
    bridgeFilaments: BridgeFilamentSpec[];
    bridgeParticles: BridgeParticle[];
    timeSec: number;
    lastFrameMs: number;
    metrics: SceneMetrics | null;
    pointer: PointerState;
    zoneHighlight: Record<ZoneId, number>;
    reducedMotion: boolean;
  } | null>(null);

  if (!simRef.current) {
    simRef.current = {
      atlas: null,
      bgStars: buildBackgroundStars(9012),
      heroStars: buildHeroStars(),
      meGalaxy: {
        zone: 'me',
        tiltX: 1.06,
        rollZ: -0.44,
        spinDir: 1,
        particles: createGalaxyParticles('me', 1147),
      },
      partnerGalaxy: {
        zone: 'partner',
        tiltX: 1.01,
        rollZ: 0.48,
        spinDir: -1,
        particles: createGalaxyParticles('partner', 4289),
      },
      bridgeFilaments: buildBridgeFilaments(),
      bridgeParticles: buildBridgeParticles(7731),
      timeSec: 1.4,
      lastFrameMs: 0,
      metrics: null,
      pointer: {
        active: false,
        px: 0,
        py: 0,
        nx: 0,
        ny: 0,
        smoothNx: 0,
        smoothNy: 0,
        smoothPx: 0,
        smoothPy: 0,
        influence: 0,
      },
      zoneHighlight: {
        me: 0,
        partner: 0,
        shared: 0,
      },
      reducedMotion: false,
    };
  }

  const drawScene = useCallback((dtSec: number) => {
    const canvas = canvasRef.current;
    const sim = simRef.current;
    if (!canvas || !sim) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!sim.atlas) {
      sim.atlas = buildSpriteAtlas();
    }
    const atlas = sim.atlas;

    const dpr = clamp(window.devicePixelRatio || 1, 1, MAX_DPR);
    const cssW = canvas.width / dpr;
    const cssH = canvas.height / dpr;
    if (cssW <= 0 || cssH <= 0) return;

    const smoothRate = 1 - Math.exp(-dtSec * 7.5);
    const ptr = sim.pointer;
    ptr.smoothNx = lerp(ptr.smoothNx, ptr.active ? ptr.nx : 0, smoothRate);
    ptr.smoothNy = lerp(ptr.smoothNy, ptr.active ? ptr.ny : 0, smoothRate);
    ptr.smoothPx = lerp(ptr.smoothPx, ptr.px, smoothRate);
    ptr.smoothPy = lerp(ptr.smoothPy, ptr.py, smoothRate);
    ptr.influence = lerp(ptr.influence, ptr.active ? 1 : 0, smoothRate);

    const activeHover = hoveredRef.current;
    const activeSel = selectedRef.current;
    (['me', 'partner', 'shared'] as const).forEach((z) => {
      const target = activeSel === z ? 1 : activeHover === z ? 0.72 : 0;
      sim.zoneHighlight[z] = lerp(sim.zoneHighlight[z], target, smoothRate);
    });

    const metrics = computeSceneMetrics(
      cssW,
      cssH,
      dpr,
      sim.timeSec,
      ptr.smoothNx,
      ptr.smoothNy,
      compactRef.current,
    );
    sim.metrics = metrics;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Pure Obsidian Void (#030303) + ultra-subtle dark silver monochrome core ambient glow
    ctx.fillStyle = '#030303';
    ctx.fillRect(0, 0, cssW, cssH);

    const drawCoreAmbient = (cx: number, cy: number, r: number, highlight: number) => {
      const amb = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.85);
      amb.addColorStop(0, rgbaStr(C_SILVER_ICE, 0.068 + highlight * 0.032));
      amb.addColorStop(0.45, rgbaStr(C_SILVER_MID, 0.024 + highlight * 0.012));
      amb.addColorStop(1, 'rgba(3,3,3,0)');
      ctx.fillStyle = amb;
      ctx.fillRect(0, 0, cssW, cssH);
    };

    drawCoreAmbient(metrics.me.x, metrics.me.y, metrics.me.radius, sim.zoneHighlight.me);
    drawCoreAmbient(metrics.partner.x, metrics.partner.y, metrics.partner.radius, sim.zoneHighlight.partner);

    // 2. Crisp Parallax Deep Monochrome Starfield
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of sim.bgStars) {
      const px = s.nx * cssW - ptr.smoothNx * 11 * s.depth;
      const py = s.ny * cssH - ptr.smoothNy * 8 * s.depth;
      const twinkle = 0.65 + 0.35 * Math.sin(sim.timeSec * s.speed + s.phase);
      ctx.fillStyle = rgbaStr(s.color, s.alpha * twinkle);
      ctx.fillRect(px - s.size * 0.5, py - s.size * 0.5, s.size, s.size);
    }

    // 3. Four Delicate 4-Point Diffraction Hero Stars
    for (const hs of sim.heroStars) {
      const hx = hs.nx * cssW - ptr.smoothNx * 16 * hs.depth;
      const hy = hs.ny * cssH - ptr.smoothNy * 12 * hs.depth;
      const pulse = 0.85 + 0.15 * Math.sin(sim.timeSec * 1.25 + hs.phase);
      const len = hs.size * pulse;

      const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, len * 0.85);
      hg.addColorStop(0, rgbaStr(hs.color, 0.68));
      hg.addColorStop(0.32, rgbaStr(C_SILVER_ICE, 0.14));
      hg.addColorStop(1, rgbaStr(C_SILVER_ICE, 0));
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(hx, hy, len * 0.85, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = rgbaStr(hs.color, 0.8 * pulse);
      ctx.lineWidth = 0.72;
      ctx.beginPath();
      ctx.moveTo(hx - len, hy);
      ctx.lineTo(hx + len, hy);
      ctx.moveTo(hx, hy - len);
      ctx.lineTo(hx, hy + len);
      ctx.stroke();

      const dLen = len * 0.36;
      ctx.strokeStyle = rgbaStr(C_SILVER_ICE, 0.28 * pulse);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(hx - dLen, hy - dLen);
      ctx.lineTo(hx + dLen, hy + dLen);
      ctx.moveTo(hx - dLen, hy + dLen);
      ctx.lineTo(hx + dLen, hy - dLen);
      ctx.stroke();

      ctx.fillStyle = rgbaStr(C_WHITE, 0.96);
      ctx.fillRect(hx - 0.9, hy - 0.9, 1.8, 1.8);
    }
    ctx.restore();

    const tiltDeltaX = ptr.smoothNy * 0.14;
    const tiltDeltaZ = ptr.smoothNx * 0.08;

    // 4. Concentric Ultra-Thin 0.5px Dashed Framing Orbital Rings (Astronomical Instrument)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const sysCx = metrics.sharedCenter.x;
    const sysCy = metrics.sharedCenter.y;
    const sysRxOuter = Math.max(metrics.sharedCenter.rx * 2.15, cssW * 0.44);
    const sysRyOuter = Math.max(metrics.me.radius * 1.18, cssH * 0.4);

    // Outer framing system rings
    ctx.lineWidth = 0.5;
    ctx.setLineDash([2, 6]);
    ctx.strokeStyle = rgbaStr(C_SILVER_ICE, 0.085);
    ctx.beginPath();
    ctx.ellipse(sysCx, sysCy, sysRxOuter, sysRyOuter, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([1.5, 5]);
    ctx.strokeStyle = rgbaStr(C_PLATINUM, 0.055);
    ctx.beginPath();
    ctx.ellipse(sysCx, sysCy, sysRxOuter * 0.85, sysRyOuter * 0.84, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Inner shared-zone framing ellipse (subtle resting guide, sharp highlight on hover/select)
    const sharedGlow = sim.zoneHighlight.shared;
    ctx.setLineDash([3, 6]);
    ctx.strokeStyle = rgbaStr(C_SILVER_ICE, 0.065 + sharedGlow * 0.34);
    ctx.lineWidth = sharedGlow > 0.05 ? 0.75 : 0.5;
    ctx.beginPath();
    ctx.ellipse(
      sysCx,
      sysCy,
      metrics.sharedCenter.rx * 0.94,
      metrics.sharedCenter.ry * 0.94,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();

    // 5. Tidal Bridge Gossamer Filament Geometry ("Общие моменты")
    const bridgeStartA = projectGalaxyPoint(
      metrics.me,
      0.58,
      -0.38,
      0,
      tiltDeltaX,
      tiltDeltaZ,
    );
    const bridgeEndA = projectGalaxyPoint(
      metrics.partner,
      -0.58,
      0.36,
      0,
      tiltDeltaX,
      -tiltDeltaZ,
    );
    const bridgeStartB = projectGalaxyPoint(
      metrics.partner,
      -0.54,
      -0.42,
      0,
      tiltDeltaX,
      -tiltDeltaZ,
    );
    const bridgeEndB = projectGalaxyPoint(
      metrics.me,
      0.56,
      0.42,
      0,
      tiltDeltaX,
      tiltDeltaZ,
    );

    const spanX = metrics.partner.x - metrics.me.x;
    const archH = metrics.me.radius * 0.56;

    const getFilamentPoints = (spec: BridgeFilamentSpec) => {
      const isA = spec.stream === 0;
      const p0 = isA ? bridgeStartA : bridgeStartB;
      const p3 = isA ? bridgeEndA : bridgeEndB;

      const baseC1x = isA
        ? metrics.me.x + spanX * (0.34 + spec.offsetFactor * 0.08)
        : metrics.partner.x - spanX * (0.34 - spec.offsetFactor * 0.08);
      const baseC1y = isA
        ? metrics.me.y - archH * 1.08 * spec.archFactor + ptr.smoothNy * 14 + spec.offsetFactor * 26
        : metrics.partner.y + archH * 1.05 * spec.archFactor - ptr.smoothNy * 12 + spec.offsetFactor * 24;

      const baseC2x = isA
        ? metrics.me.x + spanX * (0.66 - spec.offsetFactor * 0.08)
        : metrics.partner.x - spanX * (0.66 + spec.offsetFactor * 0.08);
      const baseC2y = isA
        ? metrics.partner.y - archH * 0.52 * spec.archFactor - ptr.smoothNy * 10 + spec.offsetFactor * 22
        : metrics.me.y + archH * 0.48 * spec.archFactor + ptr.smoothNy * 10 + spec.offsetFactor * 22;

      return {
        x0: p0.x,
        y0: p0.y,
        c1x: baseC1x,
        c1y: baseC1y,
        c2x: baseC2x,
        c2y: baseC2y,
        x1: p3.x,
        y1: p3.y,
      };
    };

    const filamentCurves = sim.bridgeFilaments.map((spec) => ({
      spec,
      pts: getFilamentPoints(spec),
    }));

    const signalScore =
      countsRef.current.shared +
      countsRef.current.bridges * 2 +
      countsRef.current.cases;
    const extraBridgeRatio = clamp(signalScore / 24, 0, 1);

    // Draw 8 razor-thin (0.45px–0.66px) gossamer curved stellar filament arcs
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const { spec, pts } of filamentCurves) {
      const shimmer = 0.82 + 0.18 * Math.sin(sim.timeSec * 0.9 + spec.phase);
      const peakAlpha = (spec.alpha + sharedGlow * 0.16) * shimmer;

      const grad = ctx.createLinearGradient(pts.x0, pts.y0, pts.x1, pts.y1);
      grad.addColorStop(0, rgbaStr(C_SILVER_MID, 0));
      grad.addColorStop(0.14, rgbaStr(C_SILVER_ICE, peakAlpha * 0.45));
      grad.addColorStop(0.5, rgbaStr(C_WHITE, peakAlpha));
      grad.addColorStop(0.86, rgbaStr(C_SILVER_ICE, peakAlpha * 0.45));
      grad.addColorStop(1, rgbaStr(C_SILVER_MID, 0));

      ctx.strokeStyle = grad;
      ctx.lineWidth = spec.width + sharedGlow * 0.18;
      ctx.beginPath();
      ctx.moveTo(pts.x0, pts.y0);
      ctx.bezierCurveTo(pts.c1x, pts.c1y, pts.c2x, pts.c2y, pts.x1, pts.y1);
      ctx.stroke();
    }
    // Optional Classic edition soft luminous dual-stream ribbon bridge
    if (classicRibbonRef.current) {
      const ribbons = filamentCurves.filter((_, idx) => idx === 0 || idx === 4);
      for (const { pts } of ribbons) {
        const rg = ctx.createLinearGradient(pts.x0, pts.y0, pts.x1, pts.y1);
        rg.addColorStop(0, 'rgba(255,255,255,0)');
        rg.addColorStop(0.25, 'rgba(220,224,232,0.14)');
        rg.addColorStop(0.5, 'rgba(255,255,255,0.22)');
        rg.addColorStop(0.75, 'rgba(220,224,232,0.14)');
        rg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = rg;
        ctx.lineWidth = 14 + sharedGlow * 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pts.x0, pts.y0);
        ctx.bezierCurveTo(pts.c1x, pts.c1y, pts.c2x, pts.c2y, pts.x1, pts.y1);
        ctx.stroke();

        ctx.strokeStyle = rg;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(pts.x0, pts.y0);
        ctx.bezierCurveTo(pts.c1x, pts.c1y, pts.c2x, pts.c2y, pts.x1, pts.y1);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Helper to render one inclined M31 logarithmic spiral galaxy in Pure Obsidian Monochrome
    const drawGalaxy = (
      model: GalaxyModel,
      center: GalaxyCenter,
      highlight: number,
    ) => {
      const localTiltDelta = model.zone === 'me' ? tiltDeltaZ : -tiltDeltaZ;
      const coreGlowScale = 1 + highlight * 0.12;

      // A. Subtle elliptical disc glow & delicate 0.5px dashed concentric core orbital arcs
      ctx.save();
      ctx.translate(center.x, center.y);
      ctx.rotate(center.rollZ + localTiltDelta);
      const ySquash = Math.max(0.28, Math.cos(center.tiltX + tiltDeltaX));
      ctx.scale(1, ySquash);

      ctx.globalCompositeOperation = 'screen';
      const discGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, center.radius * 1.12);
      discGrad.addColorStop(0, rgbaStr(C_PLATINUM, 0.2 + highlight * 0.08));
      discGrad.addColorStop(0.24, rgbaStr(C_SILVER_ICE, 0.085 + highlight * 0.04));
      discGrad.addColorStop(0.58, rgbaStr(C_SILVER_MID, 0.03 + highlight * 0.02));
      discGrad.addColorStop(1, rgbaStr(C_SILVER_MID, 0));
      ctx.fillStyle = discGrad;
      ctx.beginPath();
      ctx.arc(0, 0, center.radius * 1.12, 0, Math.PI * 2);
      ctx.fill();

      // Delicate 0.5px dashed concentric instrument rings around each core
      ctx.globalCompositeOperation = 'lighter';
      const ringSpecs = [
        { mult: 0.46, dash: [1.5, 5], baseAlpha: 0.075 },
        { mult: 0.82, dash: [2, 6], baseAlpha: 0.065 },
        { mult: 1.08, dash: [3, 6], baseAlpha: 0.08 + highlight * 0.36 },
      ];
      for (const rs of ringSpecs) {
        ctx.setLineDash(rs.dash);
        ctx.strokeStyle = rgbaStr(C_SILVER_ICE, rs.baseAlpha + highlight * 0.12);
        ctx.lineWidth = (rs.mult > 1 && highlight > 0.05 ? 0.75 : 0.5) / Math.sqrt(ySquash);
        ctx.beginPath();
        ctx.arc(0, 0, center.radius * rs.mult, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // B. Project all particles and separate back / dust / foreground
      const backStars: Array<{ pt: ProjectedPoint; p: GalaxyParticle; alpha: number }> = [];
      const dustLanes: Array<{ pt: ProjectedPoint; p: GalaxyParticle; alpha: number }> = [];
      const frontStars: Array<{ pt: ProjectedPoint; p: GalaxyParticle; alpha: number }> = [];

      for (const p of model.particles) {
        const angle = p.baseAngle + sim.timeSec * p.angularSpeed;
        const rx = Math.cos(angle) * p.baseRadius;
        const ry = Math.sin(angle) * p.baseRadius;
        const pt = projectGalaxyPoint(
          center,
          rx,
          ry,
          p.zOffset,
          tiltDeltaX,
          localTiltDelta,
        );
        const twinkle = 0.72 + 0.28 * Math.sin(sim.timeSec * p.twinkleSpeed + p.twinklePhase);
        const alpha = p.alpha * twinkle * (0.92 + highlight * 0.24);
        const item = { pt, p, alpha };

        if (p.kind === 'dust') {
          dustLanes.push(item);
        } else if (pt.depth < -0.04) {
          backStars.push(item);
        } else {
          frontStars.push(item);
        }
      }

      const drawParticleList = (
        list: Array<{ pt: ProjectedPoint; p: GalaxyParticle; alpha: number }>,
        composite: GlobalCompositeOperation,
      ) => {
        ctx.save();
        ctx.globalCompositeOperation = composite;
        for (const { pt, p, alpha } of list) {
          if (p.kind === 'dust') {
            const sz = p.size * pt.scale;
            ctx.globalAlpha = clamp(alpha, 0, 0.9);
            ctx.drawImage(atlas.dust, pt.x - sz, pt.y - sz, sz * 2, sz * 2);
            continue;
          }
          if (p.kind === 'glint') {
            const sz = p.size * pt.scale * 2.5;
            ctx.globalAlpha = clamp(alpha, 0, 1);
            ctx.drawImage(atlas.glint, pt.x - sz, pt.y - sz, sz * 2, sz * 2);
            continue;
          }
          if (p.kind === 'bright') {
            const sz = p.size * pt.scale * 2.15;
            ctx.globalAlpha = clamp(alpha * 0.9, 0, 1);
            ctx.drawImage(atlas.glowSharp, pt.x - sz, pt.y - sz, sz * 2, sz * 2);
            const dot = Math.max(0.65, p.size * pt.scale * 0.55);
            ctx.globalAlpha = 1;
            ctx.fillStyle = rgbaStr(C_WHITE, alpha);
            ctx.fillRect(pt.x - dot * 0.5, pt.y - dot * 0.5, dot, dot);
            continue;
          }
          // Razor-sharp pinpoint star
          const s = Math.max(0.5, p.size * pt.scale);
          ctx.globalAlpha = 1;
          ctx.fillStyle = rgbaStr(p.color, alpha);
          ctx.fillRect(pt.x - s * 0.5, pt.y - s * 0.5, s, s);
        }
        ctx.restore();
      };

      // Back half stars -> Balanced white-hot core -> Dark dust-lane extinction arcs -> Foreground arm stars
      drawParticleList(backStars, 'lighter');

      // Brightened, balanced white-hot galactic core
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bloomSize = center.radius * 0.44 * coreGlowScale;
      ctx.globalAlpha = 0.48 + highlight * 0.12;
      ctx.drawImage(
        atlas.coreBloom,
        center.x - bloomSize,
        center.y - bloomSize,
        bloomSize * 2,
        bloomSize * 2,
      );
      const hotSize = center.radius * 0.19 * coreGlowScale;
      ctx.globalAlpha = 0.88 + highlight * 0.1;
      ctx.drawImage(
        atlas.coreHot,
        center.x - hotSize,
        center.y - hotSize,
        hotSize * 2,
        hotSize * 2,
      );
      ctx.restore();

      // Dark dust-lane extinction arcs silhouetted against bulge & back arms
      drawParticleList(dustLanes, 'source-over');

      // Foreground luminous spiral arm pinpoint stars & diffraction glints
      drawParticleList(frontStars, 'lighter');
    };

    // 6. Render Left Galaxy ("Ты") & Right Galaxy ("Близкий человек")
    drawGalaxy(sim.meGalaxy, metrics.me, sim.zoneHighlight.me);
    drawGalaxy(sim.partnerGalaxy, metrics.partner, sim.zoneHighlight.partner);

    // 7. Render Dense Shimmering Streams of Crisp Pinpoint Stars along the 8 Gossamer Filaments
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const attractRadius = Math.max(85, metrics.me.radius * 0.95);

    for (const bp of sim.bridgeParticles) {
      if (bp.extra && bp.phase / (Math.PI * 2) > extraBridgeRatio) {
        continue;
      }

      const progress = (bp.t + sim.timeSec * bp.speed) % 1;
      const curve = filamentCurves[bp.filamentIdx];
      const pts = curve.pts;
      const sample = evalCubicBezier(
        pts.x0,
        pts.y0,
        pts.c1x,
        pts.c1y,
        pts.c2x,
        pts.c2y,
        pts.x1,
        pts.y1,
        progress,
      );

      const tLen = Math.hypot(sample.tx, sample.ty) || 1;
      const nx = -sample.ty / tLen;
      const ny = sample.tx / tLen;

      // Tightly braided stream envelope around each gossamer filament
      const envelope = Math.sin(progress * Math.PI);
      const ribbonSpread = (1.6 + envelope * 6.5) * bp.lateralOffset;
      let px = sample.x + nx * ribbonSpread;
      let py = sample.y + ny * ribbonSpread;

      let attractFlare = 0;
      if (ptr.influence > 0.02) {
        const dx = ptr.smoothPx - px;
        const dy = ptr.smoothPy - py;
        const dist = Math.hypot(dx, dy);
        if (dist < attractRadius && dist > 0.5) {
          const pull = Math.pow(1 - dist / attractRadius, 1.5) * 0.42 * ptr.influence;
          px += dx * pull;
          py += dy * pull;
          attractFlare = pull;
        }
      }

      const twinkle = 0.68 + 0.32 * Math.sin(sim.timeSec * 2.2 + bp.phase);
      const alpha =
        bp.alpha *
        (0.18 + 0.82 * envelope) *
        twinkle *
        (0.92 + sharedGlow * 0.38 + attractFlare * 0.65);

      if (bp.glint) {
        const gs = (bp.size + attractFlare * 1.8) * 2.3;
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.drawImage(atlas.glint, px - gs, py - gs, gs * 2, gs * 2);
      } else if (bp.featured) {
        const hs = (bp.size + attractFlare * 1.4) * 2.1;
        ctx.globalAlpha = clamp(alpha * 0.88, 0, 1);
        ctx.drawImage(atlas.glowSharp, px - hs, py - hs, hs * 2, hs * 2);
        const dot = Math.max(0.65, bp.size * 0.65);
        ctx.globalAlpha = 1;
        ctx.fillStyle = rgbaStr(C_WHITE, alpha);
        ctx.fillRect(px - dot * 0.5, py - dot * 0.5, dot, dot);
      } else {
        const dot = Math.max(0.5, bp.size);
        ctx.globalAlpha = 1;
        ctx.fillStyle = rgbaStr(bp.color, alpha);
        ctx.fillRect(px - dot * 0.5, py - dot * 0.5, dot, dot);
      }
    }
    ctx.restore();

    // 8. Crisp Monochrome Russian Labels below each zone
    const drawLabel = (
      text: string,
      x: number,
      y: number,
      highlight: number,
    ) => {
      ctx.save();
      const fontSize = compactRef.current ? 11.5 : 12.5;
      ctx.font = `500 ${fontSize}px "Onest Variable", "Onest", system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const baseColor = lerpColor(C_SILVER_ICE, C_WHITE, highlight);
      const alpha = 0.66 + highlight * 0.32;

      ctx.shadowColor = 'rgba(3, 3, 3, 0.96)';
      ctx.shadowBlur = 8;
      ctx.fillStyle = rgbaStr(baseColor, alpha);
      ctx.fillText(text, x, y);
      ctx.restore();
    };

    const sideLabelOffset = metrics.me.radius * 0.72 + (compactRef.current ? 16 : 20);
    const leftLabelY = clamp(metrics.me.y + sideLabelOffset, 24, cssH - 18);
    const rightLabelY = clamp(metrics.partner.y + sideLabelOffset, 24, cssH - 18);
    const sharedLabelY = clamp(
      metrics.sharedCenter.y + metrics.me.radius * 0.62 + (compactRef.current ? 14 : 18),
      24,
      cssH - 18,
    );

    drawLabel(labelsRef.current.myLabel, metrics.me.x, leftLabelY, sim.zoneHighlight.me);
    drawLabel('Общие моменты', metrics.sharedCenter.x, sharedLabelY, sim.zoneHighlight.shared);
    drawLabel(labelsRef.current.partnerLabel, metrics.partner.x, rightLabelY, sim.zoneHighlight.partner);

    ctx.restore();
  }, []);

  // Setup ResizeObserver + synchronous resize redraw + animation loop
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    const sim = simRef.current;
    if (!container || !canvas || !sim) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    sim.reducedMotion = motionQuery.matches;

    const handleMotionChange = (e: MediaQueryListEvent) => {
      sim.reducedMotion = e.matches;
      drawScene(0.016);
    };
    motionQuery.addEventListener('change', handleMotionChange);

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = clamp(window.devicePixelRatio || 1, 1, MAX_DPR);
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      // Synchronous redraw so canvas is never blank on resize or reduced-motion
      drawScene(0);
    };

    resize();

    const ro = new ResizeObserver(() => {
      resize();
    });
    ro.observe(container);
    window.addEventListener('resize', resize);

    let rafId = 0;
    const tick = (nowMs: number) => {
      if (sim.lastFrameMs === 0) {
        sim.lastFrameMs = nowMs;
      }
      const rawDt = (nowMs - sim.lastFrameMs) / 1000;
      sim.lastFrameMs = nowMs;
      const dtSec = clamp(rawDt, 0, 0.05);

      if (!pausedRef.current && !sim.reducedMotion) {
        sim.timeSec += dtSec;
      }
      drawScene(dtSec);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', resize);
      motionQuery.removeEventListener('change', handleMotionChange);
    };
  }, [drawScene]);

  const updatePointerFromEvent = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      const sim = simRef.current;
      if (!canvas || !sim) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const x = clientX - rect.left;
      const y = clientY - rect.top;
      sim.pointer.active = true;
      sim.pointer.px = x;
      sim.pointer.py = y;
      sim.pointer.nx = clamp((x / rect.width) * 2 - 1, -1, 1);
      sim.pointer.ny = clamp((y / rect.height) * 2 - 1, -1, 1);

      if (sim.metrics) {
        const hit = hitTestZone(x, y, sim.metrics);
        setHoveredZone((prev) => (prev === hit ? prev : hit));
      }
    },
    [],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      updatePointerFromEvent(e.clientX, e.clientY);
    },
    [updatePointerFromEvent],
  );

  const handlePointerLeave = useCallback(() => {
    const sim = simRef.current;
    if (sim) {
      sim.pointer.active = false;
    }
    setHoveredZone(null);
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      updatePointerFromEvent(e.clientX, e.clientY);
      const canvas = canvasRef.current;
      const sim = simRef.current;
      if (!canvas || !sim || !sim.metrics) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const hit = hitTestZone(x, y, sim.metrics);
      if (hit) {
        setSelectedZone(hit);
        onSelectZoneRef.current?.(hit);
      }
    },
    [updatePointerFromEvent],
  );

  const resolvedHeight =
    height !== undefined
      ? typeof height === 'number'
        ? `${height}px`
        : height
      : compact
        ? '320px'
        : '440px';

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        height: resolvedHeight,
        backgroundColor: '#030303',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: '18px',
        overflow: 'hidden',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      <canvas
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onPointerCancel={handlePointerLeave}
        onPointerDown={handlePointerDown}
        role="img"
        aria-label={`${myLabel}, Общие моменты, ${partnerLabel}`}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          cursor: hoveredZone ? 'pointer' : 'default',
          touchAction: 'pan-y',
        }}
      />

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsPaused((prev) => !prev);
        }}
        style={{
          position: 'absolute',
          top: compact ? '10px' : '12px',
          right: compact ? '10px' : '12px',
          zIndex: 2,
          padding: '4px 11px',
          borderRadius: '999px',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          backgroundColor: 'rgba(10, 10, 12, 0.72)',
          color: 'rgba(244, 245, 248, 0.82)',
          fontSize: '11px',
          fontWeight: 500,
          lineHeight: '16px',
          letterSpacing: '0.02em',
          cursor: 'pointer',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
        }}
      >
        {isPaused ? 'Старт' : 'Пауза'}
      </button>
    </div>
  );
};

export default DuoTwinGalaxiesCanvas;
