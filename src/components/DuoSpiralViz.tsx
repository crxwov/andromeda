import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface DuoSpiralMetric {
  id: string;
  label: string;
  count: number;
  color?: string;
  detail?: string;
}

export interface DuoSpiralVizProps {
  title?: string;
  metrics: DuoSpiralMetric[];
  totalMessages?: number;
  totalBridges?: number;
  totalCases?: number;
  totalPerspectives?: number;
  totalShared?: number;
  onSelectMetric?: (id: string) => void;
  compact?: boolean;
}

interface Point {
  x: number;
  y: number;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface SectorGeometry {
  metric: DuoSpiralMetric;
  lobe: 'upper' | 'lower';
  hub: Point;
  startAngle: number;
  endAngle: number;
  midAngle: number;
  spanStart: number;
  spanEnd: number;
  rInner: number;
  rOuter: number;
  anchor: Point;
  elbow: Point;
  labelPos: Point;
  align: 'left' | 'right';
  colorRgb: RGB;
  startColorRgb: RGB;
  endColorRgb: RGB;
  labelBounds: { x: number; y: number; w: number; h: number };
}

interface ConstellationNode {
  xNorm: number;
  yNorm: number;
  radius: number;
  phase: number;
  connectTo: number | null;
}

interface PointerState {
  x: number;
  y: number;
  targetStrength: number;
  smoothX: number;
  smoothY: number;
  smoothStrength: number;
}

const UPPER_LOBE_IDS = new Set(['bridge', 'cases', 'messenger', 'perspectives']);
const LOWER_LOBE_IDS = new Set(['shared', 'insights']);

const UPPER_RAMP: RGB[] = [
  { r: 158, g: 46, b: 62 },   // deep crimson
  { r: 204, g: 94, b: 64 },   // terracotta
  { r: 214, g: 138, b: 86 },  // copper
  { r: 86, g: 148, b: 162 },  // dusty cyan
];

const LOWER_RAMP: RGB[] = [
  { r: 48, g: 82, b: 132 },   // deep cobalt
  { r: 78, g: 118, b: 148 },  // steel teal
  { r: 214, g: 148, b: 70 },  // warm amber
  { r: 238, g: 218, b: 174 }, // luminous ivory
];

const CONSTELLATION_NODES: ConstellationNode[] = [
  { xNorm: 0.08, yNorm: 0.16, radius: 1.3, phase: 0.2, connectTo: 1 },
  { xNorm: 0.15, yNorm: 0.26, radius: 1.0, phase: 1.4, connectTo: 2 },
  { xNorm: 0.11, yNorm: 0.41, radius: 1.4, phase: 2.6, connectTo: null },
  { xNorm: 0.88, yNorm: 0.14, radius: 1.2, phase: 0.9, connectTo: 4 },
  { xNorm: 0.93, yNorm: 0.29, radius: 1.5, phase: 2.1, connectTo: 5 },
  { xNorm: 0.85, yNorm: 0.39, radius: 1.0, phase: 3.3, connectTo: null },
  { xNorm: 0.09, yNorm: 0.72, radius: 1.2, phase: 1.7, connectTo: 7 },
  { xNorm: 0.17, yNorm: 0.85, radius: 1.5, phase: 2.9, connectTo: 8 },
  { xNorm: 0.26, yNorm: 0.91, radius: 1.0, phase: 4.1, connectTo: null },
  { xNorm: 0.91, yNorm: 0.68, radius: 1.3, phase: 0.6, connectTo: 10 },
  { xNorm: 0.86, yNorm: 0.83, radius: 1.1, phase: 2.4, connectTo: 11 },
  { xNorm: 0.76, yNorm: 0.9, radius: 1.4, phase: 3.8, connectTo: null },
  { xNorm: 0.46, yNorm: 0.09, radius: 1.1, phase: 1.1, connectTo: 13 },
  { xNorm: 0.56, yNorm: 0.12, radius: 1.3, phase: 2.7, connectTo: null },
  { xNorm: 0.44, yNorm: 0.91, radius: 1.1, phase: 3.5, connectTo: 15 },
  { xNorm: 0.55, yNorm: 0.89, radius: 1.4, phase: 0.4, connectTo: null },
  { xNorm: 0.28, yNorm: 0.11, radius: 1.0, phase: 4.8, connectTo: null },
  { xNorm: 0.72, yNorm: 0.1, radius: 1.2, phase: 5.2, connectTo: null },
  { xNorm: 0.24, yNorm: 0.62, radius: 0.9, phase: 1.9, connectTo: null },
  { xNorm: 0.78, yNorm: 0.52, radius: 0.9, phase: 4.4, connectTo: null },
];

function parseHexColor(hex?: string): RGB | null {
  if (!hex) return null;
  const cleaned = hex.trim().replace(/^#/, '');
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return { r, g, b };
  }
  if (cleaned.length === 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return { r, g, b };
  }
  return null;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function sampleRamp(ramp: RGB[], t: number): RGB {
  const clamped = clamp(t, 0, 1);
  const scaled = clamped * (ramp.length - 1);
  const idx = Math.floor(scaled);
  const next = Math.min(idx + 1, ramp.length - 1);
  const frac = scaled - idx;
  return {
    r: Math.round(lerp(ramp[idx].r, ramp[next].r, frac)),
    g: Math.round(lerp(ramp[idx].g, ramp[next].g, frac)),
    b: Math.round(lerp(ramp[idx].b, ramp[next].b, frac)),
  };
}

function rgba(c: RGB, alpha: number): string {
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function cubicBezierPoint(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

function partitionMetrics(metrics: DuoSpiralMetric[]): {
  upper: DuoSpiralMetric[];
  lower: DuoSpiralMetric[];
} {
  const upper: DuoSpiralMetric[] = [];
  const lower: DuoSpiralMetric[] = [];
  const unmapped: DuoSpiralMetric[] = [];

  for (const m of metrics) {
    if (UPPER_LOBE_IDS.has(m.id)) {
      upper.push(m);
    } else if (LOWER_LOBE_IDS.has(m.id)) {
      lower.push(m);
    } else {
      unmapped.push(m);
    }
  }

  for (const m of unmapped) {
    if (upper.length <= lower.length + 1) {
      upper.push(m);
    } else {
      lower.push(m);
    }
  }

  // Ensure both lobes always have visual representation if metrics were heavily skewed
  if (upper.length === 0 && lower.length > 1) {
    const split = Math.ceil(lower.length / 2);
    return { upper: lower.slice(0, split), lower: lower.slice(split) };
  }
  if (lower.length === 0 && upper.length > 1) {
    const split = Math.ceil(upper.length / 2);
    return { upper: upper.slice(0, split), lower: upper.slice(split) };
  }

  return { upper, lower };
}

function spiralRadiusAt(
  theta: number,
  startTheta: number,
  endTheta: number,
  rMin: number,
  rMax: number
): number {
  const span = Math.max(0.001, endTheta - startTheta);
  const progress = clamp((theta - startTheta) / span, 0, 1);
  return lerp(rMin, rMax, Math.pow(progress, 0.88));
}

function resolveLabelCollisions(sectors: SectorGeometry[], minY: number, maxY: number, minGap: number): void {
  const bySide: { left: SectorGeometry[]; right: SectorGeometry[] } = { left: [], right: [] };
  for (const s of sectors) {
    bySide[s.align].push(s);
  }

  (['left', 'right'] as const).forEach((side) => {
    const list = bySide[side].sort((a, b) => a.labelPos.y - b.labelPos.y);
    if (list.length === 0) return;

    const effectiveGap =
      list.length > 1 ? Math.min(minGap, Math.max(20, (maxY - minY) / (list.length - 1))) : minGap;

    list[0].labelPos.y = clamp(list[0].labelPos.y, minY, maxY);
    for (let i = 1; i < list.length; i++) {
      list[i].labelPos.y = Math.max(list[i].labelPos.y, list[i - 1].labelPos.y + effectiveGap);
    }

    if (list[list.length - 1].labelPos.y > maxY) {
      list[list.length - 1].labelPos.y = maxY;
      for (let i = list.length - 2; i >= 0; i--) {
        list[i].labelPos.y = Math.min(list[i].labelPos.y, list[i + 1].labelPos.y - effectiveGap);
      }
    }

    for (let i = 0; i < list.length; i++) {
      list[i].labelPos.y = clamp(list[i].labelPos.y, minY, maxY);
    }
  });
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return {
    r: Math.round(lerp(a.r, b.r, t)),
    g: Math.round(lerp(a.g, b.g, t)),
    b: Math.round(lerp(a.b, b.b, t)),
  };
}

function buildSectors(
  width: number,
  height: number,
  compact: boolean,
  upperMetrics: DuoSpiralMetric[],
  lowerMetrics: DuoSpiralMetric[]
): {
  upperHub: Point;
  lowerHub: Point;
  baseRadius: number;
  sectors: SectorGeometry[];
} {
  const cx = width * 0.5;
  const cy = height * 0.5 + (compact ? 10 : 12);
  const minDim = Math.min(width, height);
  const sideReserve = width < 480 ? 84 : width < 640 ? 110 : 136;
  const maxRadiusForWidth = Math.max(44, (width - sideReserve * 2) / 3.25);
  const maxRadiusForHeight = minDim * (compact ? 0.252 : 0.262);
  const baseRadius = clamp(Math.min(maxRadiusForWidth, maxRadiusForHeight), 48, 134);

  const offsetX = baseRadius * 0.58;
  const offsetY = baseRadius * 0.52;
  const upperHub: Point = { x: cx - offsetX, y: cy - offsetY };
  const lowerHub: Point = { x: cx + offsetX, y: cy + offsetY };

  const sectors: SectorGeometry[] = [];
  const labelPaddingX = compact ? 16 : 24;
  const outerBoundX = baseRadius * 1.66 + labelPaddingX;
  const leftTextX = Math.max(12, cx - outerBoundX);
  const rightTextX = Math.min(width - 12, cx + outerBoundX);

  const buildLobe = (
    list: DuoSpiralMetric[],
    lobe: 'upper' | 'lower',
    hub: Point,
    startAngle: number,
    endAngle: number,
    ramp: RGB[]
  ) => {
    if (list.length === 0) return;
    const weights = list.map((m) => 1 + Math.log1p(Math.max(0, m.count)) * 0.36);
    const totalWeight = weights.reduce((acc, w) => acc + w, 0);
    const totalAngle = endAngle - startAngle;
    const gap = Math.min(0.068, totalAngle * 0.026);
    const usableAngle = Math.max(0.2, totalAngle - gap * Math.max(0, list.length - 1));

    const rInnerBase = baseRadius * 0.25;
    const rOuterMax = baseRadius * 1.08;

    let cursor = startAngle;
    list.forEach((metric, index) => {
      const sliceAngle = (weights[index] / totalWeight) * usableAngle;
      const segStart = cursor;
      const segEnd = cursor + sliceAngle;
      const midAngle = (segStart + segEnd) * 0.5;
      cursor = segEnd + gap;

      const tMid = list.length === 1 ? 0.5 : index / (list.length - 1);
      const tStart = list.length === 1 ? 0.18 : clamp(tMid - 0.45 / list.length, 0, 1);
      const tEnd = list.length === 1 ? 0.82 : clamp(tMid + 0.45 / list.length, 0, 1);

      const customRgb = parseHexColor(metric.color);
      const rampMid = sampleRamp(ramp, tMid);
      const rampStart = sampleRamp(ramp, tStart);
      const rampEnd = sampleRamp(ramp, tEnd);

      const colorRgb = customRgb ? mixRgb(rampMid, customRgb, 0.68) : rampMid;
      const startColorRgb = customRgb ? mixRgb(rampStart, customRgb, 0.55) : rampStart;
      const endColorRgb = customRgb ? mixRgb(rampEnd, customRgb, 0.55) : rampEnd;

      const rMidOuter = spiralRadiusAt(midAngle, startAngle, endAngle, baseRadius * 0.54, rOuterMax);
      const rMidInner = spiralRadiusAt(midAngle, startAngle, endAngle, rInnerBase, baseRadius * 0.47);

      const anchor: Point = {
        x: hub.x + Math.cos(midAngle) * (rMidOuter + 8),
        y: hub.y + Math.sin(midAngle) * (rMidOuter + 8),
      };

      const align: 'left' | 'right' = anchor.x < cx ? 'left' : 'right';
      const elbowOut = baseRadius * 0.24;
      const elbow: Point = {
        x: anchor.x + Math.cos(midAngle) * elbowOut,
        y: anchor.y + Math.sin(midAngle) * elbowOut,
      };

      const minEdgeMargin = width < 480 ? 74 : 96;
      const targetX =
        align === 'left'
          ? clamp(Math.min(elbow.x - 14, leftTextX + 42), minEdgeMargin, cx - baseRadius * 1.38)
          : clamp(Math.max(elbow.x + 14, rightTextX - 42), cx + baseRadius * 1.38, width - minEdgeMargin);

      const labelPos: Point = {
        x: targetX,
        y: elbow.y,
      };

      sectors.push({
        metric,
        lobe,
        hub,
        startAngle: segStart,
        endAngle: segEnd,
        midAngle,
        spanStart: startAngle,
        spanEnd: endAngle,
        rInner: rMidInner,
        rOuter: rMidOuter,
        anchor,
        elbow,
        labelPos,
        align,
        colorRgb,
        startColorRgb,
        endColorRgb,
        labelBounds: { x: 0, y: 0, w: 0, h: 0 },
      });
    });
  };

  // Upper spiral sweeps counter-clockwise from bottom-right around top to left-bottom
  buildLobe(upperMetrics, 'upper', upperHub, -Math.PI * 1.48, Math.PI * 0.28, UPPER_RAMP);
  // Lower inverted spiral sweeps mirrored by PI
  buildLobe(lowerMetrics, 'lower', lowerHub, -Math.PI * 0.48, Math.PI * 1.28, LOWER_RAMP);

  const minLabelY = compact ? 68 : 78;
  const maxLabelY = height - (compact ? 36 : 42);
  const minGap = compact ? 30 : 35;
  resolveLabelCollisions(sectors, minLabelY, maxLabelY, minGap);

  // Sync elbow Y softly toward resolved labelPos Y for clean horizontal leader termination
  for (const s of sectors) {
    s.elbow.y = lerp(s.elbow.y, s.labelPos.y, 0.55);
    const estWidth = Math.max(76, s.metric.label.length * 7.2 + 28);
    s.labelBounds = {
      x: s.align === 'left' ? s.labelPos.x - estWidth : s.labelPos.x - 6,
      y: s.labelPos.y - 15,
      w: estWidth + 6,
      h: 30,
    };
  }

  return { upperHub, lowerHub, baseRadius, sectors };
}

function normalizeAngleDiff(a: number, start: number, end: number): boolean {
  const twoPi = Math.PI * 2;
  const norm = (ang: number) => {
    let v = ang % twoPi;
    if (v < 0) v += twoPi;
    return v;
  };
  const s = norm(start);
  const e = norm(end);
  const t = norm(a);
  if (s <= e) return t >= s && t <= e;
  return t >= s || t <= e;
}

export const DuoSpiralViz: React.FC<DuoSpiralVizProps> = ({
  title,
  metrics,
  totalMessages,
  totalBridges,
  totalCases,
  totalPerspectives,
  totalShared,
  onSelectMetric,
  compact = false,
}) => {
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sectorsRef = useRef<SectorGeometry[]>([]);
  const hoveredIdRef = useRef<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const animPhaseRef = useRef<number>(0);
  const sizeRef = useRef<{ width: number; height: number }>({
    width: 680,
    height: compact ? 350 : 450,
  });
  const pointerRef = useRef<PointerState>({
    x: -9999,
    y: -9999,
    targetStrength: 0,
    smoothX: -9999,
    smoothY: -9999,
    smoothStrength: 0,
  });

  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 680,
    height: compact ? 350 : 450,
  });
  const [paused, setPaused] = useState<boolean>(false);
  const [hoveredMetricId, setHoveredMetricId] = useState<string | null>(null);
  const [selectedMetricId, setSelectedMetricId] = useState<string | null>(null);

  const { upper: upperMetrics, lower: lowerMetrics } = useMemo(
    () => partitionMetrics(metrics),
    [metrics]
  );

  const activeMetricId = hoveredMetricId ?? selectedMetricId ?? metrics[0]?.id ?? null;
  const activeMetric = useMemo(
    () => metrics.find((m) => m.id === activeMetricId) ?? metrics[0] ?? null,
    [metrics, activeMetricId]
  );
  const maxMetricCount = useMemo(
    () => Math.max(1, ...metrics.map((m) => Math.max(0, m.count))),
    [metrics]
  );

  const activeMetricColor = useMemo(() => {
    if (!activeMetric) return '#e0b05e';
    const custom = parseHexColor(activeMetric.color);
    if (custom) return `rgb(${custom.r}, ${custom.g}, ${custom.b})`;
    const inUpper = upperMetrics.findIndex((m) => m.id === activeMetric.id);
    if (inUpper >= 0) {
      const t = upperMetrics.length === 1 ? 0.5 : inUpper / (upperMetrics.length - 1);
      const c = sampleRamp(UPPER_RAMP, t);
      return `rgb(${c.r}, ${c.g}, ${c.b})`;
    }
    const inLower = lowerMetrics.findIndex((m) => m.id === activeMetric.id);
    if (inLower >= 0) {
      const t = lowerMetrics.length === 1 ? 0.5 : inLower / (lowerMetrics.length - 1);
      const c = sampleRamp(LOWER_RAMP, t);
      return `rgb(${c.r}, ${c.g}, ${c.b})`;
    }
    return '#e0b05e';
  }, [activeMetric, lowerMetrics, upperMetrics]);

  const summaryItems = useMemo(() => {
    const items: Array<{ label: string; value: number }> = [];
    if (typeof totalBridges === 'number') items.push({ label: 'мосты', value: totalBridges });
    if (typeof totalCases === 'number') items.push({ label: 'кейсы', value: totalCases });
    if (typeof totalMessages === 'number') items.push({ label: 'сообщ.', value: totalMessages });
    if (typeof totalPerspectives === 'number') items.push({ label: 'ракурсы', value: totalPerspectives });
    if (typeof totalShared === 'number') items.push({ label: 'общее', value: totalShared });
    return items;
  }, [totalBridges, totalCases, totalMessages, totalPerspectives, totalShared]);

  const drawFrame = useCallback(
    (phase: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const { width, height } = sizeRef.current;
      const targetW = Math.max(1, Math.floor(width * dpr));
      const targetH = Math.max(1, Math.floor(height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Obsidian backdrop
      ctx.fillStyle = '#050507';
      ctx.fillRect(0, 0, width, height);

      const layout = buildSectors(width, height, compact, upperMetrics, lowerMetrics);
      sectorsRef.current = layout.sectors;

      const { upperHub, lowerHub, baseRadius, sectors } = layout;
      const hoveredId = hoveredIdRef.current;
      const selectedId = selectedIdRef.current;
      const focusId = hoveredId ?? selectedId;

      // Smooth pointer state for magnetic ripple
      const pState = pointerRef.current;
      if (pState.smoothX < -5000 && pState.targetStrength > 0) {
        pState.smoothX = pState.x;
        pState.smoothY = pState.y;
      } else if (pState.targetStrength > 0) {
        pState.smoothX = lerp(pState.smoothX, pState.x, 0.24);
        pState.smoothY = lerp(pState.smoothY, pState.y, 0.24);
      }
      pState.smoothStrength = lerp(pState.smoothStrength, pState.targetStrength, 0.16);
      const pointerActive = pState.smoothStrength > 0.01;
      const rippleRadius = baseRadius * 0.72;

      // Ambient radial nebula halos behind each hub
      const drawHubAura = (hub: Point, primary: RGB, secondary: RGB) => {
        const aura = ctx.createRadialGradient(hub.x, hub.y, 4, hub.x, hub.y, baseRadius * 1.52);
        aura.addColorStop(0, rgba(primary, 0.22));
        aura.addColorStop(0.42, rgba(secondary, 0.09));
        aura.addColorStop(1, 'rgba(5, 5, 7, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(hub.x, hub.y, baseRadius * 1.52, 0, Math.PI * 2);
        ctx.fill();
      };

      drawHubAura(upperHub, { r: 196, g: 82, b: 64 }, { r: 86, g: 148, b: 162 });
      drawHubAura(lowerHub, { r: 214, g: 148, b: 70 }, { r: 48, g: 82, b: 132 });

      // Subtle outer constellation dots and geometric hairline connectors
      ctx.save();
      const constNodes = CONSTELLATION_NODES.map((n) => ({
        ...n,
        x: n.xNorm * width,
        y: n.yNorm * height,
      }));
      ctx.lineWidth = 0.6;
      for (const node of constNodes) {
        if (node.connectTo !== null && constNodes[node.connectTo]) {
          const target = constNodes[node.connectTo];
          ctx.strokeStyle = 'rgba(238, 224, 198, 0.075)';
          ctx.beginPath();
          ctx.moveTo(node.x, node.y);
          ctx.lineTo(target.x, target.y);
          ctx.stroke();
        }
      }
      for (const node of constNodes) {
        const twinkle = 0.24 + 0.36 * (0.5 + 0.5 * Math.sin(phase * 1.1 + node.phase));
        ctx.fillStyle = `rgba(240, 228, 205, ${twinkle.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Subtle concentric guide circles & outer micro-telemetry rings around each hub
      const drawOrbitalGuides = (hub: Point, dir: number) => {
        ctx.save();
        ctx.translate(hub.x, hub.y);

        // Static faint inner & outer concentric guide circles
        const guideRadii = [baseRadius * 0.22, baseRadius * 0.34, baseRadius * 1.15, baseRadius * 1.24];
        guideRadii.forEach((rad, idx) => {
          ctx.beginPath();
          ctx.setLineDash(idx % 2 === 1 ? [2, 6] : []);
          ctx.strokeStyle = idx < 2 ? 'rgba(238, 224, 198, 0.075)' : 'rgba(255, 255, 255, 0.045)';
          ctx.lineWidth = 0.65;
          ctx.arc(0, 0, rad, 0, Math.PI * 2);
          ctx.stroke();
        });

        // Slowly rotating outer astrolabe arc ticks
        ctx.rotate(phase * 0.04 * dir);
        ctx.setLineDash([]);
        const outerDialTicks = 48;
        const rDial = baseRadius * 1.2;
        for (let i = 0; i < outerDialTicks; i++) {
          const ang = (i / outerDialTicks) * Math.PI * 2;
          const isMajor = i % 6 === 0;
          const len = isMajor ? 4.2 : 2.0;
          ctx.strokeStyle = isMajor ? 'rgba(238, 224, 198, 0.16)' : 'rgba(238, 224, 198, 0.06)';
          ctx.lineWidth = isMajor ? 0.85 : 0.55;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * rDial, Math.sin(ang) * rDial);
          ctx.lineTo(Math.cos(ang) * (rDial + len), Math.sin(ang) * (rDial + len));
          ctx.stroke();
        }
        ctx.restore();
      };
      drawOrbitalGuides(upperHub, 1);
      drawOrbitalGuides(lowerHub, -1);

      // Draw spiral sectors: layered translucent fan fills -> radial ticks -> bead tips -> outer telemetry arcs
      for (const s of sectors) {
        const isFocused = focusId === s.metric.id;
        const isHovered = hoveredId === s.metric.id;
        const isDimmed = hoveredId !== null && !isHovered;
        const { spanStart, spanEnd } = s;

        const angularSpan = Math.max(0.05, s.endAngle - s.startAngle);
        const tickCount = Math.max(18, Math.round(angularSpan * 34));
        const breath = 0.5 + 0.5 * Math.sin(phase * 1.55 + s.midAngle * 1.4);
        const countBoost = clamp(Math.log1p(Math.max(0, s.metric.count)) / 4.5, 0, 1);

        // 1. Rich translucent gradient fan fills beneath the radial ticks (multi-band smooth interpolation)
        const fanBands = 8;
        const baseAlpha = isFocused ? 0.34 : isDimmed ? 0.075 : 0.21 + breath * 0.05;

        for (let b = 0; b < fanBands; b++) {
          const u0 = b / fanBands;
          const u1 = (b + 1) / fanBands;
          const bandStart = lerp(s.startAngle, s.endAngle, u0);
          const bandEnd = lerp(s.startAngle, s.endAngle, u1);
          const bandMid = (bandStart + bandEnd) * 0.5;
          const bandRgb = mixRgb(s.startColorRgb, s.endColorRgb, (u0 + u1) * 0.5);

          const bandRIn = spiralRadiusAt(bandMid, spanStart, spanEnd, baseRadius * 0.21, baseRadius * 0.45);
          const bandROut = spiralRadiusAt(bandMid, spanStart, spanEnd, baseRadius * 0.54, baseRadius * 1.09);

          const fanGrad = ctx.createRadialGradient(
            s.hub.x,
            s.hub.y,
            bandRIn * 0.78,
            s.hub.x,
            s.hub.y,
            bandROut * 1.04
          );
          fanGrad.addColorStop(0, rgba(bandRgb, baseAlpha * 0.18));
          fanGrad.addColorStop(0.28, rgba(bandRgb, baseAlpha * 0.92));
          fanGrad.addColorStop(0.7, rgba(bandRgb, baseAlpha * 0.62));
          fanGrad.addColorStop(1, rgba(bandRgb, baseAlpha * 0.08));

          ctx.beginPath();
          const subSteps = 4;
          for (let i = 0; i <= subSteps; i++) {
            const th = lerp(bandStart, bandEnd + 0.004, i / subSteps);
            const rOut = spiralRadiusAt(th, spanStart, spanEnd, baseRadius * 0.54, baseRadius * 1.09);
            const px = s.hub.x + Math.cos(th) * rOut;
            const py = s.hub.y + Math.sin(th) * rOut;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          for (let i = subSteps; i >= 0; i--) {
            const th = lerp(bandStart, bandEnd + 0.004, i / subSteps);
            const rIn = spiralRadiusAt(th, spanStart, spanEnd, baseRadius * 0.21, baseRadius * 0.45);
            const px = s.hub.x + Math.cos(th) * rIn;
            const py = s.hub.y + Math.sin(th) * rIn;
            ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fillStyle = fanGrad;
          ctx.fill();
        }

        // Inner luminous volume band (gives lush layered depth under the ticks)
        const midRInner = spiralRadiusAt(s.midAngle, spanStart, spanEnd, baseRadius * 0.22, baseRadius * 0.46);
        const midROuter = spiralRadiusAt(s.midAngle, spanStart, spanEnd, baseRadius * 0.54, baseRadius * 1.08);
        const innerBodyGrad = ctx.createRadialGradient(
          s.hub.x,
          s.hub.y,
          midRInner * 0.88,
          s.hub.x,
          s.hub.y,
          lerp(midRInner, midROuter, 0.72)
        );
        const innerAlpha = isFocused ? 0.28 : isDimmed ? 0.04 : 0.14 + breath * 0.04;
        innerBodyGrad.addColorStop(0, rgba(s.colorRgb, innerAlpha * 0.9));
        innerBodyGrad.addColorStop(0.55, rgba(s.colorRgb, innerAlpha * 0.45));
        innerBodyGrad.addColorStop(1, rgba(s.colorRgb, 0));

        ctx.beginPath();
        const bodySteps = 20;
        for (let i = 0; i <= bodySteps; i++) {
          const th = lerp(s.startAngle, s.endAngle, i / bodySteps);
          const rIn = spiralRadiusAt(th, spanStart, spanEnd, baseRadius * 0.22, baseRadius * 0.46);
          const rOut = spiralRadiusAt(th, spanStart, spanEnd, baseRadius * 0.54, baseRadius * 1.08);
          const rMidBand = lerp(rIn, rOut, 0.68);
          const px = s.hub.x + Math.cos(th) * rMidBand;
          const py = s.hub.y + Math.sin(th) * rMidBand;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        for (let i = bodySteps; i >= 0; i--) {
          const th = lerp(s.startAngle, s.endAngle, i / bodySteps);
          const rIn = spiralRadiusAt(th, spanStart, spanEnd, baseRadius * 0.22, baseRadius * 0.46);
          const px = s.hub.x + Math.cos(th) * rIn;
          const py = s.hub.y + Math.sin(th) * rIn;
          ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = innerBodyGrad;
        ctx.fill();

        // 2. Radial hairline ticks + magnetic cursor/finger ripple + luminous bead tips on every 3rd ray
        for (let i = 0; i <= tickCount; i++) {
          const u = i / tickCount;
          const th = lerp(s.startAngle, s.endAngle, u);
          const cosT = Math.cos(th);
          const sinT = Math.sin(th);
          const rIn = spiralRadiusAt(th, spanStart, spanEnd, baseRadius * 0.225, baseRadius * 0.455);
          const rOutBase = spiralRadiusAt(th, spanStart, spanEnd, baseRadius * 0.54, baseRadius * 1.08);

          const tipBaseX = s.hub.x + cosT * rOutBase;
          const tipBaseY = s.hub.y + sinT * rOutBase;
          const midRayX = s.hub.x + cosT * ((rIn + rOutBase) * 0.55);
          const midRayY = s.hub.y + sinT * ((rIn + rOutBase) * 0.55);

          let ripple = 0;
          if (pointerActive) {
            const dTip = Math.hypot(pState.smoothX - tipBaseX, pState.smoothY - tipBaseY);
            const dMid = Math.hypot(pState.smoothX - midRayX, pState.smoothY - midRayY);
            const d = Math.min(dTip, dMid);
            if (d < rippleRadius) {
              ripple = Math.pow(1 - d / rippleRadius, 1.7) * pState.smoothStrength;
            }
          }

          const wave = Math.sin(phase * 2.1 - th * 3.1 + (s.lobe === 'lower' ? Math.PI : 0));
          const isFifth = i % 5 === 0;
          const tickExtend =
            (2.2 + countBoost * 6.8) * (0.68 + 0.32 * wave) +
            (isFocused ? 5.5 : 0) +
            (isFifth ? 3.2 : 0) +
            ripple * (compact ? 11 : 15);
          const rOut = rOutBase + tickExtend;

          const tickColor = mixRgb(s.startColorRgb, s.endColorRgb, u);
          const litColor =
            ripple > 0.05
              ? mixRgb(tickColor, { r: 252, g: 244, b: 226 }, clamp(ripple * 0.65, 0, 0.75))
              : tickColor;

          const tickAlpha = clamp(
            (isFocused
              ? 0.92
              : isDimmed
                ? 0.24
                : 0.45 + 0.28 * (0.5 + 0.5 * wave) + (isFifth ? 0.16 : 0)) +
              ripple * 0.48,
            0,
            1
          );

          ctx.strokeStyle = rgba(litColor, tickAlpha);
          ctx.lineWidth =
            (isFocused ? (isFifth ? 1.4 : 0.95) : isFifth ? 1.0 : 0.68) + ripple * 0.65;
          ctx.beginPath();
          ctx.moveTo(s.hub.x + cosT * rIn, s.hub.y + sinT * rIn);
          ctx.lineTo(s.hub.x + cosT * rOut, s.hub.y + sinT * rOut);
          ctx.stroke();

          // Tiny luminous bead tips on every 3rd ray
          if (i % 3 === 0) {
            const beadX = s.hub.x + cosT * (rOut + 1.4);
            const beadY = s.hub.y + sinT * (rOut + 1.4);
            const beadR = (isFocused ? 1.45 : 1.05) + ripple * 0.85;
            const beadAlpha = clamp(
              (isFocused ? 0.95 : isDimmed ? 0.22 : 0.68) + ripple * 0.32,
              0,
              1
            );

            if (isFocused || ripple > 0.22) {
              ctx.fillStyle = rgba(litColor, beadAlpha * 0.32);
              ctx.beginPath();
              ctx.arc(beadX, beadY, beadR * 2.5, 0, Math.PI * 2);
              ctx.fill();
            }

            ctx.fillStyle =
              isFocused || ripple > 0.25
                ? `rgba(255, 248, 232, ${beadAlpha.toFixed(3)})`
                : rgba(litColor, beadAlpha);
            ctx.beginPath();
            ctx.arc(beadX, beadY, beadR, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 3. Outer sector edge telemetry: crisp bright bounding arc, subtle dashed outer scale ring, grouped micro-ticks
        ctx.save();
        // Inner spine hairline
        ctx.beginPath();
        for (let i = 0; i <= 20; i++) {
          const th = lerp(s.startAngle, s.endAngle, i / 20);
          const rIn = spiralRadiusAt(th, spanStart, spanEnd, baseRadius * 0.22, baseRadius * 0.455);
          const px = s.hub.x + Math.cos(th) * rIn;
          const py = s.hub.y + Math.sin(th) * rIn;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = rgba(s.colorRgb, isFocused ? 0.62 : isDimmed ? 0.14 : 0.36);
        ctx.lineWidth = 0.8;
        ctx.stroke();

        // Crisp bright bounding arc
        ctx.beginPath();
        for (let i = 0; i <= 26; i++) {
          const th = lerp(s.startAngle, s.endAngle, i / 26);
          const rOut = spiralRadiusAt(th, spanStart, spanEnd, baseRadius * 0.54, baseRadius * 1.08);
          const px = s.hub.x + Math.cos(th) * rOut;
          const py = s.hub.y + Math.sin(th) * rOut;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = isFocused
          ? 'rgba(250, 242, 228, 0.94)'
          : rgba(s.colorRgb, isDimmed ? 0.32 : 0.84);
        ctx.lineWidth = isFocused ? 1.85 : 1.15;
        ctx.stroke();

        // Radial boundary dividers at sector start/end
        for (const edgeAng of [s.startAngle, s.endAngle]) {
          const rInEdge = spiralRadiusAt(edgeAng, spanStart, spanEnd, baseRadius * 0.22, baseRadius * 0.455);
          const rOutEdge = spiralRadiusAt(edgeAng, spanStart, spanEnd, baseRadius * 0.54, baseRadius * 1.08);
          ctx.strokeStyle = rgba(s.colorRgb, isFocused ? 0.72 : isDimmed ? 0.14 : 0.42);
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.moveTo(s.hub.x + Math.cos(edgeAng) * rInEdge, s.hub.y + Math.sin(edgeAng) * rInEdge);
          ctx.lineTo(s.hub.x + Math.cos(edgeAng) * (rOutEdge + 6), s.hub.y + Math.sin(edgeAng) * (rOutEdge + 6));
          ctx.stroke();
        }

        // Subtle dashed outer scale ring
        const scaleOffset = compact ? 7 : 9;
        ctx.beginPath();
        ctx.setLineDash([2.2, 4.2]);
        for (let i = 0; i <= 26; i++) {
          const th = lerp(s.startAngle, s.endAngle, i / 26);
          const rScale =
            spiralRadiusAt(th, spanStart, spanEnd, baseRadius * 0.54, baseRadius * 1.08) + scaleOffset;
          const px = s.hub.x + Math.cos(th) * rScale;
          const py = s.hub.y + Math.sin(th) * rScale;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = rgba(s.colorRgb, isFocused ? 0.58 : isDimmed ? 0.12 : 0.34);
        ctx.lineWidth = 0.75;
        ctx.stroke();

        // Grouped micro-tick divisions along outer scale ring
        ctx.setLineDash([]);
        const microTickCount = Math.max(15, Math.round(angularSpan * 28));
        for (let j = 0; j <= microTickCount; j++) {
          const th = lerp(s.startAngle, s.endAngle, j / microTickCount);
          const rScale =
            spiralRadiusAt(th, spanStart, spanEnd, baseRadius * 0.54, baseRadius * 1.08) + scaleOffset;
          const isGroupLeader = j % 5 === 0;
          const tickLen = isGroupLeader ? 4.4 : 2.1;
          ctx.strokeStyle = isGroupLeader
            ? rgba(s.colorRgb, isFocused ? 0.85 : isDimmed ? 0.18 : 0.55)
            : rgba(s.colorRgb, isFocused ? 0.45 : isDimmed ? 0.08 : 0.25);
          ctx.lineWidth = isGroupLeader ? 0.85 : 0.55;
          ctx.beginPath();
          ctx.moveTo(s.hub.x + Math.cos(th) * rScale, s.hub.y + Math.sin(th) * rScale);
          ctx.lineTo(
            s.hub.x + Math.cos(th) * (rScale + tickLen),
            s.hub.y + Math.sin(th) * (rScale + tickLen)
          );
          ctx.stroke();
        }
        ctx.restore();
      }

      // Smooth double-braided S-curve ribbon connecting the two glowing core hubs
      const dx = lowerHub.x - upperHub.x;
      const dy = lowerHub.y - upperHub.y;
      const cp1: Point = { x: upperHub.x + dx * 0.94, y: upperHub.y - dy * 0.35 };
      const cp2: Point = { x: lowerHub.x - dx * 0.94, y: lowerHub.y + dy * 0.35 };

      const braidSamples = 56;
      const braidAmp = clamp(baseRadius * 0.08, 4.5, 10);
      const amberStrand: Point[] = [];
      const cyanStrand: Point[] = [];

      for (let i = 0; i <= braidSamples; i++) {
        const t = i / braidSamples;
        const pt = cubicBezierPoint(upperHub, cp1, cp2, lowerHub, t);
        const dt = 0.01;
        const ptNext = cubicBezierPoint(upperHub, cp1, cp2, lowerHub, Math.min(1, t + dt));
        const tx = ptNext.x - pt.x;
        const ty = ptNext.y - pt.y;
        const tLen = Math.hypot(tx, ty) || 1;
        const nx = -ty / tLen;
        const ny = tx / tLen;

        const envelope = Math.sin(t * Math.PI);
        const waveOffset = Math.sin(t * Math.PI * 3.0 - phase * 0.45) * braidAmp * envelope;
        amberStrand.push({ x: pt.x + nx * waveOffset, y: pt.y + ny * waveOffset });
        cyanStrand.push({ x: pt.x - nx * waveOffset, y: pt.y - ny * waveOffset });
      }

      const strokeStrand = (pts: Point[], strokeStyle: string, widthPx: number) => {
        if (pts.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = widthPx;
        ctx.stroke();
      };

      ctx.save();
      // Subtle central bridge aura
      ctx.beginPath();
      ctx.moveTo(upperHub.x, upperHub.y);
      ctx.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, lowerHub.x, lowerHub.y);
      ctx.strokeStyle = 'rgba(232, 200, 152, 0.1)';
      ctx.lineWidth = 11;
      ctx.stroke();

      // Dusty-cyan strand (soft glow + core filament)
      strokeStrand(cyanStrand, 'rgba(86, 156, 174, 0.24)', 5.2);
      strokeStrand(cyanStrand, 'rgba(116, 186, 200, 0.82)', 1.4);

      // Warm-amber strand (soft glow + core filament)
      strokeStrand(amberStrand, 'rgba(218, 144, 72, 0.26)', 5.2);
      strokeStrand(amberStrand, 'rgba(234, 176, 98, 0.88)', 1.45);
      ctx.restore();

      // 6 streaming light beads pulsing smoothly along the double-braided bridge
      const beadCount = 6;
      for (let i = 0; i < beadCount; i++) {
        const isAmber = i % 2 === 0;
        const strand = isAmber ? amberStrand : cyanStrand;
        const rawT = (phase * 0.22 + i / beadCount) % 1;
        const t = isAmber ? rawT : 1 - rawT;
        const fIdx = clamp(t, 0, 1) * (strand.length - 1);
        const i0 = Math.floor(fIdx);
        const i1 = Math.min(strand.length - 1, i0 + 1);
        const frac = fIdx - i0;
        const pt = {
          x: lerp(strand[i0].x, strand[i1].x, frac),
          y: lerp(strand[i0].y, strand[i1].y, frac),
        };

        const pulse = 2.0 + 0.75 * Math.sin(phase * 3.2 + i * 1.1);
        const glow = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, pulse * 4.6);
        glow.addColorStop(0, 'rgba(255, 248, 232, 0.96)');
        glow.addColorStop(
          0.38,
          isAmber ? 'rgba(226, 152, 78, 0.52)' : 'rgba(98, 176, 194, 0.52)'
        );
        glow.addColorStop(1, 'rgba(5, 5, 7, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pulse * 4.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fff9ee';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.55, 0, Math.PI * 2);
        ctx.fill();
      }

      // Inner dark core hubs + engraved radial clock-tick rings + glowing triple-halo center stars
      const drawCoreHub = (hub: Point, tint: RGB, phaseOffset: number, dir: number) => {
        const pulse = 1 + 0.06 * Math.sin(phase * 2.1 + phaseOffset);
        const dialInner = clamp(baseRadius * 0.14, 9.5, 16.5);
        const dialOuter = dialInner + 5.2;

        // Dark obsidian instrument well behind the center star
        ctx.fillStyle = '#050507';
        ctx.beginPath();
        ctx.arc(hub.x, hub.y, dialOuter + 2, 0, Math.PI * 2);
        ctx.fill();

        // Engraved radial clock-tick ring around the dark core hub
        ctx.save();
        ctx.translate(hub.x, hub.y);
        ctx.rotate(phase * 0.05 * dir);
        const clockTicks = 48;
        for (let i = 0; i < clockTicks; i++) {
          const ang = (i / clockTicks) * Math.PI * 2;
          const isMajor = i % 4 === 0;
          const r0 = dialInner;
          const r1 = isMajor ? dialOuter : dialInner + 3.0;
          ctx.strokeStyle = isMajor
            ? 'rgba(246, 232, 204, 0.62)'
            : rgba(tint, 0.36);
          ctx.lineWidth = isMajor ? 0.9 : 0.6;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
          ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(246, 232, 204, 0.28)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.arc(0, 0, dialInner - 1.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Triple-halo center star
        // Halo 1: Wide nebula corona
        const halo1 = ctx.createRadialGradient(hub.x, hub.y, 1, hub.x, hub.y, 28 * pulse);
        halo1.addColorStop(0, rgba(tint, 0.42));
        halo1.addColorStop(0.45, rgba(tint, 0.14));
        halo1.addColorStop(1, 'rgba(5, 5, 7, 0)');
        ctx.fillStyle = halo1;
        ctx.beginPath();
        ctx.arc(hub.x, hub.y, 28 * pulse, 0, Math.PI * 2);
        ctx.fill();

        // Halo 2: Mid saturated star halo
        const halo2 = ctx.createRadialGradient(hub.x, hub.y, 0.5, hub.x, hub.y, 14 * pulse);
        halo2.addColorStop(0, 'rgba(255, 246, 224, 0.88)');
        halo2.addColorStop(0.38, rgba(tint, 0.68));
        halo2.addColorStop(1, 'rgba(5, 5, 7, 0)');
        ctx.fillStyle = halo2;
        ctx.beginPath();
        ctx.arc(hub.x, hub.y, 14 * pulse, 0, Math.PI * 2);
        ctx.fill();

        // Halo 3: Tight luminous ring & inner core
        ctx.strokeStyle = 'rgba(255, 246, 228, 0.58)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.arc(hub.x, hub.y, 6.2 * pulse, 0, Math.PI * 2);
        ctx.stroke();

        // Subtle 4-point star flare
        const flareLen = 9.5 * pulse;
        ctx.strokeStyle = 'rgba(255, 250, 238, 0.72)';
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.moveTo(hub.x - flareLen, hub.y);
        ctx.lineTo(hub.x + flareLen, hub.y);
        ctx.moveTo(hub.x, hub.y - flareLen);
        ctx.lineTo(hub.x, hub.y + flareLen);
        ctx.stroke();

        ctx.fillStyle = '#fffaf0';
        ctx.beginPath();
        ctx.arc(hub.x, hub.y, 2.8, 0, Math.PI * 2);
        ctx.fill();
      };

      drawCoreHub(upperHub, { r: 212, g: 108, b: 78 }, 0, 1);
      drawCoreHub(lowerHub, { r: 224, g: 176, b: 94 }, Math.PI, -1);

      // Callout leader lines + readable non-overlapping Russian labels
      for (const s of sectors) {
        const isFocused = focusId === s.metric.id;
        const isHovered = hoveredId === s.metric.id;
        const isDimmed = hoveredId !== null && !isHovered;

        const lineAlpha = isFocused ? 0.92 : isDimmed ? 0.18 : 0.45;
        ctx.strokeStyle = isFocused ? 'rgba(248, 240, 226, 0.88)' : rgba(s.colorRgb, lineAlpha);
        ctx.lineWidth = isFocused ? 1.2 : 0.75;

        ctx.beginPath();
        ctx.moveTo(s.anchor.x, s.anchor.y);
        ctx.lineTo(s.elbow.x, s.elbow.y);
        ctx.lineTo(s.labelPos.x, s.labelPos.y);
        ctx.stroke();

        // Anchor dot on spiral outer rim
        ctx.fillStyle = isFocused ? '#fff6e6' : rgba(s.colorRgb, isDimmed ? 0.35 : 0.92);
        ctx.beginPath();
        ctx.arc(s.anchor.x, s.anchor.y, isFocused ? 2.7 : 1.9, 0, Math.PI * 2);
        ctx.fill();

        // Label text + mono count
        ctx.save();
        ctx.textBaseline = 'middle';
        const isLeft = s.align === 'left';
        ctx.textAlign = isLeft ? 'right' : 'left';
        const textAnchorX = isLeft ? s.labelPos.x - 8 : s.labelPos.x + 8;
        const maxLabelWidth = Math.max(48, isLeft ? textAnchorX - 10 : width - textAnchorX - 10);

        ctx.font = `${isFocused ? 600 : 500} ${compact ? 11 : 12}px Onest, system-ui, -apple-system, sans-serif`;
        const labelText = s.metric.label;
        const labelW = Math.min(maxLabelWidth, ctx.measureText(labelText).width);

        ctx.fillStyle = isFocused
          ? 'rgba(250, 245, 236, 0.98)'
          : isDimmed
            ? 'rgba(218, 220, 228, 0.42)'
            : 'rgba(234, 231, 226, 0.9)';
        ctx.fillText(labelText, textAnchorX, s.labelPos.y - 5, maxLabelWidth);

        const countText = `${s.metric.count}`;
        ctx.font = `500 ${compact ? 10 : 10.5}px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace`;
        const countW = ctx.measureText(countText).width;

        ctx.fillStyle = isFocused
          ? rgba(s.colorRgb, 1)
          : isDimmed
            ? 'rgba(170, 176, 188, 0.32)'
            : rgba(s.colorRgb, 0.94);
        ctx.fillText(countText, textAnchorX, s.labelPos.y + 9, maxLabelWidth);

        const totalW = Math.max(labelW, countW) + 14;
        s.labelBounds = {
          x: isLeft ? textAnchorX - totalW + 6 : textAnchorX - 6,
          y: s.labelPos.y - 16,
          w: totalW,
          h: 32,
        };
        ctx.restore();
      }
    },
    [compact, lowerMetrics, upperMetrics]
  );

  const drawFrameRef = useRef(drawFrame);
  drawFrameRef.current = drawFrame;

  useEffect(() => {
    const el = canvasWrapRef.current;
    if (!el) return;

    const minH = compact ? 350 : 450;
    const resize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const nextWidth = Math.round(rect.width);
      const nextHeight = Math.max(minH, Math.round(rect.height || minH));
      const changed =
        sizeRef.current.width !== nextWidth || sizeRef.current.height !== nextHeight;
      sizeRef.current = { width: nextWidth, height: nextHeight };
      if (changed) {
        setSize({ width: nextWidth, height: nextHeight });
      }
      // Synchronous redraw immediately inside resize()
      drawFrameRef.current(animPhaseRef.current);
    };

    resize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(resize);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [compact]);

  useEffect(() => {
    drawFrame(animPhaseRef.current);
  }, [drawFrame, size]);

  useEffect(() => {
    if (paused) {
      drawFrame(animPhaseRef.current);
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      animPhaseRef.current += dt;
      drawFrame(animPhaseRef.current);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [drawFrame, paused]);

  const hitTestSector = useCallback((x: number, y: number): SectorGeometry | null => {
    const sectors = sectorsRef.current;

    // 1. Check label hit regions first for crisp label clicking
    for (const s of sectors) {
      const b = s.labelBounds;
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        return s;
      }
    }

    // 2. Check polar coordinates against each spiral sector
    for (const s of sectors) {
      const dx = x - s.hub.x;
      const dy = y - s.hub.y;
      const dist = Math.hypot(dx, dy);
      if (dist >= Math.max(10, s.rInner - 16) && dist <= s.rOuter + 24) {
        const ang = Math.atan2(dy, dx);
        if (normalizeAngleDiff(ang, s.startAngle - 0.04, s.endAngle + 0.04)) {
          return s;
        }
      }
    }

    return null;
  }, []);

  const updatePointerInteraction = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;

      pointerRef.current.x = x;
      pointerRef.current.y = y;
      pointerRef.current.targetStrength = 1;
      if (paused) {
        pointerRef.current.smoothX = x;
        pointerRef.current.smoothY = y;
        pointerRef.current.smoothStrength = 1;
      }

      const hit = hitTestSector(x, y);
      const nextId = hit ? hit.metric.id : null;
      if (hoveredIdRef.current !== nextId) {
        hoveredIdRef.current = nextId;
        setHoveredMetricId(nextId);
      }

      if (paused) {
        drawFrame(animPhaseRef.current);
      }
    },
    [drawFrame, hitTestSector, paused]
  );

  const clearPointerInteraction = useCallback(() => {
    pointerRef.current.targetStrength = 0;
    if (paused) {
      pointerRef.current.smoothStrength = 0;
    }
    if (hoveredIdRef.current !== null) {
      hoveredIdRef.current = null;
      setHoveredMetricId(null);
    }
    if (paused) {
      drawFrame(animPhaseRef.current);
    }
  }, [drawFrame, paused]);

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      updatePointerInteraction(event.clientX, event.clientY);
    },
    [updatePointerInteraction]
  );

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      updatePointerInteraction(event.clientX, event.clientY);
    },
    [updatePointerInteraction]
  );

  const handleTouchStart = useCallback(
    (event: React.TouchEvent<HTMLCanvasElement>) => {
      const touch = event.touches[0];
      if (!touch) return;
      updatePointerInteraction(touch.clientX, touch.clientY);
    },
    [updatePointerInteraction]
  );

  const handleTouchMove = useCallback(
    (event: React.TouchEvent<HTMLCanvasElement>) => {
      const touch = event.touches[0];
      if (!touch) return;
      updatePointerInteraction(touch.clientX, touch.clientY);
    },
    [updatePointerInteraction]
  );

  const handleClick = useCallback(
    (event: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const hit = hitTestSector(event.clientX - rect.left, event.clientY - rect.top);
      if (hit) {
        selectedIdRef.current = hit.metric.id;
        setSelectedMetricId(hit.metric.id);
        if (paused) {
          drawFrame(animPhaseRef.current);
        }
        if (onSelectMetric) {
          onSelectMetric(hit.metric.id);
        }
      }
    },
    [drawFrame, hitTestSector, onSelectMetric, paused]
  );

  const minHeight = compact ? 350 : 450;
  const totalSegments = 8;
  const litSegments =
    activeMetric && activeMetric.count > 0
      ? Math.max(1, Math.min(totalSegments, Math.round((activeMetric.count / maxMetricCount) * totalSegments)))
      : 0;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        backgroundColor: '#050507',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: '16px',
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      {/* Canvas stage */}
      <div
        ref={canvasWrapRef}
        style={{
          position: 'relative',
          width: '100%',
          height: `${minHeight}px`,
          backgroundColor: '#050507',
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerMove={handlePointerMove}
          onPointerDown={handlePointerDown}
          onPointerLeave={clearPointerInteraction}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={clearPointerInteraction}
          onTouchCancel={clearPointerInteraction}
          onClick={handleClick}
          aria-label={title || 'Двойная радиальная спираль DUO'}
          style={{
            display: 'block',
            width: '100%',
            height: `${size.height}px`,
            touchAction: 'pan-y',
            cursor: hoveredMetricId ? 'pointer' : 'crosshair',
          }}
        />

        {/* Top-left header & subtle telemetry */}
        <div
          style={{
            position: 'absolute',
            top: compact ? 12 : 16,
            left: compact ? 14 : 18,
            pointerEvents: 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            maxWidth: '64%',
          }}
        >
          <div
            style={{
              fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
              fontSize: compact ? '10px' : '11px',
              letterSpacing: '0.09em',
              textTransform: 'uppercase',
              color: 'rgba(238, 228, 208, 0.82)',
            }}
          >
            {title || 'DUO · Двойная спираль связи'}
          </div>
          {summaryItems.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '8px',
                fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
                fontSize: '10px',
                color: 'rgba(182, 188, 202, 0.58)',
              }}
            >
              {summaryItems.map((item) => (
                <span key={item.label}>
                  {item.label}:{' '}
                  <strong style={{ color: 'rgba(238, 228, 208, 0.88)', fontWeight: 500 }}>
                    {item.value}
                  </strong>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Top-right mono hint & Pause/Start control */}
        <div
          style={{
            position: 'absolute',
            top: compact ? 12 : 16,
            right: compact ? 14 : 18,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          {!compact && (
            <span
              className="duo-hover-hint"
              style={{
                fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
                fontSize: '10px',
                color: 'rgba(182, 188, 202, 0.52)',
                pointerEvents: 'none',
              }}
            >
              {onSelectMetric ? 'Наведите · Клик — переход' : 'Наведите на сегмент'}
            </span>
          )}
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-pressed={paused}
            style={{
              appearance: 'none',
              backgroundColor: 'rgba(14, 15, 20, 0.84)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              borderRadius: '999px',
              padding: '4px 10px',
              fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
              fontSize: '10px',
              letterSpacing: '0.04em',
              color: paused ? 'rgba(224, 176, 94, 0.96)' : 'rgba(224, 226, 232, 0.86)',
              cursor: 'pointer',
              backdropFilter: 'blur(6px)',
            }}
          >
            {paused ? 'Старт' : 'Пауза'}
          </button>
        </div>

        {/* Bottom-left subtle mono lobe legend */}
        <div
          style={{
            position: 'absolute',
            bottom: compact ? 10 : 12,
            left: compact ? 14 : 18,
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            pointerEvents: 'none',
            fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
            fontSize: '10px',
            color: 'rgba(182, 188, 202, 0.54)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #c85a3a, #5694a2)',
              }}
            />
            Верх · мосты и диалог
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #305284, #e0b05e)',
              }}
            />
            Низ · общее и доверие
          </span>
        </div>
      </div>

      {/* Sleek dark matte glass inline detail strip below the canvas */}
      {activeMetric && (
        <div
          role="status"
          aria-live="polite"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: compact ? '8px 12px' : '10px 16px',
            padding: compact ? '10px 14px' : '12px 18px',
            background:
              'linear-gradient(180deg, rgba(14, 15, 22, 0.92) 0%, rgba(9, 10, 14, 0.96) 100%)',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            backdropFilter: 'blur(12px)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              minWidth: 0,
              flex: '1 1 220px',
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 9,
                height: 9,
                borderRadius: '50%',
                flexShrink: 0,
                backgroundColor: activeMetricColor,
                boxShadow: `0 0 10px ${activeMetricColor}`,
              }}
            />
            <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontFamily: 'Onest, system-ui, -apple-system, sans-serif',
                    fontSize: compact ? '12.5px' : '13px',
                    fontWeight: 600,
                    color: '#f4efe4',
                  }}
                >
                  {activeMetric.label}
                </span>
                <span
                  style={{
                    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
                    fontSize: compact ? '11px' : '12px',
                    fontWeight: 600,
                    color: activeMetricColor,
                  }}
                >
                  {activeMetric.count}
                </span>
              </div>
              {activeMetric.detail && (
                <div
                  style={{
                    fontFamily: 'Onest, system-ui, -apple-system, sans-serif',
                    fontSize: compact ? '11px' : '11.5px',
                    lineHeight: 1.35,
                    color: 'rgba(202, 207, 219, 0.76)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {activeMetric.detail}
                </div>
              )}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexShrink: 0,
            }}
          >
            {/* Segmented intensity bar */}
            <div
              aria-label={`Интенсивность: ${litSegments} из ${totalSegments}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                padding: '4px 6px',
                borderRadius: 6,
                backgroundColor: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(255, 255, 255, 0.06)',
              }}
            >
              {Array.from({ length: totalSegments }).map((_, idx) => {
                const isLit = idx < litSegments;
                return (
                  <span
                    key={idx}
                    style={{
                      width: 4,
                      height: 10 + (idx >= 5 ? 2 : 0),
                      borderRadius: 1.5,
                      backgroundColor: isLit
                        ? activeMetricColor
                        : 'rgba(255, 255, 255, 0.1)',
                      opacity: isLit ? 0.55 + (idx / totalSegments) * 0.45 : 1,
                      transition: 'background-color 180ms ease, opacity 180ms ease',
                    }}
                  />
                );
              })}
            </div>

            {onSelectMetric && (
              <button
                type="button"
                onClick={() => onSelectMetric(activeMetric.id)}
                style={{
                  appearance: 'none',
                  backgroundColor: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  borderRadius: '8px',
                  padding: compact ? '5px 10px' : '6px 12px',
                  fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
                  fontSize: '11px',
                  fontWeight: 500,
                  color: '#f4efe4',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                Открыть →
              </button>
            )}
          </div>
        </div>
      )}

      {/* Keyboard-accessible hidden triggers for metrics */}
      {onSelectMetric && metrics.length > 0 && (
        <div
          style={{
            position: 'absolute',
            width: 1,
            height: 1,
            overflow: 'hidden',
            clipPath: 'inset(50%)',
          }}
        >
          {metrics.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMetric(m.id)}
            >
              {m.label}: {m.count}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default DuoSpiralViz;
