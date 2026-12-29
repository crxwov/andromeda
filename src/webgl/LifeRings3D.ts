import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export interface LifeRing3DInput {
  id: string;
  name: string;
  color: string;
  index: number;
}

export interface LifeRings3DCallbacks {
  onSelectRing: (id: string | null) => void;
  onHoverRing?: (id: string | null) => void;
  onContextLostChange?: (lost: boolean) => void;
}

interface RingEntry {
  meta: LifeRing3DInput;
  tiltGroup: THREE.Group;
  ringLine: THREE.LineLoop;
  ringMat: THREE.LineBasicMaterial;
  tickLines: THREE.LineSegments;
  tickMat: THREE.LineBasicMaterial;
  tetherLine: THREE.Line;
  tetherMat: THREE.LineBasicMaterial;
  tetherPos: Float32Array;
  planetGroup: THREE.Group;
  planetMesh: THREE.Mesh;
  planetMat: THREE.ShaderMaterial;
  haloMesh: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  planetGlow: THREE.Sprite;
  planetGlowMat: THREE.SpriteMaterial;
  radius: number;
  tiltX: number;
  tiltZ: number;
  speed: number;
  angle: number;
  labelEl: HTMLButtonElement;
}

const GOLDEN_ANGLE = 2.399963229728653;

/**
 * Pure orbital ladder math: N user spheres -> EXACTLY N real 3D orbits.
 * Zero fake decorative rings, zero overlapping spaghetti.
 */
function computeOrbitRadius(idx: number): number {
  if (idx < 6) return 3.6 + idx * 1.55;
  return 3.6 + 5 * 1.55 + (idx - 5) * 1.25;
}

// Restrained alternating astronomical tilts (never wild crisscrossing angles)
const TILT_TABLE: Array<[number, number]> = [
  [0.18, -0.06],
  [-0.20, 0.08],
  [0.24, 0.12],
  [-0.16, -0.14],
  [0.28, -0.08],
  [-0.26, 0.11],
];

function computeOrbitTilt(idx: number): [number, number] {
  const base = TILT_TABLE[idx % TILT_TABLE.length];
  const cycle = Math.floor(idx / TILT_TABLE.length);
  const bump = cycle * 0.04;
  return [base[0] + (base[0] >= 0 ? bump : -bump), base[1]];
}

function createGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.20, 'rgba(236, 240, 248, 0.36)');
    grad.addColorStop(0.50, 'rgba(186, 196, 212, 0.08)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildEllipseLine(radiusX: number, radiusZ: number, segments = 160): THREE.BufferGeometry {
  const pts: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(Math.cos(a) * radiusX, 0, Math.sin(a) * radiusZ);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

function buildEllipseTicks(radiusX: number, radiusZ: number, count = 60): THREE.BufferGeometry {
  const pts: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const isMajor = i % 5 === 0;
    const innerScale = isMajor ? 0.965 : 0.985;
    const outerScale = isMajor ? 1.015 : 1.005;
    const cx = Math.cos(a) * radiusX;
    const cz = Math.sin(a) * radiusZ;
    pts.push(cx * innerScale, 0, cz * innerScale, cx * outerScale, 0, cz * outerScale);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Tight micro-shell of star dust clinging directly to the central core surface.
 * Keeps the naked core (0 spheres) visually rich & alive without pretending there are orbits.
 */
function buildCoreAuraPoints(count: number, minR: number, maxR: number, seed: number): THREE.BufferGeometry {
  const rand = seededRand(seed);
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const phase = new Float32Array(count);
  const alpha = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const yNorm = 1 - 2 * t;
    const rr = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
    const th = i * GOLDEN_ANGLE + (rand() - 0.5) * 0.25;
    const r = minR + Math.pow(rand(), 1.35) * (maxR - minR);
    pos[i * 3] = Math.cos(th) * rr * r;
    pos[i * 3 + 1] = yNorm * r;
    pos[i * 3 + 2] = Math.sin(th) * rr * r;
    size[i] = rand() > 0.86 ? 2.0 + rand() * 1.1 : 0.7 + rand() * 1.0;
    phase[i] = rand() * Math.PI * 2;
    alpha[i] = 0.22 + (1 - (r - minR) / (maxR - minR)) * 0.52;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  return geo;
}

function buildDeepStarPoints(count: number, minR: number, maxR: number, seed: number): THREE.BufferGeometry {
  const rand = seededRand(seed);
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const phase = new Float32Array(count);
  const alpha = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const sr = Math.sqrt(Math.max(0, 1 - u * u));
    const r = minR + Math.pow(rand(), 0.75) * (maxR - minR);
    pos[i * 3] = Math.cos(theta) * sr * r;
    pos[i * 3 + 1] = u * r * 0.82;
    pos[i * 3 + 2] = Math.sin(theta) * sr * r;
    size[i] = rand() > 0.92 ? 1.8 + rand() * 0.7 : 0.6 + rand() * 0.8;
    phase[i] = rand() * Math.PI * 2;
    alpha[i] = 0.12 + rand() * 0.34;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  return geo;
}

function createStarShaderMaterial(pixelRatio: number, baseOpacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uOpacity: { value: baseOpacity },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aPhase;
      attribute float aAlpha;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float twinkle = 0.80 + 0.20 * sin(uTime * 1.15 + aPhase);
        vAlpha = aAlpha * twinkle;
        float dist = max(6.0, -mv.z);
        gl_PointSize = clamp(aSize * uPixelRatio * (24.0 / dist), 1.0, 9.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c) * 2.0;
        if (d > 1.0) discard;
        float soft = pow(1.0 - d, 2.3);
        vec3 col = mix(vec3(0.76, 0.80, 0.88), vec3(1.0), smoothstep(0.55, 0.0, d));
        gl_FragColor = vec4(col, soft * vAlpha * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * Volumetric monochrome Fresnel shader for the naked Core AND user orbital planets.
 */
function createCoreShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewPos);
        float ndv = clamp(dot(n, v), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 2.8);
        float innerGlow = pow(ndv, 2.2);
        // Subtle organic banded surface drift so the sphere feels sculpted and alive (never flat white)
        float band = 0.5 + 0.5 * sin(vLocalPos.y * 9.0 + sin(vLocalPos.x * 5.0 + uTime * 0.4) * 1.4 - uTime * 0.28);
        float micro = 0.5 + 0.5 * sin(vLocalPos.z * 14.0 + vLocalPos.x * 11.0 + uTime * 0.35);
        float grain = mix(0.84, 1.0, band * 0.65 + micro * 0.35);
        float breath = 0.94 + 0.06 * sin(uTime * 1.15);

        vec3 voidCol = vec3(0.06, 0.07, 0.09);
        vec3 midCol = vec3(0.46, 0.49, 0.54);
        vec3 rimCol = vec3(0.96, 0.97, 1.0);
        vec3 coreCol = vec3(0.92, 0.94, 0.97);

        vec3 col = mix(voidCol, midCol, innerGlow * 0.52 * grain);
        col = mix(col, coreCol, pow(ndv, 4.4) * 0.62 * breath);
        col += rimCol * fresnel * 0.92 * breath;
        gl_FragColor = vec4(col, 0.98);
      }
    `,
    transparent: true,
  });
}

function createPlanetShaderMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uEmphasis: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uEmphasis;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewPos);
        vec3 l = normalize(vec3(0.45, 0.65, 0.72));
        float ndl = clamp(dot(n, l), 0.0, 1.0);
        float ndv = clamp(dot(n, v), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 2.5);
        vec3 base = uColor * (0.28 + 0.72 * ndl);
        vec3 rim = mix(uColor, vec3(1.0), 0.55) * fresnel * (0.55 + 0.45 * uEmphasis);
        vec3 outCol = base * (0.85 + 0.25 * uEmphasis) + rim;
        gl_FragColor = vec4(outCol, 1.0);
      }
    `,
  });
}

/**
 * Pure Data-Driven 3D Orrery (LifeRings3D):
 * - 0 spheres: pure luminous sculpted Core + micro surface dust + calm starfield (ZERO fake rings).
 * - 1 sphere: Core + EXACTLY 1 real orbit ring + 1 sculpted 3D planet.
 * - N spheres: Core + EXACTLY N clearly spaced, tilted 3D orbits with aspect-aware auto-framing.
 * - Selecting a sphere dims others, sharpens its ticks, and draws a single radial tether to the core.
 */
export class LifeRings3D {
  private readonly container: HTMLElement;
  private readonly labelLayer: HTMLElement;
  private readonly callbacks: LifeRings3DCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(-99, -99);
  private readonly projVec = new THREE.Vector3();
  private readonly worldVec = new THREE.Vector3();

  private readonly rootGroup = new THREE.Group();
  private readonly coreGroup = new THREE.Group();
  private readonly coreSphere: THREE.Mesh;
  private readonly coreMat: THREE.ShaderMaterial;
  private readonly coreSprite: THREE.Sprite;
  private readonly coreAuraPoints: THREE.Points;
  private readonly coreAuraMat: THREE.ShaderMaterial;
  private readonly deepStarsMat: THREE.ShaderMaterial;
  private readonly glowTexture: THREE.CanvasTexture;
  private readonly placeholderRing: THREE.LineLoop;
  private readonly extraDisposables: Array<{ dispose(): void }> = [];

  private readonly entries = new Map<string, RingEntry>();
  private initialized = false;
  private selectedId: string | null = null;
  private hoveredId: string | null = null;
  private disposed = false;
  private contextLost = false;
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private width = 1;
  private height = 1;
  private pointerDownPos = { x: 0, y: 0 };
  private readonly resizeObserver: ResizeObserver;
  private readonly reducedMotion: boolean;

  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onPointerLeaveBound: () => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onContextLostBound: (e: Event) => void;
  private readonly onContextRestoredBound: () => void;

  constructor(container: HTMLElement, labelLayer: HTMLElement, callbacks: LifeRings3DCallbacks) {
    this.container = container;
    this.labelLayer = labelLayer;
    this.callbacks = callbacks;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    this.width = Math.max(1, container.clientWidth);
    this.height = Math.max(1, container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height);
    this.renderer.setClearColor(0x050608, 1);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.cursor = 'grab';
    this.renderer.domElement.style.touchAction = 'pan-y';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050608);
    this.scene.add(this.rootGroup);
    this.rootGroup.add(this.coreGroup);

    this.camera = new THREE.PerspectiveCamera(38, this.width / this.height, 0.5, 220);
    this.camera.position.set(0, 3.2, 11.5);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.enableZoom = false; // Plain wheel scrolls page; Ctrl+Wheel zooms 3D
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 68;
    this.controls.autoRotate = !this.reducedMotion;
    this.controls.autoRotateSpeed = 0.22;

    // 1. Sculpted Central Core (pure Fresnel pearl-graphite orb — no fake orbits attached!)
    this.glowTexture = createGlowTexture();
    const coreGeo = new THREE.SphereGeometry(1.18, 56, 56);
    this.coreMat = createCoreShaderMaterial();
    this.coreSphere = new THREE.Mesh(coreGeo, this.coreMat);
    this.coreGroup.add(this.coreSphere);

    const spriteMat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: 0xeaf0fa,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coreSprite = new THREE.Sprite(spriteMat);
    this.coreSprite.scale.set(5.4, 5.4, 1);
    this.coreGroup.add(this.coreSprite);

    // Tight micro dust hugging the core surface (radius 1.24..1.95) — zero fake rings!
    const isCompact = this.width < 520;
    const auraGeo = buildCoreAuraPoints(isCompact ? 520 : 880, 1.24, 1.98, 202612);
    this.coreAuraMat = createStarShaderMaterial(dpr, 0.88);
    this.coreAuraPoints = new THREE.Points(auraGeo, this.coreAuraMat);
    this.coreGroup.add(this.coreAuraPoints);
    this.extraDisposables.push(auraGeo, this.coreAuraMat);

    // Distant quiet background starfield (depth atmosphere only, never looks like orbits)
    const deepGeo = buildDeepStarPoints(isCompact ? 260 : 440, 14.0, 38.0, 91307);
    this.deepStarsMat = createStarShaderMaterial(dpr, 0.55);
    const deepStars = new THREE.Points(deepGeo, this.deepStarsMat);
    this.rootGroup.add(deepStars);
    this.extraDisposables.push(deepGeo, this.deepStarsMat);

    // Single faint placeholder orbit shown ONLY right after clicking "Создать первую сферу" while user picks a name
    const phGeo = buildEllipseLine(3.6, 3.6, 160);
    const phMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.placeholderRing = new THREE.LineLoop(phGeo, phMat);
    this.placeholderRing.rotation.set(0.18, 0, -0.06);
    this.placeholderRing.visible = false;
    this.rootGroup.add(this.placeholderRing);

    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerUpBound = this.handlePointerUp.bind(this);
    this.onPointerLeaveBound = this.handlePointerLeave.bind(this);
    this.onWheelBound = this.handleWheel.bind(this);
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.callbacks.onContextLostChange?.(true);
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.callbacks.onContextLostChange?.(false);
    };

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMoveBound);
    dom.addEventListener('pointerdown', this.onPointerDownBound);
    dom.addEventListener('pointerup', this.onPointerUpBound);
    dom.addEventListener('pointerleave', this.onPointerLeaveBound);
    dom.addEventListener('wheel', this.onWheelBound, { passive: false });
    dom.addEventListener('webglcontextlost', this.onContextLostBound, false);
    dom.addEventListener('webglcontextrestored', this.onContextRestoredBound, false);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private computeIdealCameraDistance(ringCount: number): number {
    if (ringCount === 0) {
      const base = this.initialized ? 11.5 : 8.6;
      return this.camera.aspect < 1 ? base / Math.max(0.68, this.camera.aspect) : base;
    }
    const maxR = computeOrbitRadius(ringCount - 1) * 1.18 + 1.2;
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const distV = maxR / Math.tan(vFov / 2);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.45, this.camera.aspect));
    const distH = maxR / Math.tan(hFov / 2);
    return THREE.MathUtils.clamp(Math.max(distV * 0.72, distH * 1.06), 11.5, 62);
  }

  private disposeEntry(entry: RingEntry): void {
    this.rootGroup.remove(entry.tiltGroup);
    this.rootGroup.remove(entry.tetherLine);
    entry.ringLine.geometry.dispose();
    entry.ringMat.dispose();
    entry.tickLines.geometry.dispose();
    entry.tickMat.dispose();
    entry.tetherLine.geometry.dispose();
    entry.tetherMat.dispose();
    entry.planetMesh.geometry.dispose();
    entry.planetMat.dispose();
    entry.haloMesh.geometry.dispose();
    entry.haloMat.dispose();
    entry.planetGlowMat.dispose();
    entry.labelEl.remove();
  }

  public setState(initialized: boolean, rings: LifeRing3DInput[], selectedId: string | null): void {
    const prevCount = this.entries.size;
    const prevInit = this.initialized;
    this.initialized = initialized;
    this.selectedId = selectedId;

    const hasRings = rings.length > 0;
    this.placeholderRing.visible = initialized && !hasRings;
    // Scale core gracefully down slightly once real user orbits appear around it
    const coreTargetScale = hasRings ? 0.84 : 1.0;
    this.coreGroup.scale.setScalar(coreTargetScale);
    (this.coreSprite.material as THREE.SpriteMaterial).opacity = hasRings ? 0.34 : 0.44;
    this.coreAuraMat.uniforms.uOpacity.value = hasRings ? 0.56 : 0.88;

    const incomingIds = new Set(rings.map((r) => r.id));
    for (const [id, entry] of this.entries) {
      if (!incomingIds.has(id)) {
        this.disposeEntry(entry);
        this.entries.delete(id);
      }
    }

    rings.forEach((meta, idx) => {
      const radius = computeOrbitRadius(idx);
      const [tiltX, tiltZ] = computeOrbitTilt(idx);
      const existing = this.entries.get(meta.id);

      if (existing) {
        existing.meta = meta;
        existing.radius = radius;
        existing.tiltX = tiltX;
        existing.tiltZ = tiltZ;
        existing.tiltGroup.rotation.set(tiltX, 0, tiltZ);
        existing.ringLine.geometry.dispose();
        existing.ringLine.geometry = buildEllipseLine(radius, radius * 0.96, 160);
        existing.tickLines.geometry.dispose();
        existing.tickLines.geometry = buildEllipseTicks(radius, radius * 0.96, 60);
        existing.planetMat.uniforms.uColor.value.set(meta.color);
        existing.ringMat.color.set(meta.color);
        existing.tickMat.color.set(meta.color);
        existing.haloMat.color.set(meta.color);
        existing.planetGlowMat.color.set(meta.color);
        existing.tetherMat.color.set(meta.color);
        const dot = existing.labelEl.querySelector('.lr3d-dot') as HTMLElement | null;
        if (dot) dot.style.backgroundColor = meta.color;
        const txt = existing.labelEl.querySelector('.lr3d-text') as HTMLElement | null;
        if (txt) txt.textContent = meta.name;
        existing.labelEl.style.setProperty('--planet-color', meta.color);
        return;
      }

      const tiltGroup = new THREE.Group();
      tiltGroup.rotation.set(tiltX, 0, tiltZ);

      const ringGeo = buildEllipseLine(radius, radius * 0.96, 160);
      const ringMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(meta.color),
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const ringLine = new THREE.LineLoop(ringGeo, ringMat);
      tiltGroup.add(ringLine);

      // Subtle azimuth ticks belonging strictly to THIS real orbit ring
      const tickGeo = buildEllipseTicks(radius, radius * 0.96, 60);
      const tickMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(meta.color),
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      });
      const tickLines = new THREE.LineSegments(tickGeo, tickMat);
      tiltGroup.add(tickLines);

      // Radial tether back to core (visible ONLY when this ring is selected/hovered!)
      const tetherPos = new Float32Array(6);
      const tetherGeo = new THREE.BufferGeometry();
      tetherGeo.setAttribute('position', new THREE.BufferAttribute(tetherPos, 3));
      const tetherMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(meta.color),
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const tetherLine = new THREE.Line(tetherGeo, tetherMat);
      this.rootGroup.add(tetherLine);

      const planetGroup = new THREE.Group();
      const planetGeo = new THREE.SphereGeometry(0.36, 32, 32);
      const planetMat = createPlanetShaderMaterial(meta.color);
      const planetMesh = new THREE.Mesh(planetGeo, planetMat);
      planetMesh.userData.ringId = meta.id;
      planetGroup.add(planetMesh);

      const haloGeo = new THREE.RingGeometry(0.54, 0.61, 40);
      const haloMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(meta.color),
        transparent: true,
        opacity: 0.30,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      planetGroup.add(haloMesh);

      const planetGlowMat = new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: new THREE.Color(meta.color),
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const planetGlow = new THREE.Sprite(planetGlowMat);
      planetGlow.scale.set(2.0, 2.0, 1);
      planetGroup.add(planetGlow);

      tiltGroup.add(planetGroup);
      this.rootGroup.add(tiltGroup);

      // Crisp un-scaled DOM pill button locked to 3D planet projection
      const labelEl = document.createElement('button');
      labelEl.type = 'button';
      labelEl.className = 'lr3d-label';
      labelEl.style.setProperty('--planet-color', meta.color);
      labelEl.innerHTML = `<span class="lr3d-dot" style="background:${meta.color}"></span><span class="lr3d-text"></span>`;
      const txt = labelEl.querySelector('.lr3d-text') as HTMLElement;
      txt.textContent = meta.name;
      labelEl.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onSelectRing(this.selectedId === meta.id ? null : meta.id);
      });
      labelEl.addEventListener('pointerenter', () => {
        this.hoveredId = meta.id;
        this.callbacks.onHoverRing?.(meta.id);
      });
      labelEl.addEventListener('pointerleave', () => {
        if (this.hoveredId === meta.id) {
          this.hoveredId = null;
          this.callbacks.onHoverRing?.(null);
        }
      });
      this.labelLayer.appendChild(labelEl);

      // Golden-angle spacing guarantees orbits distribute evenly around the clock
      const angle = idx * GOLDEN_ANGLE + 0.55;
      const speed = (idx % 2 === 0 ? 1 : -1) * Math.max(0.045, 0.13 - idx * 0.008);
      planetGroup.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius * 0.96);

      this.entries.set(meta.id, {
        meta,
        tiltGroup,
        ringLine,
        ringMat,
        tickLines,
        tickMat,
        tetherLine,
        tetherMat,
        tetherPos,
        planetGroup,
        planetMesh,
        planetMat,
        haloMesh,
        haloMat,
        planetGlow,
        planetGlowMat,
        radius,
        tiltX,
        tiltZ,
        speed,
        angle,
        labelEl,
      });
    });

    // Re-frame camera cleanly whenever ring count changes (0 -> 1 -> 2 -> ... -> 12+)
    if (rings.length !== prevCount || prevInit !== initialized) {
      const dist = this.computeIdealCameraDistance(rings.length);
      this.camera.position.set(0, dist * 0.36, dist * 0.93);
      this.controls.target.set(0, 0, 0);
      this.controls.update();
    }
  }

  public zoomBy(delta: number): void {
    const dir = this.camera.position.clone().sub(this.controls.target);
    const nextLen = THREE.MathUtils.clamp(dir.length() + delta, this.controls.minDistance, this.controls.maxDistance);
    dir.setLength(nextLen);
    this.camera.position.copy(this.controls.target).add(dir);
  }

  public resetView(): void {
    const dist = this.computeIdealCameraDistance(this.entries.size);
    this.camera.position.set(0, dist * 0.36, dist * 0.93);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  private handleWheel(e: WheelEvent): void {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    this.zoomBy(e.deltaY * 0.025);
  }

  private handlePointerMove(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    const hitId = this.pickPlanet();
    if (hitId !== this.hoveredId) {
      this.hoveredId = hitId;
      this.renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
      this.callbacks.onHoverRing?.(hitId);
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.renderer.domElement.style.cursor = 'grabbing';
  }

  private handlePointerUp(e: PointerEvent): void {
    this.renderer.domElement.style.cursor = this.hoveredId ? 'pointer' : 'grab';
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (moved < 6) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const hitId = this.pickPlanet();
      if (hitId) {
        this.callbacks.onSelectRing(this.selectedId === hitId ? null : hitId);
      }
    }
  }

  private handlePointerLeave(): void {
    this.hoveredId = null;
    this.renderer.domElement.style.cursor = 'grab';
  }

  private pickPlanet(): string | null {
    if (this.entries.size === 0) return null;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const meshes = Array.from(this.entries.values()).map((e) => e.planetMesh);
    const hits = this.raycaster.intersectObjects(meshes, false);
    if (hits.length > 0) {
      return (hits[0].object.userData.ringId as string) || null;
    }
    return null;
  }

  private handleResize(): void {
    if (this.disposed) return;
    this.width = Math.max(1, this.container.clientWidth);
    this.height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.coreAuraMat.uniforms.uPixelRatio.value = dpr;
    this.deepStarsMat.uniforms.uPixelRatio.value = dpr;
  }

  private readonly loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
    if (this.contextLost) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now;
    this.elapsed += dt;

    if (!this.reducedMotion) {
      this.coreMat.uniforms.uTime.value = this.elapsed;
      this.coreAuraMat.uniforms.uTime.value = this.elapsed;
      this.deepStarsMat.uniforms.uTime.value = this.elapsed;
      this.coreAuraPoints.rotation.y += dt * 0.08;
      this.coreAuraPoints.rotation.x = Math.sin(this.elapsed * 0.14) * 0.08;
      const pulse = 1 + Math.sin(this.elapsed * 1.15) * 0.03;
      this.coreSphere.scale.setScalar(pulse);
      if (this.placeholderRing.visible) {
        this.placeholderRing.rotation.y += dt * 0.09;
      }
    }

    this.controls.autoRotate = !this.reducedMotion && !this.selectedId && !this.hoveredId;
    this.controls.update();

    const projected: Array<{ entry: RingEntry; x: number; y: number; depth: number; visible: boolean }> = [];

    for (const entry of this.entries.values()) {
      const isSelected = entry.meta.id === this.selectedId;
      const isHovered = entry.meta.id === this.hoveredId;
      const moveFactor = this.reducedMotion ? 0 : isSelected || isHovered ? 0.12 : 1;

      entry.angle += entry.speed * dt * moveFactor;
      entry.planetGroup.position.set(
        Math.cos(entry.angle) * entry.radius,
        0,
        Math.sin(entry.angle) * entry.radius * 0.96
      );
      entry.haloMesh.quaternion.copy(this.camera.quaternion);
      const scaleTarget = isSelected ? 1.48 : isHovered ? 1.24 : 1.0;
      entry.planetMesh.scale.lerp(this.worldVec.set(scaleTarget, scaleTarget, scaleTarget), Math.min(1, dt * 8));
      entry.haloMesh.scale.lerp(this.worldVec.set(scaleTarget * 1.15, scaleTarget * 1.15, 1), Math.min(1, dt * 8));
      entry.planetMat.uniforms.uEmphasis.value += ((isSelected ? 1 : isHovered ? 0.55 : 0) - entry.planetMat.uniforms.uEmphasis.value) * Math.min(1, dt * 8);

      const ringOpacityTarget = isSelected ? 0.92 : isHovered ? 0.72 : this.selectedId ? 0.13 : 0.40;
      entry.ringMat.opacity += (ringOpacityTarget - entry.ringMat.opacity) * Math.min(1, dt * 7);
      const tickOpacityTarget = isSelected ? 0.68 : isHovered ? 0.46 : this.selectedId ? 0.06 : 0.22;
      entry.tickMat.opacity += (tickOpacityTarget - entry.tickMat.opacity) * Math.min(1, dt * 7);

      entry.haloMat.opacity = isSelected ? 0.80 : isHovered ? 0.54 : 0.22;
      entry.planetGlowMat.opacity = isSelected ? 0.66 : isHovered ? 0.42 : 0.14;
      entry.planetGlow.scale.setScalar(isSelected ? 3.2 : isHovered ? 2.4 : 1.7);

      entry.planetMesh.getWorldPosition(this.worldVec);

      // Update radial tether ONLY when selected or hovered so user instantly sees which orbit holds their sphere
      const tetherTarget = isSelected ? 0.48 : isHovered ? 0.26 : 0.0;
      entry.tetherMat.opacity += (tetherTarget - entry.tetherMat.opacity) * Math.min(1, dt * 8);
      if (entry.tetherMat.opacity > 0.01) {
        entry.tetherPos[0] = 0;
        entry.tetherPos[1] = 0;
        entry.tetherPos[2] = 0;
        entry.tetherPos[3] = this.worldVec.x;
        entry.tetherPos[4] = this.worldVec.y;
        entry.tetherPos[5] = this.worldVec.z;
        entry.tetherLine.geometry.attributes.position.needsUpdate = true;
        entry.tetherLine.visible = true;
      } else {
        entry.tetherLine.visible = false;
      }

      this.projVec.copy(this.worldVec).project(this.camera);
      const sx = (this.projVec.x * 0.5 + 0.5) * this.width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * this.height;
      const visible = this.initialized && this.projVec.z >= -1 && this.projVec.z <= 1;
      projected.push({ entry, x: sx, y: sy, depth: this.projVec.z, visible });
    }

    projected.sort((a, b) => a.y - b.y);
    const placed: Array<{ x: number; y: number }> = [];
    for (const p of projected) {
      let lx = p.x + 14;
      let ly = p.y - 11;
      for (const prev of placed) {
        if (Math.abs(lx - prev.x) < 120 && Math.abs(ly - prev.y) < 28) {
          ly = prev.y + 30;
        }
      }
      lx = Math.max(12, Math.min(this.width - 140, lx));
      ly = Math.max(36, Math.min(this.height - 86, ly));
      placed.push({ x: lx, y: ly });

      const el = p.entry.labelEl;
      if (!p.visible) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }
      const isSelected = p.entry.meta.id === this.selectedId;
      const isHovered = p.entry.meta.id === this.hoveredId;
      el.classList.toggle('lr3d-label--active', isSelected || isHovered);
      el.style.opacity = this.selectedId && !isSelected && !isHovered ? '0.38' : '1';
      el.style.pointerEvents = 'auto';
      el.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0)`;
      el.style.zIndex = isSelected ? '15' : isHovered ? '14' : String(Math.max(1, Math.round((1 - p.depth) * 10)));
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMoveBound);
    dom.removeEventListener('pointerdown', this.onPointerDownBound);
    dom.removeEventListener('pointerup', this.onPointerUpBound);
    dom.removeEventListener('pointerleave', this.onPointerLeaveBound);
    dom.removeEventListener('wheel', this.onWheelBound);
    dom.removeEventListener('webglcontextlost', this.onContextLostBound);
    dom.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    for (const entry of this.entries.values()) {
      this.disposeEntry(entry);
    }
    this.entries.clear();
    for (const d of this.extraDisposables) {
      d.dispose();
    }
    this.extraDisposables.length = 0;
    this.coreSphere.geometry.dispose();
    this.coreMat.dispose();
    (this.coreSprite.material as THREE.Material).dispose();
    this.glowTexture.dispose();
    this.placeholderRing.geometry.dispose();
    (this.placeholderRing.material as THREE.Material).dispose();
    this.controls.dispose();
    this.renderer.dispose();
    dom.remove();
  }
}
