import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { UniverseAntinomy, UniverseEdge, UniverseNode, VisualQualityMode } from '../../shared/types';
import { createSeededRng, kelvinToLinearRgb, sampleSpectralTemperature } from '../proto/catalog';
import {
  SKY_DOME_FRAG,
  SKY_DOME_VERT,
  SPECTRAL_STAR_FRAG,
  SPECTRAL_STAR_VERT,
} from '../proto/shaders';
import {
  packUniverseBuffers,
  type UniverseWorkerBuildRequest,
  type UniverseWorkerBuildResult,
} from '../workers/universeWorker';

export interface ProgressiveLoadStatus {
  phase: 'packing' | 'streaming' | 'ready';
  loaded: number;
  total: number;
  workerUsed: boolean;
  packMs: number;
}

interface Universe3DCanvasProps {
  nodes: UniverseNode[];
  edges: UniverseEdge[];
  antinomies: UniverseAntinomy[];
  scenarios?: Array<{ id: string; title: string; kind: string }>;
  selectedNodeId: string | null;
  focusNodeId: string | null;
  highlightedNodeIds?: Set<string> | null;
  motionPaused: boolean;
  visualQuality: VisualQualityMode;
  onSelectNode: (node: UniverseNode | null) => void;
  onDrillDownNode: (node: UniverseNode) => void;
  onFallbackTo2D: (reason: string) => void;
  onProgressiveStatus?: (status: ProgressiveLoadStatus) => void;
}

const INITIAL_DRAW_SLICE = 3000;
const CHUNK_PER_FRAME = 10000;

/**
 * Integrated Cosmic 3D Engine (Stellarium + Gaia Sky + Astrocortex):
 * - Offloads large graph (>=2000 nodes) sorting, color-caching & typed-array packing to a cancellable Web Worker
 * - Streams drawRange progressively so Frame 1 & interaction unlock immediately even on 50k–100k graphs
 * - Zero hit-sphere Mesh allocations: fast pure-JS ray-to-sphere picking on typed Float32Array positions
 * - Full GPU & worker cleanup on unmount / dependency changes
 */
export const Universe3DCanvas: React.FC<Universe3DCanvasProps> = ({
  nodes,
  edges,
  antinomies,
  scenarios = [],
  selectedNodeId,
  focusNodeId,
  highlightedNodeIds,
  motionPaused,
  visualQuality,
  onSelectNode,
  onDrillDownNode,
  onFallbackTo2D,
  onProgressiveStatus,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [hoverTip, setHoverTip] = useState<{ title: string; kind: string; x: number; y: number } | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const selectedRef = useRef<string | null>(selectedNodeId);
  const focusRef = useRef<string | null>(focusNodeId);
  const pausedRef = useRef(motionPaused);
  const targetCamRef = useRef({ target: new THREE.Vector3(0, 0, 0), sph: new THREE.Spherical(920, Math.PI * 0.34, 0.35) });
  const nodeMapRef = useRef(new Map<string, UniverseNode>());
  const onSelectRef = useRef(onSelectNode);
  const onDrillRef = useRef(onDrillDownNode);
  const onFallbackRef = useRef(onFallbackTo2D);
  const onStatusRef = useRef(onProgressiveStatus);
  const workerReqRef = useRef(0);

  selectedRef.current = selectedNodeId;
  focusRef.current = focusNodeId;
  pausedRef.current = motionPaused;
  onSelectRef.current = onSelectNode;
  onDrillRef.current = onDrillDownNode;
  onFallbackRef.current = onFallbackTo2D;
  onStatusRef.current = onProgressiveStatus;

  useEffect(() => {
    if (!focusNodeId) {
      targetCamRef.current = {
        target: new THREE.Vector3(0, 0, 0),
        sph: new THREE.Spherical(920, Math.PI * 0.34, 0.35),
      };
      return;
    }
    const n = nodeMapRef.current.get(focusNodeId);
    if (!n) return;
    const dist = n.nodeKind === 'galaxy' ? 380 : n.nodeKind === 'system' || n.nodeKind === 'constellation' ? 185 : 88;
    targetCamRef.current = {
      target: new THREE.Vector3(n.posX, n.posZ * 0.5, n.posY),
      sph: new THREE.Spherical(dist, Math.PI * 0.36, targetCamRef.current.sph.theta),
    };
  }, [focusNodeId]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: visualQuality !== 'low_power',
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      onFallbackRef.current('WebGL недоступен на этом устройстве — активирован режим 2D Карта.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    const maxPr = visualQuality === 'cinematic' ? 1.85 : visualQuality === 'balanced' ? 1.4 : 1.1;
    const pr = Math.min(window.devicePixelRatio || 1, maxPr);
    const initW = Math.max(1, host.clientWidth);
    const initH = Math.max(1, host.clientHeight);
    renderer.setPixelRatio(pr);
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    host.appendChild(renderer.domElement);

    const onLost = (e: Event) => { e.preventDefault(); setContextLost(true); };
    const onRestored = () => { setContextLost(false); };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(48, initW / initH, 1, 6500);

    let composer: EffectComposer | null = null;
    let bloom: UnrealBloomPass | null = null;
    const useHdr = visualQuality !== 'low_power' && renderer.capabilities.isWebGL2 && Boolean(renderer.extensions.get('EXT_color_buffer_float'));
    if (visualQuality !== 'low_power') {
      const rt = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(initW * pr)), Math.max(1, Math.floor(initH * pr)), {
        type: useHdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
      });
      composer = new EffectComposer(renderer, rt);
      composer.addPass(new RenderPass(scene, camera));
      bloom = new UnrealBloomPass(new THREE.Vector2(initW, initH), visualQuality === 'cinematic' ? 0.30 : 0.20, 0.48, 0.88);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
    }

    // 1. Milky Way celestial sky dome (renders immediately on Frame 1)
    const skyGeo = new THREE.SphereGeometry(2900, 40, 28);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_DOME_VERT,
      fragmentShader: SKY_DOME_FRAG,
      uniforms: { uIntensity: { value: 0.92 } },
      side: THREE.BackSide,
      depthWrite: false,
    });
    scene.add(new THREE.Mesh(skyGeo, skyMat));

    // 2. Ambient spectral starfield
    const bgCount = visualQuality === 'cinematic' ? 12000 : visualQuality === 'balanced' ? 6000 : 2500;
    const rng = createSeededRng(202612);
    const bgPos = new Float32Array(bgCount * 3);
    const bgCol = new Float32Array(bgCount * 3);
    const bgSz = new Float32Array(bgCount);
    const bgBri = new Float32Array(bgCount);
    const bgPh = new Float32Array(bgCount);
    const bgTw = new Float32Array(bgCount);
    for (let i = 0; i < bgCount; i++) {
      const th = rng() * Math.PI * 2;
      const ph = Math.acos(2 * rng() - 1);
      const r = 1350 + rng() * 1200;
      const p3 = i * 3;
      bgPos[p3] = r * Math.sin(ph) * Math.cos(th);
      bgPos[p3 + 1] = r * Math.cos(ph);
      bgPos[p3 + 2] = r * Math.sin(ph) * Math.sin(th);
      const sp = sampleSpectralTemperature(rng, 0.2);
      const [cr, cg, cb] = kelvinToLinearRgb(sp.temperatureK);
      bgCol[p3] = cr;
      bgCol[p3 + 1] = cg;
      bgCol[p3 + 2] = cb;
      const lum = Math.pow(rng(), 4.2);
      bgSz[i] = 1.6 + lum * 8.0;
      bgBri[i] = 0.20 + lum * 1.15;
      bgPh[i] = rng() * 40;
      bgTw[i] = 0.2;
    }
    const bgGeo = new THREE.BufferGeometry();
    bgGeo.setAttribute('position', new THREE.BufferAttribute(bgPos, 3));
    bgGeo.setAttribute('aColor', new THREE.BufferAttribute(bgCol, 3));
    bgGeo.setAttribute('aSize', new THREE.BufferAttribute(bgSz, 1));
    bgGeo.setAttribute('aBrightness', new THREE.BufferAttribute(bgBri, 1));
    bgGeo.setAttribute('aPhase', new THREE.BufferAttribute(bgPh, 1));
    bgGeo.setAttribute('aTwinkle', new THREE.BufferAttribute(bgTw, 1));
    const bgStarMat = new THREE.ShaderMaterial({
      vertexShader: SPECTRAL_STAR_VERT,
      fragmentShader: SPECTRAL_STAR_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pr },
        uFadeNear: { value: 10 },
        uFadeFar: { value: 0 },
        uScaleMult: { value: 2.2 },
        uMotionPaused: { value: pausedRef.current ? 1 : 0 },
        uBrightnessMult: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    scene.add(new THREE.Mesh ? new THREE.Points(bgGeo, bgStarMat) : new THREE.Points(bgGeo, bgStarMat));

    // Multiverse hypothetical amber trajectories
    if (scenarios.length > 0) {
      const mvVerts = new Float32Array(scenarios.length * 6);
      for (let i = 0; i < scenarios.length; i++) {
        const ang = (i / Math.max(1, scenarios.length)) * Math.PI * 2 + 0.4;
        const rInner = 190;
        const rOuter = 360 + (i % 3) * 70;
        const yOff = 130 + (i % 2) * 55;
        const w = i * 6;
        mvVerts[w] = Math.cos(ang) * rInner;
        mvVerts[w + 1] = yOff * 0.4;
        mvVerts[w + 2] = Math.sin(ang) * rInner;
        mvVerts[w + 3] = Math.cos(ang) * rOuter;
        mvVerts[w + 4] = yOff;
        mvVerts[w + 5] = Math.sin(ang) * rOuter;
      }
      const mvg = new THREE.BufferGeometry();
      mvg.setAttribute('position', new THREE.BufferAttribute(mvVerts, 3));
      scene.add(
        new THREE.LineSegments(
          mvg,
          new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false })
        )
      );
    }

    // Dynamic user graph objects (populated progressively via worker or sync fast path)
    const userStarMat = new THREE.ShaderMaterial({
      vertexShader: SPECTRAL_STAR_VERT,
      fragmentShader: SPECTRAL_STAR_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pr },
        uFadeNear: { value: 6 },
        uFadeFar: { value: 0 },
        uScaleMult: { value: 2.1 },
        uMotionPaused: { value: pausedRef.current ? 1 : 0 },
        uBrightnessMult: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x7aa7e0, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false });
    const antiMat = new THREE.LineBasicMaterial({ color: 0xc4b5fd, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });

    let userGeo: THREE.BufferGeometry | null = null;
    let userPoints: THREE.Points | null = null;
    let edgeGeo: THREE.BufferGeometry | null = null;
    let edgeLines: THREE.LineSegments | null = null;
    let antiGeo: THREE.BufferGeometry | null = null;
    let antiLines: THREE.LineSegments | null = null;
    let activePositions: Float32Array | null = null;
    let activeHitIndices: Int32Array | null = null;
    let activeHitRadii: Float32Array | null = null;
    let activeHitCount = 0;
    let activeNodeIds: string[] = [];
    const activeIdxMap = new Map<string, number>();
    let targetNodeCount = 0;
    let drawnNodeCount = 0;
    let targetEdgeVertCount = 0;
    let drawnEdgeVertCount = 0;
    let lastPackMs = 0;
    let usedWorker = false;
    let disposed = false;

    const nMap = new Map<string, UniverseNode>();
    for (let i = 0; i < nodes.length; i++) nMap.set(nodes[i].id, nodes[i]);
    nodeMapRef.current = nMap;

    const applyPacked = (packed: UniverseWorkerBuildResult, fromWorker: boolean) => {
      if (disposed) return;
      usedWorker = fromWorker;
      lastPackMs = packed.computeMs;
      activePositions = packed.positions;
      activeHitIndices = packed.hitIndices;
      activeHitRadii = packed.hitRadii;
      activeHitCount = packed.hitCount;
      activeNodeIds = packed.nodeIdsOrdered;
      activeIdxMap.clear();
      for (let i = 0; i < activeNodeIds.length; i++) activeIdxMap.set(activeNodeIds[i], i);

      userGeo = new THREE.BufferGeometry();
      userGeo.setAttribute('position', new THREE.BufferAttribute(packed.positions, 3));
      userGeo.setAttribute('aColor', new THREE.BufferAttribute(packed.colors, 3));
      userGeo.setAttribute('aSize', new THREE.BufferAttribute(packed.sizes, 1));
      userGeo.setAttribute('aBrightness', new THREE.BufferAttribute(packed.brightness, 1));
      userGeo.setAttribute('aPhase', new THREE.BufferAttribute(packed.phases, 1));
      userGeo.setAttribute('aTwinkle', new THREE.BufferAttribute(packed.twinkles, 1));
      targetNodeCount = packed.nodeCount;
      drawnNodeCount = Math.min(targetNodeCount, INITIAL_DRAW_SLICE);
      userGeo.setDrawRange(0, drawnNodeCount);
      userPoints = new THREE.Points(userGeo, userStarMat);
      userPoints.frustumCulled = false;
      scene.add(userPoints);

      if (packed.edgeVertCount > 0) {
        edgeGeo = new THREE.BufferGeometry();
        edgeGeo.setAttribute('position', new THREE.BufferAttribute(packed.edgeVerts, 3));
        targetEdgeVertCount = packed.edgeVertCount;
        drawnEdgeVertCount = Math.min(targetEdgeVertCount, INITIAL_DRAW_SLICE * 4);
        edgeGeo.setDrawRange(0, drawnEdgeVertCount);
        edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
        edgeLines.frustumCulled = false;
        scene.add(edgeLines);
      }

      if (packed.antiVertCount > 0) {
        antiGeo = new THREE.BufferGeometry();
        antiGeo.setAttribute('position', new THREE.BufferAttribute(packed.antiVerts, 3));
        antiLines = new THREE.LineSegments(antiGeo, antiMat);
        antiLines.frustumCulled = false;
        scene.add(antiLines);
      }

      const done = drawnNodeCount >= targetNodeCount && drawnEdgeVertCount >= targetEdgeVertCount;
      onStatusRef.current?.({
        phase: done ? 'ready' : 'streaming',
        loaded: drawnNodeCount,
        total: targetNodeCount,
        workerUsed: usedWorker,
        packMs: lastPackMs,
      });
    };

    const reqId = ++workerReqRef.current;
    let worker: Worker | null = null;
    const reqPayload: UniverseWorkerBuildRequest = {
      type: 'build',
      requestId: reqId,
      nodes,
      edges,
      antinomies,
      highlightedIds: highlightedNodeIds && highlightedNodeIds.size > 0 ? Array.from(highlightedNodeIds) : null,
    };

    if (nodes.length >= 2000 && typeof Worker !== 'undefined') {
      onStatusRef.current?.({ phase: 'packing', loaded: 0, total: nodes.length, workerUsed: true, packMs: 0 });
      try {
        worker = new Worker(new URL('../workers/universeWorker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (ev: MessageEvent<UniverseWorkerBuildResult>) => {
          if (disposed || ev.data?.requestId !== workerReqRef.current) return;
          applyPacked(ev.data, true);
          worker?.terminate();
          worker = null;
        };
        worker.onerror = () => {
          if (disposed || reqId !== workerReqRef.current) return;
          worker?.terminate();
          worker = null;
          applyPacked(packUniverseBuffers(reqPayload), false);
        };
        worker.postMessage(reqPayload);
      } catch {
        applyPacked(packUniverseBuffers(reqPayload), false);
      }
    } else {
      applyPacked(packUniverseBuffers(reqPayload), false);
    }

    // Selection reticle ring
    const selRing = new THREE.Mesh(
      new THREE.RingGeometry(18, 20.5, 48),
      new THREE.MeshBasicMaterial({ color: 0x8cc2ff, side: THREE.DoubleSide, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    selRing.visible = false;
    scene.add(selRing);

    const curTarget = targetCamRef.current.target.clone();
    const curSph = targetCamRef.current.sph.clone();
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const rayOrigin = new THREE.Vector3();
    const rayDir = new THREE.Vector3();
    const pointers = new Map<number, { x: number; y: number; btn: number }>();
    let downPos: { x: number; y: number } | null = null;
    let lastPinch: number | null = null;
    let lastTapTs = 0;

    // Pure-JS ray-sphere picking over Float32Array (zero Three.js hit Meshes!)
    const pickAt = (cx: number, cy: number): UniverseNode | null => {
      if (!activePositions || !activeHitIndices || !activeHitRadii || activeHitCount === 0) return null;
      const r = renderer.domElement.getBoundingClientRect();
      ndc.x = ((cx - r.left) / r.width) * 2 - 1;
      ndc.y = -((cy - r.top) / r.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      rayOrigin.copy(raycaster.ray.origin);
      rayDir.copy(raycaster.ray.direction);
      const ox = rayOrigin.x, oy = rayOrigin.y, oz = rayOrigin.z;
      const dx = rayDir.x, dy = rayDir.y, dz = rayDir.z;

      let bestDistSq = Infinity;
      let bestIdx = -1;
      for (let i = 0; i < activeHitCount; i++) {
        const idx = activeHitIndices[i];
        const p3 = idx * 3;
        const vx = activePositions[p3] - ox;
        const vy = activePositions[p3 + 1] - oy;
        const vz = activePositions[p3 + 2] - oz;
        const t = vx * dx + vy * dy + vz * dz;
        if (t < 0) continue;
        const rad = activeHitRadii[i];
        const px = vx - t * dx;
        const py = vy - t * dy;
        const pz = vz - t * dz;
        const perpSq = px * px + py * py + pz * pz;
        if (perpSq <= rad * rad && t * t < bestDistSq) {
          bestDistSq = t * t;
          bestIdx = idx;
        }
      }
      if (bestIdx < 0) return null;
      return nMap.get(activeNodeIds[bestIdx]) || null;
    };

    const onDown = (e: PointerEvent) => {
      renderer.domElement.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, btn: e.button });
      if (pointers.size === 1) { downPos = { x: e.clientX, y: e.clientY }; lastPinch = null; }
      else if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        lastPinch = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      }
    };
    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) {
        const hov = pickAt(e.clientX, e.clientY);
        renderer.domElement.style.cursor = hov ? 'pointer' : 'grab';
        if (hov) {
          const rect = host.getBoundingClientRect();
          setHoverTip({ title: hov.title, kind: hov.nodeKind, x: e.clientX - rect.left, y: e.clientY - rect.top });
        } else {
          setHoverTip(null);
        }
        return;
      }
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, btn: prev.btn });
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (lastPinch && dist > 1) {
          targetCamRef.current.sph.radius = Math.max(45, Math.min(2600, targetCamRef.current.sph.radius * (lastPinch / dist)));
        }
        lastPinch = dist;
        return;
      }
      if (prev.btn === 2 || e.shiftKey) {
        const sc = curSph.radius * 0.0014;
        targetCamRef.current.target.add(new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0).multiplyScalar(-dx * sc));
        targetCamRef.current.target.add(new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1).multiplyScalar(dy * sc));
      } else {
        targetCamRef.current.sph.theta -= dx * 0.0055;
        targetCamRef.current.sph.phi = Math.max(0.1, Math.min(Math.PI - 0.1, targetCamRef.current.sph.phi - dy * 0.0055));
      }
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) lastPinch = null;
      if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) < 6) {
        const hit = pickAt(e.clientX, e.clientY);
        const now = performance.now();
        const isDbl = now - lastTapTs < 300;
        lastTapTs = now;
        if (hit) {
          if (isDbl) onDrillRef.current(hit);
          else onSelectRef.current(hit);
        } else {
          onSelectRef.current(null);
        }
      }
      downPos = null;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetCamRef.current.sph.radius = Math.max(45, Math.min(2600, targetCamRef.current.sph.radius * (e.deltaY > 0 ? 1.14 : 0.88)));
    };
    const onCtx = (e: MouseEvent) => e.preventDefault();

    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointercancel', onUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('contextmenu', onCtx);

    let resizeRaf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        const w = Math.max(1, host.clientWidth);
        const h = Math.max(1, host.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        if (composer) composer.setSize(w, h);
        if (bloom) bloom.setSize(w, h);
      });
    });
    ro.observe(host);

    const prefersReduced =
      typeof window !== 'undefined' &&
      (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.dataset.uiMotion === 'reduced');
    let rafId = 0;
    let simTime = 0;
    let lastTs = performance.now();
    const tick = (ts: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      // Progressive drawRange expansion (never blocks frame rendering)
      if (userGeo && drawnNodeCount < targetNodeCount) {
        drawnNodeCount = Math.min(targetNodeCount, drawnNodeCount + CHUNK_PER_FRAME);
        userGeo.setDrawRange(0, drawnNodeCount);
        const done = drawnNodeCount >= targetNodeCount && drawnEdgeVertCount >= targetEdgeVertCount;
        onStatusRef.current?.({
          phase: done ? 'ready' : 'streaming',
          loaded: drawnNodeCount,
          total: targetNodeCount,
          workerUsed: usedWorker,
          packMs: lastPackMs,
        });
      }
      if (edgeGeo && drawnEdgeVertCount < targetEdgeVertCount) {
        drawnEdgeVertCount = Math.min(targetEdgeVertCount, drawnEdgeVertCount + CHUNK_PER_FRAME * 4);
        edgeGeo.setDrawRange(0, drawnEdgeVertCount);
        if (drawnNodeCount >= targetNodeCount && drawnEdgeVertCount >= targetEdgeVertCount) {
          onStatusRef.current?.({
            phase: 'ready',
            loaded: drawnNodeCount,
            total: targetNodeCount,
            workerUsed: usedWorker,
            packMs: lastPackMs,
          });
        }
      }

      const effectivePaused =
        pausedRef.current ||
        prefersReduced ||
        document.documentElement.dataset.uiMotion === 'reduced';
      if (!effectivePaused) simTime += dt;
      bgStarMat.uniforms.uTime.value = simTime;
      bgStarMat.uniforms.uMotionPaused.value = effectivePaused ? 1 : 0;
      userStarMat.uniforms.uTime.value = simTime;
      userStarMat.uniforms.uMotionPaused.value = effectivePaused ? 1 : 0;

      const damp = effectivePaused ? 1 : 1 - Math.exp(-dt * 6.5);
      curSph.radius += (targetCamRef.current.sph.radius - curSph.radius) * damp;
      curSph.theta += (targetCamRef.current.sph.theta - curSph.theta) * damp;
      curSph.phi += (targetCamRef.current.sph.phi - curSph.phi) * damp;
      curTarget.lerp(targetCamRef.current.target, damp);

      camera.position.setFromSpherical(curSph).add(curTarget);
      camera.lookAt(curTarget);

      if (selectedRef.current && activePositions) {
        const sIdx = activeIdxMap.get(selectedRef.current);
        if (sIdx !== undefined) {
          const p3 = sIdx * 3;
          selRing.visible = true;
          selRing.position.set(activePositions[p3], activePositions[p3 + 1], activePositions[p3 + 2]);
          selRing.quaternion.copy(camera.quaternion);
        }
      } else {
        selRing.visible = false;
      }

      if (composer) composer.render();
      else renderer.render(scene, camera);
      if (!document.hidden) rafId = requestAnimationFrame(tick);
      else rafId = 0;
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      } else if (!rafId && !disposed) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      workerReqRef.current += 1;
      if (worker) {
        worker.terminate();
        worker = null;
      }
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(resizeRaf);
      document.removeEventListener('visibilitychange', onVisibility);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointercancel', onUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onCtx);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      activePositions = null;
      activeHitIndices = null;
      activeHitRadii = null;
      activeNodeIds = [];
      activeIdxMap.clear();
      nodeMapRef.current.clear();

      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.LineSegments) {
          if (obj.geometry && !disposedGeos.has(obj.geometry)) {
            disposedGeos.add(obj.geometry);
            obj.geometry.dispose();
          }
          const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of ms) {
            if (m && !disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          }
        }
      });
      userGeo?.dispose();
      edgeGeo?.dispose();
      antiGeo?.dispose();
      userStarMat.dispose();
      edgeMat.dispose();
      antiMat.dispose();
      if (composer) composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    };
  }, [nodes, edges, antinomies, scenarios, highlightedNodeIds, visualQuality]);

  return (
    <div ref={hostRef} className="universe-canvas-wrap" style={{ position: 'relative', width: '100%', height: '100%' }}>
      {contextLost && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            background: 'rgba(6, 9, 15, 0.88)',
            zIndex: 8,
            color: '#e5edf8',
          }}
        >
          <div>
            <p>Контекст WebGL временно потерян. Восстанавливаем...</p>
            <button type="button" className="btn-secondary" onClick={() => onFallbackTo2D('Переключено вручную на 2D')}>
              Открыть 2D Карту
            </button>
          </div>
        </div>
      )}
      {hoverTip && (
        <div
          style={{
            position: 'absolute',
            left: Math.min(hoverTip.x + 14, 900),
            top: Math.max(12, hoverTip.y - 28),
            padding: '4px 9px',
            borderRadius: 6,
            background: 'rgba(10, 14, 22, 0.82)',
            border: '1px solid rgba(255,255,255,0.14)',
            color: '#edf4fc',
            fontSize: 12,
            pointerEvents: 'none',
            zIndex: 6,
          }}
        >
          {hoverTip.title} · <span style={{ opacity: 0.7 }}>{hoverTip.kind}</span>
        </div>
      )}
    </div>
  );
};
