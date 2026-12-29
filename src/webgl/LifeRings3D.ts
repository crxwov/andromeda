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
  monoColor: string;
  tiltGroup: THREE.Group;
  ringLine: THREE.LineLoop;
  ringMat: THREE.LineBasicMaterial;
  echoRing: THREE.LineLoop;
  echoMat: THREE.LineBasicMaterial;
  orbitDust: THREE.Points;
  orbitDustMat: THREE.ShaderMaterial;
  tickLines: THREE.LineSegments;
  tickMat: THREE.LineBasicMaterial;
  tetherLine: THREE.Line;
  tetherMat: THREE.LineBasicMaterial;
  tetherPos: Float32Array;
  planetGroup: THREE.Group;
  hitMesh: THREE.Mesh;
  hitMat: THREE.MeshBasicMaterial;
  corePinGeo: THREE.BufferGeometry;
  miniCageEdges: THREE.EdgesGeometry;
  planetCoreMat: THREE.MeshBasicMaterial;
  planetRingMat: THREE.LineBasicMaterial;
  haloMesh: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  planetGlow: THREE.Sprite;
  planetGlowMat: THREE.SpriteMaterial;
  radius: number;
  speed: number;
  angle: number;
  labelEl: HTMLButtonElement;
}

const GOLDEN_ANGLE = 2.399963229728653;

// Strict monochrome silver-white ramp matching ANDROMEDA's Web & Tree identity
const MONO_RAMP = ['#f8fafc', '#e5eaf2', '#d2d9e4', '#eef1f6', '#bec7d5', '#dae0ea'];

function monoShadeForIndex(idx: number): string {
  return MONO_RAMP[idx % MONO_RAMP.length];
}

function computeOrbitRadius(idx: number): number {
  if (idx < 6) return 3.85 + idx * 1.6;
  return 3.85 + 5 * 1.6 + (idx - 5) * 1.3;
}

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

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.96)');
    grad.addColorStop(0.16, 'rgba(244, 247, 252, 0.44)');
    grad.addColorStop(0.42, 'rgba(210, 218, 232, 0.12)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildEllipseLine(radiusX: number, radiusZ: number, segments = 192): THREE.BufferGeometry {
  const pts: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(Math.cos(a) * radiusX, 0, Math.sin(a) * radiusZ);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

function buildEllipseTicks(radiusX: number, radiusZ: number, count = 64): THREE.BufferGeometry {
  const pts: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const isMajor = i % 4 === 0;
    const innerScale = isMajor ? 0.958 : 0.982;
    const outerScale = isMajor ? 1.024 : 1.008;
    const cx = Math.cos(a) * radiusX;
    const cz = Math.sin(a) * radiusZ;
    pts.push(cx * innerScale, 0, cz * innerScale, cx * outerScale, 0, cz * outerScale);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

/**
 * Dense incandescent starburst core particles (matches Web's luminous center cluster).
 */
function buildStarburstCluster(count: number, maxR: number, seed: number): THREE.BufferGeometry {
  const rand = seededRand(seed);
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const phase = new Float32Array(count);
  const alpha = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1;
    const th = rand() * Math.PI * 2;
    const sr = Math.sqrt(Math.max(0, 1 - u * u));
    const r = Math.pow(rand(), 2.15) * maxR;
    pos[i * 3] = Math.cos(th) * sr * r;
    pos[i * 3 + 1] = u * r;
    pos[i * 3 + 2] = Math.sin(th) * sr * r;

    const coreBright = 1 - r / maxR;
    size[i] = rand() > 0.88 ? 2.4 + rand() * 1.4 : 0.7 + rand() * 1.25;
    phase[i] = rand() * Math.PI * 2;
    alpha[i] = 0.25 + coreBright * 0.75;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  return geo;
}

/**
 * Crisp radiating micro-rays emanating inside the hollow crystal core (zero solid gray ball!).
 */
function buildCoreRays(count: number, innerR: number, maxR: number, seed: number): THREE.BufferGeometry {
  const rand = seededRand(seed);
  const pts: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const y = 1 - 2 * t;
    const rr = Math.sqrt(Math.max(0, 1 - y * y));
    const th = i * GOLDEN_ANGLE + (rand() - 0.5) * 0.14;
    const dx = Math.cos(th) * rr;
    const dy = y;
    const dz = Math.sin(th) * rr;
    const len = innerR + Math.pow(rand(), 0.7) * (maxR - innerR);
    const start = rand() * 0.12;
    pts.push(dx * start, dy * start, dz * start, dx * len, dy * len, dz * len);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

/**
 * High-precision latitude + longitude geodesic lattice (matches Web's razor-sharp white wireframe aesthetic,
 * sculpted cleanly as a hollow crystalline Sphere instead of a flat shaded bubble).
 */
function buildSphereLatticeLines(radius: number, latCount: number, lonCount: number, segs = 96): THREE.BufferGeometry {
  const pts: number[] = [];
  // Latitude parallels
  for (let l = 1; l <= latCount; l++) {
    const phi = (l / (latCount + 1)) * Math.PI - Math.PI / 2;
    const y = Math.sin(phi) * radius;
    const r = Math.cos(phi) * radius;
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2;
      const a1 = ((s + 1) / segs) * Math.PI * 2;
      pts.push(Math.cos(a0) * r, y, Math.sin(a0) * r, Math.cos(a1) * r, y, Math.sin(a1) * r);
    }
  }
  // Longitude meridians
  for (let m = 0; m < lonCount; m++) {
    const th = (m / lonCount) * Math.PI;
    const ct = Math.cos(th);
    const st = Math.sin(th);
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2;
      const a1 = ((s + 1) / segs) * Math.PI * 2;
      pts.push(
        Math.cos(a0) * ct * radius, Math.sin(a0) * radius, Math.cos(a0) * st * radius,
        Math.cos(a1) * ct * radius, Math.sin(a1) * radius, Math.cos(a1) * st * radius
      );
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

/**
 * Dense crisp white star-points distributed along the Sphere shell + subtle harmonic bands.
 */
function buildSphereShellPoints(count: number, radius: number, seed: number): THREE.BufferGeometry {
  const rand = seededRand(seed);
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const phase = new Float32Array(count);
  const alpha = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const yNorm = 1 - 2 * t;
    const rr = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
    const th = i * GOLDEN_ANGLE;
    const r = radius * (i % 5 === 0 ? 1.0 : 0.96 + rand() * 0.08);
    pos[i * 3] = Math.cos(th) * rr * r;
    pos[i * 3 + 1] = yNorm * r;
    pos[i * 3 + 2] = Math.sin(th) * rr * r;
    const jewel = rand() > 0.87;
    size[i] = jewel ? 2.2 + rand() * 1.1 : 0.75 + rand() * 0.95;
    phase[i] = rand() * Math.PI * 2;
    alpha[i] = jewel ? 0.92 : 0.28 + rand() * 0.44;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  return geo;
}

/**
 * Shimmering particle stream strictly hugging an individual real user orbit ring.
 */
function buildOrbitDustStream(radiusX: number, radiusZ: number, count: number, seed: number): THREE.BufferGeometry {
  const rand = seededRand(seed);
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const phase = new Float32Array(count);
  const alpha = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.05;
    const dr = (rand() - 0.5) * 0.26;
    const dy = (rand() - 0.5) * 0.08;
    pos[i * 3] = Math.cos(a) * (radiusX + dr);
    pos[i * 3 + 1] = dy;
    pos[i * 3 + 2] = Math.sin(a) * (radiusZ + dr);
    size[i] = rand() > 0.85 ? 1.8 + rand() * 0.9 : 0.65 + rand() * 0.8;
    phase[i] = rand() * Math.PI * 2;
    alpha[i] = 0.24 + rand() * 0.56;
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
    const r = minR + Math.pow(rand(), 0.72) * (maxR - minR);
    pos[i * 3] = Math.cos(theta) * sr * r;
    pos[i * 3 + 1] = u * r * 0.82;
    pos[i * 3 + 2] = Math.sin(theta) * sr * r;
    size[i] = rand() > 0.9 ? 1.8 + rand() * 0.7 : 0.6 + rand() * 0.8;
    phase[i] = rand() * Math.PI * 2;
    alpha[i] = 0.14 + rand() * 0.36;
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
        float twinkle = 0.78 + 0.22 * sin(uTime * 1.25 + aPhase);
        vAlpha = aAlpha * twinkle;
        float dist = max(5.5, -mv.z);
        gl_PointSize = clamp(aSize * uPixelRatio * (26.0 / dist), 1.0, 9.5);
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
        float soft = pow(1.0 - d, 2.2);
        vec3 col = mix(vec3(0.84, 0.87, 0.92), vec3(1.0), smoothstep(0.52, 0.0, d));
        gl_FragColor = vec4(col, soft * vAlpha * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * Monochrome Light-Sculpture 3D Sphere & Data-Driven Orbital Ladder (LifeRings3D):
 * Matches the crystalline white-on-obsidian craft of Web (02) and Tree (03):
 * - 0 spheres: hollow geodesic crystal sphere + blazing starburst core + delicate rays + ground ripples (ZERO fake orbits!).
 * - 1..N spheres: Sphere core + EXACTLY N monochrome double-hairline particle-stream orbits + sculpted mini-star nodes.
 * - Strict monochrome silver-white palette (no rainbow colors).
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
  private readonly coreShellGroup = new THREE.Group();
  private readonly innerStarburstGroup = new THREE.Group();
  private readonly coreSprite: THREE.Sprite;
  private readonly coreBurstMat: THREE.ShaderMaterial;
  private readonly coreShellMat: THREE.ShaderMaterial;
  private readonly coreLatticeMat: THREE.LineBasicMaterial;
  private readonly coreInnerLatticeMat: THREE.LineBasicMaterial;
  private readonly coreRayMat: THREE.LineBasicMaterial;
  private readonly baseRippleMats: THREE.LineBasicMaterial[] = [];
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
  private readonly dpr: number;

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
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height);
    this.renderer.setClearColor(0x030304, 1);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.cursor = 'grab';
    this.renderer.domElement.style.touchAction = 'pan-y';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030304);
    this.scene.add(this.rootGroup);
    this.rootGroup.add(this.coreGroup);
    this.coreGroup.add(this.coreShellGroup);
    this.coreGroup.add(this.innerStarburstGroup);

    this.camera = new THREE.PerspectiveCamera(38, this.width / this.height, 0.5, 220);
    this.camera.position.set(0, 2.8, 10.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.enableZoom = false; // Plain wheel scrolls page; Ctrl+Wheel zooms 3D
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 68;
    this.controls.autoRotate = !this.reducedMotion;
    this.controls.autoRotateSpeed = 0.22;

    const isCompact = this.width < 520;
    this.glowTexture = createGlowTexture();

    // 1. Hollow Pure-White Crystal Geodesic Sphere (matches Web's razor-sharp wireframe beauty!)
    const outerLatGeo = buildSphereLatticeLines(1.92, 9, 12, 96);
    this.coreLatticeMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerLattice = new THREE.LineSegments(outerLatGeo, this.coreLatticeMat);
    this.coreShellGroup.add(outerLattice);
    this.extraDisposables.push(outerLatGeo, this.coreLatticeMat);

    // Inner counter-tilted secondary icosahedral crystal cage (layered glass-like precision depth!)
    const icoGeo = new THREE.IcosahedronGeometry(1.42, 1);
    const icoEdges = new THREE.EdgesGeometry(icoGeo);
    icoGeo.dispose();
    this.coreInnerLatticeMat = new THREE.LineBasicMaterial({
      color: 0xe6ebf5,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerCage = new THREE.LineSegments(icoEdges, this.coreInnerLatticeMat);
    innerCage.rotation.set(0.32, 0.2, -0.18);
    this.innerStarburstGroup.add(innerCage);
    this.extraDisposables.push(icoEdges, this.coreInnerLatticeMat);

    // 2. Dense Luminous Shell Micro-Stars (gives the Sphere living scintillation like Tree & Web!)
    const shellGeo = buildSphereShellPoints(isCompact ? 950 : 1650, 1.92, 202612);
    this.coreShellMat = createStarShaderMaterial(this.dpr, 0.96);
    const shellPoints = new THREE.Points(shellGeo, this.coreShellMat);
    this.coreShellGroup.add(shellPoints);
    this.extraDisposables.push(shellGeo, this.coreShellMat);

    // 3. Incandescent Starburst Core Cluster + Delicate Radiating Light Filaments
    const burstGeo = buildStarburstCluster(isCompact ? 550 : 950, 0.96, 88211);
    this.coreBurstMat = createStarShaderMaterial(this.dpr, 1.0);
    const burstPoints = new THREE.Points(burstGeo, this.coreBurstMat);
    this.innerStarburstGroup.add(burstPoints);
    this.extraDisposables.push(burstGeo, this.coreBurstMat);

    const rayGeo = buildCoreRays(isCompact ? 72 : 120, 0.55, 1.62, 55109);
    this.coreRayMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreRays = new THREE.LineSegments(rayGeo, this.coreRayMat);
    this.innerStarburstGroup.add(coreRays);
    this.extraDisposables.push(rayGeo, this.coreRayMat);

    const spriteMat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: 0xffffff,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coreSprite = new THREE.Sprite(spriteMat);
    this.coreSprite.scale.set(3.2, 3.2, 1);
    this.coreGroup.add(this.coreSprite);

    // 4. Subtle Flat Optical Ground Ripples beneath the sphere (echoes Tree's ref_2 base — NOT orbits!)
    const rippleRadii = [1.55, 2.15];
    rippleRadii.forEach((rr, i) => {
      const rGeo = buildEllipseLine(rr, rr, 128);
      const rMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: i === 0 ? 0.14 : 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const rLoop = new THREE.LineLoop(rGeo, rMat);
      rLoop.position.y = -2.18;
      this.coreGroup.add(rLoop);
      this.baseRippleMats.push(rMat);
      this.extraDisposables.push(rGeo, rMat);
    });

    // 5. Distant Quiet Starfield Atmosphere
    const deepGeo = buildDeepStarPoints(isCompact ? 260 : 480, 14.0, 42.0, 91307);
    this.deepStarsMat = createStarShaderMaterial(this.dpr, 0.56);
    const deepStars = new THREE.Points(deepGeo, this.deepStarsMat);
    this.rootGroup.add(deepStars);
    this.extraDisposables.push(deepGeo, this.deepStarsMat);

    // Single faint placeholder orbit shown right after clicking create while naming sphere 1
    const phGeo = buildEllipseLine(3.85, 3.85, 192);
    const phMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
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
      const base = this.initialized ? 11.4 : 9.4;
      return this.camera.aspect < 1 ? base / Math.max(0.62, this.camera.aspect) : base;
    }
    const maxR = computeOrbitRadius(ringCount - 1) * 1.18 + 1.3;
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const distV = maxR / Math.tan(vFov / 2);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.45, this.camera.aspect));
    const distH = maxR / Math.tan(hFov / 2);
    return THREE.MathUtils.clamp(Math.max(distV * 0.72, distH * 1.08), 11.8, 62);
  }

  private disposeEntry(entry: RingEntry): void {
    this.rootGroup.remove(entry.tiltGroup);
    this.rootGroup.remove(entry.tetherLine);
    entry.ringLine.geometry.dispose();
    entry.ringMat.dispose();
    entry.echoRing.geometry.dispose();
    entry.echoMat.dispose();
    entry.orbitDust.geometry.dispose();
    entry.orbitDustMat.dispose();
    entry.tickLines.geometry.dispose();
    entry.tickMat.dispose();
    entry.tetherLine.geometry.dispose();
    entry.tetherMat.dispose();
    entry.hitMesh.geometry.dispose();
    entry.hitMat.dispose();
    entry.corePinGeo.dispose();
    entry.miniCageEdges.dispose();
    entry.planetCoreMat.dispose();
    entry.planetRingMat.dispose();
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
    // Scale the crystal core gracefully once real user orbits surround it
    this.coreGroup.scale.setScalar(hasRings ? 0.78 : 1.0);
    this.coreLatticeMat.opacity = hasRings ? (selectedId ? 0.14 : 0.22) : 0.28;
    this.coreInnerLatticeMat.opacity = hasRings ? (selectedId ? 0.10 : 0.16) : 0.22;
    this.coreShellMat.uniforms.uOpacity.value = hasRings ? (selectedId ? 0.44 : 0.68) : 0.96;
    this.coreRayMat.opacity = hasRings ? 0.12 : 0.22;
    this.baseRippleMats.forEach((m, i) => {
      m.opacity = hasRings ? 0 : i === 0 ? 0.14 : 0.08;
    });

    const incomingIds = new Set(rings.map((r) => r.id));
    for (const [id, entry] of this.entries) {
      if (!incomingIds.has(id)) {
        this.disposeEntry(entry);
        this.entries.delete(id);
      }
    }

    rings.forEach((meta, idx) => {
      const monoColor = monoShadeForIndex(idx); // Strict monochrome regardless of legacy stored colors
      const radius = computeOrbitRadius(idx);
      const [tiltX, tiltZ] = computeOrbitTilt(idx);
      const existing = this.entries.get(meta.id);

      if (existing) {
        const radiusChanged = Math.abs(existing.radius - radius) > 0.001;
        existing.meta = meta;
        existing.monoColor = monoColor;
        existing.radius = radius;
        existing.tiltGroup.rotation.set(tiltX, 0, tiltZ);
        if (radiusChanged) {
          existing.ringLine.geometry.dispose();
          existing.ringLine.geometry = buildEllipseLine(radius, radius * 0.96, 192);
          existing.echoRing.geometry.dispose();
          existing.echoRing.geometry = buildEllipseLine(radius * 1.018, radius * 0.96 * 1.018, 192);
          existing.orbitDust.geometry.dispose();
          existing.orbitDust.geometry = buildOrbitDustStream(radius, radius * 0.96, 150, 7700 + idx * 919);
          existing.tickLines.geometry.dispose();
          existing.tickLines.geometry = buildEllipseTicks(radius, radius * 0.96, 64);
        }
        const dot = existing.labelEl.querySelector('.lr3d-dot') as HTMLElement | null;
        if (dot) dot.style.backgroundColor = monoColor;
        const txt = existing.labelEl.querySelector('.lr3d-text') as HTMLElement | null;
        if (txt) txt.textContent = meta.name;
        existing.labelEl.style.setProperty('--planet-color', monoColor);
        return;
      }

      const tiltGroup = new THREE.Group();
      tiltGroup.rotation.set(tiltX, 0, tiltZ);

      // 1. Primary razor-sharp white orbit line
      const ringGeo = buildEllipseLine(radius, radius * 0.96, 192);
      const ringMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(monoColor),
        transparent: true,
        opacity: 0.44,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ringLine = new THREE.LineLoop(ringGeo, ringMat);
      tiltGroup.add(ringLine);

      // 2. Subtle parallel echo orbit ring (double-hairline architectural instrument finish)
      const echoGeo = buildEllipseLine(radius * 1.018, radius * 0.96 * 1.018, 192);
      const echoMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const echoRing = new THREE.LineLoop(echoGeo, echoMat);
      tiltGroup.add(echoRing);

      // 3. Shimmering particle stream strictly hugging THIS orbit ring
      const dustGeo = buildOrbitDustStream(radius, radius * 0.96, 150, 7700 + idx * 919);
      const orbitDustMat = createStarShaderMaterial(this.dpr, 0.72);
      const orbitDust = new THREE.Points(dustGeo, orbitDustMat);
      tiltGroup.add(orbitDust);

      // 4. Precision azimuth graduation ticks belonging strictly to THIS orbit
      const tickGeo = buildEllipseTicks(radius, radius * 0.96, 64);
      const tickMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const tickLines = new THREE.LineSegments(tickGeo, tickMat);
      tiltGroup.add(tickLines);

      // 5. Radial tether back to central starburst core (visible ONLY when selected/hovered)
      const tetherPos = new Float32Array(6);
      const tetherGeo = new THREE.BufferGeometry();
      tetherGeo.setAttribute('position', new THREE.BufferAttribute(tetherPos, 3));
      const tetherMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const tetherLine = new THREE.Line(tetherGeo, tetherMat);
      this.rootGroup.add(tetherLine);

      // 6. Sculpted Hollow Miniature Star-Node (NOT a flat colored marble!)
      const planetGroup = new THREE.Group();
      const hitGeo = new THREE.SphereGeometry(0.55, 16, 16);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData.ringId = meta.id;
      planetGroup.add(hitMesh);

      const corePinGeo = new THREE.SphereGeometry(0.18, 20, 20);
      const planetCoreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const corePin = new THREE.Mesh(corePinGeo, planetCoreMat);
      planetGroup.add(corePin);

      const miniCageGeo = new THREE.IcosahedronGeometry(0.38, 0);
      const miniCageEdges = new THREE.EdgesGeometry(miniCageGeo);
      miniCageGeo.dispose();
      const planetRingMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const miniCage = new THREE.LineSegments(miniCageEdges, planetRingMat);
      planetGroup.add(miniCage);

      const haloGeo = new THREE.RingGeometry(0.54, 0.59, 44);
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      planetGroup.add(haloMesh);

      const planetGlowMat = new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: 0xffffff,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const planetGlow = new THREE.Sprite(planetGlowMat);
      planetGlow.scale.set(2.1, 2.1, 1);
      planetGroup.add(planetGlow);

      tiltGroup.add(planetGroup);
      this.rootGroup.add(tiltGroup);

      // Monochrome DOM pill label locked to 3D projection (safe DOM nodes)
      const labelEl = document.createElement('button');
      labelEl.type = 'button';
      labelEl.className = 'lr3d-label';
      labelEl.style.setProperty('--planet-color', monoColor);
      const dotEl = document.createElement('span');
      dotEl.className = 'lr3d-dot';
      dotEl.style.backgroundColor = monoColor;
      const txt = document.createElement('span');
      txt.className = 'lr3d-text';
      txt.textContent = meta.name;
      labelEl.appendChild(dotEl);
      labelEl.appendChild(txt);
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

      const angle = idx * GOLDEN_ANGLE + 0.55;
      const speed = (idx % 2 === 0 ? 1 : -1) * Math.max(0.045, 0.13 - idx * 0.008);
      planetGroup.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius * 0.96);

      this.entries.set(meta.id, {
        meta,
        monoColor,
        tiltGroup,
        ringLine,
        ringMat,
        echoRing,
        echoMat,
        orbitDust,
        orbitDustMat,
        tickLines,
        tickMat,
        tetherLine,
        tetherMat,
        tetherPos,
        planetGroup,
        hitMesh,
        hitMat,
        corePinGeo,
        miniCageEdges,
        planetCoreMat,
        planetRingMat,
        haloMesh,
        haloMat,
        planetGlow,
        planetGlowMat,
        radius,
        speed,
        angle,
        labelEl,
      });
    });

    if (rings.length !== prevCount || prevInit !== initialized) {
      const dist = this.computeIdealCameraDistance(rings.length);
      this.camera.position.set(0, dist * 0.34, dist * 0.94);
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
    this.camera.position.set(0, dist * 0.34, dist * 0.94);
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
    const meshes = Array.from(this.entries.values()).map((e) => e.hitMesh);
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
    this.coreBurstMat.uniforms.uPixelRatio.value = dpr;
    this.coreShellMat.uniforms.uPixelRatio.value = dpr;
    this.deepStarsMat.uniforms.uPixelRatio.value = dpr;
    for (const entry of this.entries.values()) {
      entry.orbitDustMat.uniforms.uPixelRatio.value = dpr;
    }
  }

  private readonly loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
    if (this.contextLost) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now;
    this.elapsed += dt;

    if (!this.reducedMotion) {
      this.coreBurstMat.uniforms.uTime.value = this.elapsed;
      this.coreShellMat.uniforms.uTime.value = this.elapsed;
      this.deepStarsMat.uniforms.uTime.value = this.elapsed;
      this.coreShellGroup.rotation.y += dt * 0.06;
      this.coreShellGroup.rotation.x = Math.sin(this.elapsed * 0.14) * 0.08;
      this.innerStarburstGroup.rotation.y -= dt * 0.11;
      this.innerStarburstGroup.rotation.z = Math.cos(this.elapsed * 0.18) * 0.09;
      if (this.placeholderRing.visible) {
        this.placeholderRing.rotation.y += dt * 0.08;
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
      if (!this.reducedMotion) {
        entry.orbitDustMat.uniforms.uTime.value = this.elapsed;
        entry.planetGroup.children[2].rotation.y += dt * (isSelected ? 0.7 : 0.35);
        entry.planetGroup.children[2].rotation.x += dt * 0.2;
      }
      entry.haloMesh.quaternion.copy(this.camera.quaternion);
      const scaleTarget = isSelected ? 1.48 : isHovered ? 1.24 : 1.0;
      entry.planetGroup.scale.lerp(this.worldVec.set(scaleTarget, scaleTarget, scaleTarget), Math.min(1, dt * 8));

      const ringOpacityTarget = isSelected ? 0.94 : isHovered ? 0.74 : this.selectedId ? 0.12 : 0.42;
      entry.ringMat.opacity += (ringOpacityTarget - entry.ringMat.opacity) * Math.min(1, dt * 7);
      entry.echoMat.opacity += ((isSelected ? 0.34 : this.selectedId ? 0.04 : 0.14) - entry.echoMat.opacity) * Math.min(1, dt * 7);
      entry.tickMat.opacity += ((isSelected ? 0.72 : isHovered ? 0.48 : this.selectedId ? 0.06 : 0.26) - entry.tickMat.opacity) * Math.min(1, dt * 7);
      entry.orbitDustMat.uniforms.uOpacity.value += ((isSelected ? 0.95 : isHovered ? 0.80 : this.selectedId ? 0.16 : 0.66) - entry.orbitDustMat.uniforms.uOpacity.value) * Math.min(1, dt * 7);
      entry.planetRingMat.opacity = isSelected ? 0.98 : isHovered ? 0.84 : this.selectedId ? 0.34 : 0.72;
      entry.haloMat.opacity = isSelected ? 0.84 : isHovered ? 0.56 : 0.26;
      entry.planetGlowMat.opacity = isSelected ? 0.82 : isHovered ? 0.54 : 0.26;
      entry.planetGlow.scale.setScalar(isSelected ? 3.5 : isHovered ? 2.6 : 1.9);

      entry.planetGroup.getWorldPosition(this.worldVec);

      const tetherTarget = isSelected ? 0.54 : isHovered ? 0.28 : 0.0;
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
    (this.coreSprite.material as THREE.Material).dispose();
    this.glowTexture.dispose();
    this.placeholderRing.geometry.dispose();
    (this.placeholderRing.material as THREE.Material).dispose();
    this.controls.dispose();
    this.renderer.dispose();
    dom.remove();
  }
}
