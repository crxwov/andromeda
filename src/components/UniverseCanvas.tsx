import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  UniverseAntinomy,
  UniverseEdge,
  UniverseNode,
  VisualQualityMode,
} from '../../shared/types';
import type { ResolvedTheme } from '../utils/theme';

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

interface UniverseCanvasProps {
  nodes: UniverseNode[];
  edges: UniverseEdge[];
  antinomies: UniverseAntinomy[];
  selectedNodeId: string | null;
  connectSourceId: string | null;
  focusNodeId: string | null;
  visualQuality: VisualQualityMode;
  motionPaused: boolean;
  starDensity: number;
  nebulaIntensity: number;
  theme: ResolvedTheme;
  onSelectNode: (node: UniverseNode | null) => void;
  onDrillDownNode: (node: UniverseNode) => void;
  onContextMenuNode: (node: UniverseNode, clientX: number, clientY: number) => void;
  onConnectComplete: (sourceId: string, targetId: string) => void;
  onCameraChange?: (cam: CameraState) => void;
  onMoveNodeEnd?: (nodeId: string, x: number, y: number) => void;
}

interface BgStar {
  x: number;
  y: number;
  layer: 0 | 1 | 2;
  r: number;
  alpha: number;
  phase: number;
  tint: string;
}

function generateBackgroundStars(count: number): BgStar[] {
  const tints = ['#ffffff', '#f0f0f3', '#d4d4d8', '#b4b4bc', '#e5e5e8'];
  const arr: BgStar[] = [];
  // Deterministic PRNG so starfield does not jitter on re-renders
  let seed = 42019;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const layer = (i % 10 < 5 ? 0 : i % 10 < 8 ? 1 : 2) as 0 | 1 | 2;
    arr.push({
      x: (rand() - 0.5) * 2800,
      y: (rand() - 0.5) * 2000,
      layer,
      r: layer === 0 ? 0.55 + rand() * 0.6 : layer === 1 ? 0.9 + rand() * 0.8 : 1.2 + rand() * 1.1,
      alpha: 0.2 + rand() * 0.65,
      phase: rand() * Math.PI * 2,
      tint: tints[Math.floor(rand() * tints.length)],
    });
  }
  return arr;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(125, 177, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const UniverseCanvas: React.FC<UniverseCanvasProps> = ({
  nodes,
  edges,
  antinomies,
  selectedNodeId,
  connectSourceId,
  focusNodeId,
  visualQuality,
  motionPaused,
  starDensity,
  nebulaIntensity,
  theme,
  onSelectNode,
  onDrillDownNode,
  onContextMenuNode,
  onConnectComplete,
  onCameraChange,
  onMoveNodeEnd,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const camRef = useRef<CameraState>({ x: 0, y: 0, zoom: 0.88 });
  const targetCamRef = useRef<CameraState>({ x: 0, y: 0, zoom: 0.88 });
  const velRef = useRef({ vx: 0, vy: 0 });
  const hoveredIdRef = useRef<string | null>(null);
  const dragNodeRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);
  const nodePosOverrides = useRef<Map<string, { x: number; y: number }>>(new Map());
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const lastPinchDistRef = useRef<number | null>(null);
  const panActiveRef = useRef(false);
  const lastPanPosRef = useRef({ x: 0, y: 0 });
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const bgStars = useMemo(() => {
    const base = visualQuality === 'low_power' ? 140 : visualQuality === 'balanced' ? 320 : 540;
    return generateBackgroundStars(Math.round(base * starDensity));
  }, [visualQuality, starDensity]);

  const nodeMap = useMemo(() => {
    const m = new Map<string, UniverseNode>();
    for (const n of nodes) m.set(n.id, n);
    return m;
  }, [nodes]);

  // Smooth fly-to camera when focusNodeId changes
  useEffect(() => {
    if (!focusNodeId) {
      targetCamRef.current = { x: 0, y: 0, zoom: 0.88 };
      return;
    }
    const target = nodeMap.get(focusNodeId);
    if (!target) return;
    targetCamRef.current = {
      x: target.posX,
      y: target.posY,
      zoom: target.nodeKind === 'galaxy' ? 1.15 : target.nodeKind === 'system' || target.nodeKind === 'constellation' ? 1.55 : 1.9,
    };
  }, [focusNodeId, nodeMap]);

  const getEffectivePos = useCallback((n: UniverseNode): { x: number; y: number } => {
    const ov = nodePosOverrides.current.get(n.id);
    return ov ? ov : { x: n.posX, y: n.posY };
  }, []);

  const worldToScreen = useCallback((wx: number, wy: number, w: number, h: number, cam: CameraState) => {
    return {
      x: (wx - cam.x) * cam.zoom + w / 2,
      y: (wy - cam.y) * cam.zoom + h / 2,
    };
  }, []);

  const screenToWorld = useCallback((sx: number, sy: number, w: number, h: number, cam: CameraState) => {
    return {
      x: (sx - w / 2) / cam.zoom + cam.x,
      y: (sy - h / 2) / cam.zoom + cam.y,
    };
  }, []);

  const hitTest = useCallback(
    (clientX: number, clientY: number): UniverseNode | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const cam = camRef.current;

      let best: UniverseNode | null = null;
      let bestDist = Infinity;
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        const pos = getEffectivePos(n);
        const sc = worldToScreen(pos.x, pos.y, rect.width, rect.height, cam);
        const baseR = n.nodeKind === 'galaxy' ? 28 : n.nodeKind === 'system' || n.nodeKind === 'constellation' ? 18 : 13;
        const r = Math.max(12, baseR * n.visualSize * Math.min(1.4, Math.max(0.7, cam.zoom)));
        const dx = sx - sc.x;
        const dy = sy - sc.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= r + 7 && dist < bestDist) {
          best = n;
          bestDist = dist;
        }
      }
      return best;
    },
    [nodes, getEffectivePos, worldToScreen]
  );

  // Main render loop (hardware-accelerated Canvas 2D with culling, LOD, volumetric nebulae & soft bloom)
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let resizeRafId = 0;
    let timeSec = 0;
    let lastTs = performance.now();
    let lastReportTs = 0;
    const effectivePaused = motionPaused || reducedMotion;
    const isLight = false;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, visualQuality === 'low_power' ? 1.25 : 2);
      const rect = wrap.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(resizeRafId);
      resizeRafId = requestAnimationFrame(resize);
    });
    ro.observe(wrap);

    const drawFrame = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      if (!effectivePaused) timeSec += dt;

      // Damped smooth camera fly-to + inertia
      const cam = camRef.current;
      const target = targetCamRef.current;
      if (!panActiveRef.current) {
        if (Math.hypot(velRef.current.vx, velRef.current.vy) > 0.08) {
          target.x += velRef.current.vx * dt * 60;
          target.y += velRef.current.vy * dt * 60;
          velRef.current.vx *= Math.pow(0.89, dt * 60);
          velRef.current.vy *= Math.pow(0.89, dt * 60);
        }
      }
      const lerp = effectivePaused ? 0.55 : Math.min(1, dt * 8.5);
      cam.x += (target.x - cam.x) * lerp;
      cam.y += (target.y - cam.y) * lerp;
      cam.zoom += (target.zoom - cam.zoom) * lerp;

      if (onCameraChange && ts - lastReportTs > 120) {
        lastReportTs = ts;
        onCameraChange({ x: cam.x, y: cam.y, zoom: cam.zoom });
      }

      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      ctx.clearRect(0, 0, w, h);

      // 1. Pure obsidian void backdrop gradient
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.82);
      if (isLight) {
        bg.addColorStop(0, '#eef3fa');
        bg.addColorStop(0.55, '#dfe7f2');
        bg.addColorStop(1, '#cfd9e8');
      } else {
        bg.addColorStop(0, '#0c0c10');
        bg.addColorStop(0.45, '#050506');
        bg.addColorStop(1, '#020203');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle architectural crosshairs in obsidian void
      if (!isLight) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.032)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, h * 0.5);
        ctx.lineTo(w, h * 0.5);
        ctx.moveTo(w * 0.5, 0);
        ctx.lineTo(w * 0.5, h);
        ctx.stroke();
      }

      // 2. Layered parallax background starfield
      for (const s of bgStars) {
        const parallax = s.layer === 0 ? 0.14 : s.layer === 1 ? 0.28 : 0.46;
        const sx = (s.x - cam.x * parallax) * (0.6 + cam.zoom * 0.18) + w / 2;
        const sy = (s.y - cam.y * parallax) * (0.6 + cam.zoom * 0.18) + h / 2;
        if (sx < -4 || sx > w + 4 || sy < -4 || sy > h + 4) continue;
        const twinkle = effectivePaused ? 1 : 0.78 + 0.22 * Math.sin(timeSec * (0.7 + s.layer * 0.35) + s.phase);
        ctx.fillStyle = isLight
          ? `rgba(28, 48, 86, ${(s.alpha * 0.22 * twinkle).toFixed(3)})`
          : hexToRgba(s.tint, s.alpha * twinkle);
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Volumetric Galaxy Nebulae (ambient atmospheric depth)
      if (nebulaIntensity > 0.02) {
        for (const n of nodes) {
          if (n.nodeKind !== 'galaxy') continue;
          const pos = getEffectivePos(n);
          const sc = worldToScreen(pos.x, pos.y, w, h, cam);
          const rad = 240 * cam.zoom;
          if (sc.x < -rad || sc.x > w + rad || sc.y < -rad || sc.y > h + rad) continue;
          const neb = ctx.createRadialGradient(sc.x, sc.y, rad * 0.04, sc.x, sc.y, rad);
          const baseAlpha = (isLight ? 0.14 : 0.16) * nebulaIntensity;
          const nebColor = isLight ? n.visualColor : '#e5e7eb';
          neb.addColorStop(0, hexToRgba(nebColor, baseAlpha));
          neb.addColorStop(0.42, hexToRgba(nebColor, baseAlpha * 0.3));
          neb.addColorStop(1, hexToRgba(nebColor, 0));
          ctx.fillStyle = neb;
          ctx.beginPath();
          ctx.arc(sc.x, sc.y, rad, 0, Math.PI * 2);
          ctx.fill();

          if (visualQuality !== 'low_power') {
            ctx.strokeStyle = isLight ? 'rgba(30, 56, 98, 0.08)' : 'rgba(255, 255, 255, 0.09)';
            ctx.lineWidth = 0.65;
            ctx.beginPath();
            ctx.ellipse(sc.x, sc.y, 114 * cam.zoom, 94 * cam.zoom, 0, 0, Math.PI * 2);
            ctx.stroke();

            ctx.setLineDash([2, 7]);
            ctx.strokeStyle = isLight ? 'rgba(30, 56, 98, 0.06)' : 'rgba(255, 255, 255, 0.06)';
            ctx.beginPath();
            ctx.ellipse(sc.x, sc.y, 146 * cam.zoom, 120 * cam.zoom, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }

      // 4. Curved Filaments / Edges + Antinomy tension arcs (batched fast path for large graphs >1500 edges)
      const antinomyPairIds = new Set(antinomies.map((a) => `${a.poleANodeId}:${a.poleBNodeId}`));
      const largeEdges = edges.length > 1500;
      if (largeEdges) {
        const bgEdgeLimit = 2400;
        const step = Math.max(1, Math.ceil(edges.length / bgEdgeLimit));
        ctx.beginPath();
        ctx.setLineDash([]);
        ctx.strokeStyle = isLight ? 'rgba(25, 45, 78, 0.14)' : 'rgba(255, 255, 255, 0.11)';
        ctx.lineWidth = 0.65;
        for (let i = 0; i < edges.length; i += step) {
          const e = edges[i];
          const src = nodeMap.get(e.sourceId);
          const tgt = nodeMap.get(e.targetId);
          if (!src || !tgt) continue;
          const s1 = worldToScreen(src.posX, src.posY, w, h, cam);
          const s2 = worldToScreen(tgt.posX, tgt.posY, w, h, cam);
          if (Math.min(s1.x, s2.x) > w + 40 || Math.max(s1.x, s2.x) < -40 || Math.min(s1.y, s2.y) > h + 40 || Math.max(s1.y, s2.y) < -40) continue;
          ctx.moveTo(s1.x, s1.y);
          ctx.lineTo(s2.x, s2.y);
        }
        ctx.stroke();
        if (selectedNodeId) {
          ctx.beginPath();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
          ctx.lineWidth = 1.4;
          for (const e of edges) {
            if (e.sourceId !== selectedNodeId && e.targetId !== selectedNodeId) continue;
            const src = nodeMap.get(e.sourceId);
            const tgt = nodeMap.get(e.targetId);
            if (!src || !tgt) continue;
            const s1 = worldToScreen(src.posX, src.posY, w, h, cam);
            const s2 = worldToScreen(tgt.posX, tgt.posY, w, h, cam);
            ctx.moveTo(s1.x, s1.y);
            ctx.lineTo(s2.x, s2.y);
          }
          ctx.stroke();
        }
      } else {
        for (const e of edges) {
          const src = nodeMap.get(e.sourceId);
          const tgt = nodeMap.get(e.targetId);
          if (!src || !tgt) continue;
          const p1 = getEffectivePos(src);
          const p2 = getEffectivePos(tgt);
          const s1 = worldToScreen(p1.x, p1.y, w, h, cam);
          const s2 = worldToScreen(p2.x, p2.y, w, h, cam);
          if (Math.min(s1.x, s2.x) > w + 80 || Math.max(s1.x, s2.x) < -80 || Math.min(s1.y, s2.y) > h + 80 || Math.max(s1.y, s2.y) < -80) {
            continue;
          }
          const isHighlighted = selectedNodeId && (e.sourceId === selectedNodeId || e.targetId === selectedNodeId);
          const isAntinomy = e.relationKind === 'antinomy_pair' || antinomyPairIds.has(`${e.sourceId}:${e.targetId}`);

          const mx = (s1.x + s2.x) / 2;
          const my = (s1.y + s2.y) / 2;
          const dx = s2.x - s1.x;
          const dy = s2.y - s1.y;
          const curveOffset = isAntinomy ? 0.22 : 0.08;
          const cx = mx - dy * curveOffset;
          const cy = my + dx * curveOffset;

          ctx.beginPath();
          ctx.moveTo(s1.x, s1.y);
          ctx.quadraticCurveTo(cx, cy, s2.x, s2.y);

          if (isAntinomy) {
            ctx.setLineDash([4, 5]);
            ctx.strokeStyle = isLight ? 'rgba(109, 40, 217, 0.65)' : 'rgba(255, 255, 255, 0.62)';
            ctx.lineWidth = isHighlighted ? 1.8 : 1.1;
          } else if (e.relationKind === 'cross_context' || e.relationKind === 'resonates') {
            ctx.setLineDash([2, 6]);
            ctx.strokeStyle = isHighlighted
              ? 'rgba(255, 255, 255, 0.72)'
              : isLight
              ? 'rgba(30, 58, 102, 0.22)'
              : 'rgba(255, 255, 255, 0.16)';
            ctx.lineWidth = isHighlighted ? 1.2 : 0.65;
          } else {
            ctx.setLineDash([]);
            ctx.strokeStyle = isHighlighted
              ? 'rgba(255, 255, 255, 0.78)'
              : isLight
              ? 'rgba(25, 45, 78, 0.2)'
              : 'rgba(255, 255, 255, 0.15)';
            ctx.lineWidth = isHighlighted ? 1.25 : 0.65;
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // 5. Render Universe Objects (fast dot path for >1500 nodes, full radial halos capped <=180)
      const hoveredId = hoveredIdRef.current;
      const largeNodes = nodes.length > 1500;
      const dotStride = nodes.length > 20000 ? Math.ceil(nodes.length / 8000) : 1;
      let haloBudget = largeNodes ? 180 : Infinity;
      let labelBudget = largeNodes ? 40 : Infinity;
      for (let ni = 0; ni < nodes.length; ni++) {
        const n = nodes[ni];
        const isSel = n.id === selectedNodeId;
        const isHov = n.id === hoveredId;
        const isConnSrc = n.id === connectSourceId;
        const isStruct = n.nodeKind === 'galaxy' || n.nodeKind === 'system' || n.nodeKind === 'constellation';
        if (largeNodes && !isStruct && !isSel && !isHov && !isConnSrc && dotStride > 1 && ni % dotStride !== 0) continue;

        const pos = getEffectivePos(n);
        const sc = worldToScreen(pos.x, pos.y, w, h, cam);
        if (sc.x < -90 || sc.x > w + 90 || sc.y < -90 || sc.y > h + 90) continue;

        if (largeNodes && !isStruct && !isSel && !isHov && !isConnSrc) {
          ctx.fillStyle = isLight ? n.visualColor : 'rgba(255, 255, 255, 0.82)';
          ctx.fillRect(sc.x - 1, sc.y - 1, 2.0, 2.0);
          continue;
        }

        const drift = !effectivePaused && n.orbitSpeed > 0 ? Math.sin(timeSec * (0.4 + n.orbitSpeed * 2) + pos.x * 0.02) * 1.4 : 0;

        const baseRadius =
          n.nodeKind === 'galaxy'
            ? 15
            : n.nodeKind === 'system'
            ? 8.5
            : n.nodeKind === 'constellation'
            ? 7.2
            : n.nodeKind === 'folder' || n.nodeKind === 'subfolder'
            ? 6.4
            : 5.5;
        const radius = Math.max(3.5, baseRadius * n.visualSize * Math.min(1.5, Math.max(0.6, Math.sqrt(cam.zoom))));

        // Pure monochrome obsidian halo bloom
        const nodeCol = isLight ? n.visualColor : '#ffffff';
        if (haloBudget > 0 || isSel || isHov || isConnSrc) {
          if (!isSel && !isHov && !isConnSrc) haloBudget -= 1;
          const glowRadius = radius * (isSel || isConnSrc ? 4.4 : isHov ? 3.8 : 3.0) * n.visualGlow;
          const halo = ctx.createRadialGradient(sc.x, sc.y + drift, radius * 0.1, sc.x, sc.y + drift, glowRadius);
          const alphaMult = isLight ? 0.48 : 0.62;
          halo.addColorStop(0, hexToRgba(nodeCol, n.visualBrightness * 0.5 * alphaMult));
          halo.addColorStop(0.42, hexToRgba(nodeCol, n.visualBrightness * 0.14 * alphaMult));
          halo.addColorStop(1, hexToRgba(nodeCol, 0));
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(sc.x, sc.y + drift, glowRadius, 0, Math.PI * 2);
          ctx.fill();
        }

        // Crisp star core / astronomical monochrome galaxy orb / folder diamond
        if (n.nodeKind === 'folder' || n.nodeKind === 'subfolder') {
          ctx.save();
          ctx.translate(sc.x, sc.y + drift);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = nodeCol;
          ctx.fillRect(-radius * 0.72, -radius * 0.72, radius * 1.44, radius * 1.44);
          ctx.restore();
        } else if (n.nodeKind === 'galaxy') {
          const coreGrad = ctx.createRadialGradient(sc.x, sc.y + drift, 1, sc.x, sc.y + drift, radius * 0.92);
          coreGrad.addColorStop(0, '#ffffff');
          coreGrad.addColorStop(0.32, isLight ? hexToRgba(n.visualColor, 0.72) : 'rgba(255, 255, 255, 0.48)');
          coreGrad.addColorStop(1, isLight ? hexToRgba(n.visualColor, 0.08) : 'rgba(255, 255, 255, 0.04)');
          ctx.fillStyle = coreGrad;
          ctx.beginPath();
          ctx.arc(sc.x, sc.y + drift, radius * 0.92, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = isLight ? hexToRgba(n.visualColor, 0.55) : 'rgba(255, 255, 255, 0.42)';
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.arc(sc.x, sc.y + drift, radius * 1.12, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = isLight ? n.visualColor : '#ffffff';
          ctx.beginPath();
          ctx.arc(sc.x, sc.y + drift, radius * 0.58, 0, Math.PI * 2);
          ctx.fill();
        }

        // Selection / Connect ring (pure monochrome)
        if (isSel || isHov || isConnSrc) {
          ctx.strokeStyle = isConnSrc ? '#ffffff' : isSel ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.48)';
          ctx.lineWidth = isSel || isConnSrc ? 1.4 : 0.9;
          ctx.beginPath();
          ctx.arc(sc.x, sc.y + drift, radius + 7, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Level-of-Detail labels (architectural mono aesthetic)
        const showLabel =
          isSel ||
          isHov ||
          (labelBudget > 0 &&
            (n.nodeKind === 'galaxy' ||
              (cam.zoom >= 0.98 && (n.nodeKind === 'system' || n.nodeKind === 'constellation')) ||
              (!largeNodes && cam.zoom >= 1.15)));

        if (showLabel) {
          if (!isSel && !isHov) labelBudget -= 1;
          const fontSize = n.nodeKind === 'galaxy' ? 11.5 : n.nodeKind === 'system' || n.nodeKind === 'constellation' ? 10 : 9.5;
          ctx.font = `${n.nodeKind === 'galaxy' || isSel ? '500' : '400'} ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          const shortTitle = n.title.length > 30 ? `${n.title.slice(0, 28)}…` : n.title;
          const ly = sc.y + drift + radius + (n.nodeKind === 'galaxy' ? 14 : 9);
          const metrics = ctx.measureText(shortTitle);
          const padX = 6;
          ctx.fillStyle = isLight ? 'rgba(248, 250, 252, 0.78)' : 'rgba(3, 3, 3, 0.72)';
          ctx.fillRect(sc.x - metrics.width / 2 - padX, ly - 2, metrics.width + padX * 2, fontSize + 5);
          ctx.fillStyle = isLight ? 'rgba(18, 28, 44, 0.94)' : isSel || n.nodeKind === 'galaxy' ? '#ffffff' : 'rgba(255, 255, 255, 0.74)';
          ctx.fillText(shortTitle, sc.x, ly);
        }
      }

      if (!document.hidden) rafId = requestAnimationFrame(drawFrame);
      else rafId = 0;
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      } else if (!rafId) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    rafId = requestAnimationFrame(drawFrame);
    return () => {
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(resizeRafId);
      document.removeEventListener('visibilitychange', onVisibility);
      ro.disconnect();
    };
  }, [nodes, edges, antinomies, selectedNodeId, connectSourceId, bgStars, visualQuality, motionPaused, reducedMotion, nebulaIntensity, theme, nodeMap, getEffectivePos, worldToScreen, onCameraChange]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    canvasRef.current?.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      lastPinchDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      panActiveRef.current = true;
      return;
    }

    const hit = hitTest(e.clientX, e.clientY);
    if (hit && connectSourceId && connectSourceId !== hit.id) {
      onConnectComplete(connectSourceId, hit.id);
      return;
    }
    if (hit) {
      const pos = getEffectivePos(hit);
      dragNodeRef.current = { id: hit.id, startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y, moved: false };
      return;
    }
    panActiveRef.current = true;
    lastPanPosRef.current = { x: e.clientX, y: e.clientY };
    velRef.current = { vx: 0, vy: 0 };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (lastPinchDistRef.current) {
        const factor = dist / lastPinchDistRef.current;
        targetCamRef.current.zoom = Math.max(0.32, Math.min(3.5, targetCamRef.current.zoom * factor));
      }
      lastPinchDistRef.current = dist;
      return;
    }

    const drag = dragNodeRef.current;
    if (drag) {
      const dx = (e.clientX - drag.startX) / camRef.current.zoom;
      const dy = (e.clientY - drag.startY) / camRef.current.zoom;
      if (Math.hypot(dx, dy) > 4) {
        drag.moved = true;
        nodePosOverrides.current.set(drag.id, { x: drag.origX + dx, y: drag.origY + dy });
      }
      return;
    }

    if (panActiveRef.current) {
      const dx = (e.clientX - lastPanPosRef.current.x) / camRef.current.zoom;
      const dy = (e.clientY - lastPanPosRef.current.y) / camRef.current.zoom;
      targetCamRef.current.x -= dx;
      targetCamRef.current.y -= dy;
      velRef.current = { vx: -dx * 0.35, vy: -dy * 0.35 };
      lastPanPosRef.current = { x: e.clientX, y: e.clientY };
      return;
    }

    const hit = hitTest(e.clientX, e.clientY);
    hoveredIdRef.current = hit?.id || null;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) lastPinchDistRef.current = null;

    const drag = dragNodeRef.current;
    dragNodeRef.current = null;
    if (drag) {
      if (drag.moved) {
        const pos = nodePosOverrides.current.get(drag.id);
        nodePosOverrides.current.delete(drag.id);
        if (pos && onMoveNodeEnd) onMoveNodeEnd(drag.id, Math.round(pos.x), Math.round(pos.y));
      } else {
        const clicked = nodeMap.get(drag.id) || null;
        onSelectNode(clicked);
      }
      return;
    }

    if (panActiveRef.current) {
      panActiveRef.current = false;
      const dist = Math.hypot(e.clientX - lastPanPosRef.current.x, e.clientY - lastPanPosRef.current.y);
      if (dist < 3 && !hitTest(e.clientX, e.clientY)) {
        onSelectNode(null);
      }
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const before = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, targetCamRef.current);
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const nextZoom = Math.max(0.32, Math.min(3.5, targetCamRef.current.zoom * factor));
      targetCamRef.current.zoom = nextZoom;
      const after = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, targetCamRef.current);
      targetCamRef.current.x += before.x - after.x;
      targetCamRef.current.y += before.y - after.y;
    };
    canvas.addEventListener('wheel', onWheelNative, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheelNative);
  }, [screenToWorld]);

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = hitTest(e.clientX, e.clientY);
    if (hit) {
      onDrillDownNode(hit);
    }
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const hit = hitTest(e.clientX, e.clientY);
    if (hit) onContextMenuNode(hit, e.clientX, e.clientY);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = 48 / Math.max(0.5, targetCamRef.current.zoom);
    if (e.key === 'ArrowLeft') { targetCamRef.current.x -= step; e.preventDefault(); }
    else if (e.key === 'ArrowRight') { targetCamRef.current.x += step; e.preventDefault(); }
    else if (e.key === 'ArrowUp') { targetCamRef.current.y -= step; e.preventDefault(); }
    else if (e.key === 'ArrowDown') { targetCamRef.current.y += step; e.preventDefault(); }
    else if (e.key === '+' || e.key === '=') { targetCamRef.current.zoom = Math.min(3.5, targetCamRef.current.zoom * 1.2); e.preventDefault(); }
    else if (e.key === '-') { targetCamRef.current.zoom = Math.max(0.32, targetCamRef.current.zoom * 0.84); e.preventDefault(); }
    else if (e.key === '0' || e.key === 'Home') { targetCamRef.current = { x: 0, y: 0, zoom: 0.88 }; e.preventDefault(); }
    else if (e.key === 'Escape') { onSelectNode(null); }
  };

  return (
    <div
      ref={wrapRef}
      className="universe-canvas-wrap"
      tabIndex={0}
      role="application"
      aria-label="Интерактивная карта DEEP UNIVERSE. Используйте стрелки для перемещения, +/- для масштабирования, 0 для возврата в центр."
      onKeyDown={handleKeyDown}
    >
      <canvas
        ref={canvasRef}
        className="universe-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleContextMenu}
      />
    </div>
  );
};
