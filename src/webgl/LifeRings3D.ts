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
  planetGroup: THREE.Group;
  planetMesh: THREE.Mesh;
  planetMat: THREE.MeshBasicMaterial;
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

function createGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.90)');
    grad.addColorStop(0.18, 'rgba(235, 240, 248, 0.34)');
    grad.addColorStop(0.48, 'rgba(190, 200, 218, 0.08)');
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

function buildTickRing(radius: number, count = 72): THREE.BufferGeometry {
  const pts: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const isMajor = i % 6 === 0;
    const inner = radius - (isMajor ? 0.34 : 0.14);
    const outer = radius + (isMajor ? 0.12 : 0.04);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    pts.push(ca * inner, 0, sa * inner, ca * outer, 0, sa * outer);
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
 * Generates Fibonacci-distributed surface points on a celestial sphere shell
 * plus delicate drifting meridian bands to match the visual richness of Web & Tree modes.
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
    const ringR = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
    const theta = i * GOLDEN_ANGLE;
    // Slight harmonic shell layering creates subtle cosmic depth instead of a sterile ball
    const r = radius * (0.94 + rand() * 0.12 + Math.sin(yNorm * Math.PI * 4) * 0.025);
    pos[i * 3] = Math.cos(theta) * ringR * r;
    pos[i * 3 + 1] = yNorm * r;
    pos[i * 3 + 2] = Math.sin(theta) * ringR * r;

    const bright = rand() > 0.88;
    size[i] = bright ? 2.2 + rand() * 1.4 : 0.85 + rand() * 1.15;
    phase[i] = rand() * Math.PI * 2;
    alpha[i] = bright ? 0.82 : 0.24 + rand() * 0.36;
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
    pos[i * 3 + 1] = u * r * 0.78;
    pos[i * 3 + 2] = Math.sin(theta) * sr * r;
    size[i] = rand() > 0.9 ? 1.9 + rand() * 0.9 : 0.65 + rand() * 0.95;
    phase[i] = rand() * Math.PI * 2;
    alpha[i] = 0.14 + rand() * 0.42;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  return geo;
}

function buildFilamentWeb(radius: number, anchorCount: number, seed: number): THREE.BufferGeometry {
  const rand = seededRand(seed);
  const anchors: THREE.Vector3[] = [];
  for (let i = 0; i < anchorCount; i++) {
    const t = (i + 0.5) / anchorCount;
    const y = 1 - 2 * t;
    const rr = Math.sqrt(Math.max(0, 1 - y * y));
    const th = i * GOLDEN_ANGLE;
    anchors.push(new THREE.Vector3(Math.cos(th) * rr * radius, y * radius, Math.sin(th) * rr * radius));
  }
  const pts: number[] = [];
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    // Connect nearby shell anchors delicately to echo the constellation web
    for (let j = i + 1; j < anchors.length; j++) {
      const b = anchors[j];
      const d = a.distanceTo(b);
      if (d < radius * 0.88 && rand() > 0.36) {
        pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }
    // Delicate radial tether from selected anchors toward the core
    if (i % 5 === 0) {
      pts.push(0, 0, 0, a.x * 0.88, a.y * 0.88, a.z * 0.88);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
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
        float twinkle = 0.78 + 0.22 * sin(uTime * 1.15 + aPhase);
        vAlpha = aAlpha * twinkle;
        float dist = max(6.0, -mv.z);
        gl_PointSize = clamp(aSize * uPixelRatio * (26.0 / dist), 1.0, 10.0);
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
        vec3 col = mix(vec3(0.76, 0.80, 0.88), vec3(1.0), smoothstep(0.55, 0.0, d));
        gl_FragColor = vec4(col, soft * vAlpha * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function createCoreFresnelMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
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
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewPos);
        float ndv = clamp(dot(n, v), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 3.2);
        float core = pow(ndv, 3.6);
        float breath = 0.92 + 0.08 * sin(uTime * 1.3);
        vec3 baseCol = vec3(0.05, 0.06, 0.08);
        vec3 rimCol = vec3(0.95, 0.96, 0.99);
        vec3 innerCol = vec3(0.96, 0.97, 1.0);
        vec3 col = mix(baseCol, innerCol, core * 0.56 * breath) + rimCol * fresnel * 0.84 * breath;
        gl_FragColor = vec4(col, 0.94);
      }
    `,
    transparent: true,
  });
}

/**
 * Cinematic 3D Life-Rings Astrolabe & Sphere Orrery.
 * Combines a volumetric Fresnel core, geodesic particle shell, constellation filaments,
 * precision meridian rings with azimuth ticks, and locked 3D orbital rings/labels.
 * Plain mouse wheel scrolls the page smoothly; Ctrl+Wheel (or zoomBy) zooms the 3D camera.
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
  private readonly astrolabeGroup = new THREE.Group();
  private readonly innerShellGroup = new THREE.Group();
  private readonly outerBandGroup = new THREE.Group();
  private readonly coreSphere: THREE.Mesh;
  private readonly coreMat: THREE.ShaderMaterial;
  private readonly coreSprite: THREE.Sprite;
  private readonly placeholderRing: THREE.LineLoop;
  private readonly glowTexture: THREE.CanvasTexture;

  private readonly shellPointsMat: THREE.ShaderMaterial;
  private readonly deepStarsMat: THREE.ShaderMaterial;
  private readonly filamentMat: THREE.LineBasicMaterial;
  private readonly meridianMats: THREE.LineBasicMaterial[] = [];
  private readonly tickMat: THREE.LineBasicMaterial;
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
    this.rootGroup.add(this.astrolabeGroup);
    this.astrolabeGroup.add(this.innerShellGroup);
    this.astrolabeGroup.add(this.outerBandGroup);

    this.camera = new THREE.PerspectiveCamera(38, this.width / this.height, 0.5, 180);
    this.camera.position.set(0, 6.2, 19.5);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    // Plain mouse wheel scrolls the page effortlessly; Ctrl+Wheel zooms camera
    this.controls.enableZoom = false;
    this.controls.minDistance = 8.5;
    this.controls.maxDistance = 42;
    this.controls.autoRotate = !this.reducedMotion;
    this.controls.autoRotateSpeed = 0.24;

    // 1. Volumetric Fresnel Core Sphere (replaces flat white dot)
    this.glowTexture = createGlowTexture();
    const coreGeo = new THREE.SphereGeometry(0.62, 48, 48);
    this.coreMat = createCoreFresnelMaterial();
    this.coreSphere = new THREE.Mesh(coreGeo, this.coreMat);
    this.rootGroup.add(this.coreSphere);

    const spriteMat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: 0xeaf0f8,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coreSprite = new THREE.Sprite(spriteMat);
    this.coreSprite.scale.set(5.2, 5.2, 1);
    this.rootGroup.add(this.coreSprite);

    // 2. Luminous Geodesic Surface Particle Shell (gives Sphere the same cinematic depth as Web & Tree)
    const isCompact = this.width < 520;
    const shellGeo = buildSphereShellPoints(isCompact ? 900 : 1400, 3.65, 202612);
    this.shellPointsMat = createStarShaderMaterial(dpr, 0.92);
    const shellPoints = new THREE.Points(shellGeo, this.shellPointsMat);
    this.innerShellGroup.add(shellPoints);
    this.extraDisposables.push(shellGeo, this.shellPointsMat);

    // 3. Distant Ambient Starfield Volume (gentle depth parallax)
    const deepGeo = buildDeepStarPoints(isCompact ? 320 : 520, 7.5, 24.0, 91307);
    this.deepStarsMat = createStarShaderMaterial(dpr, 0.62);
    const deepStars = new THREE.Points(deepGeo, this.deepStarsMat);
    this.rootGroup.add(deepStars);
    this.extraDisposables.push(deepGeo, this.deepStarsMat);

    // 4. Delicate Internal Constellation Filaments
    const filGeo = buildFilamentWeb(3.45, 28, 44123);
    this.filamentMat = new THREE.LineBasicMaterial({
      color: 0xdce2ec,
      transparent: true,
      opacity: 0.10,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const filaments = new THREE.LineSegments(filGeo, this.filamentMat);
    this.innerShellGroup.add(filaments);
    this.extraDisposables.push(filGeo, this.filamentMat);

    // 5. Armillary Meridian & Latitude Hairline Rings (precision celestial instrument aesthetic)
    const ringSpecs: Array<{ rx: number; rz: number; rotX: number; rotY: number; rotZ: number; opacity: number; target: THREE.Group }> = [
      { rx: 3.65, rz: 3.65, rotX: 0, rotY: 0, rotZ: 0, opacity: 0.24, target: this.outerBandGroup }, // Equator
      { rx: 3.65, rz: 3.65, rotX: Math.PI / 2, rotY: 0, rotZ: 0, opacity: 0.18, target: this.innerShellGroup }, // Prime meridian
      { rx: 3.65, rz: 3.65, rotX: Math.PI / 2, rotY: Math.PI / 3, rotZ: 0, opacity: 0.13, target: this.innerShellGroup },
      { rx: 3.65, rz: 3.65, rotX: Math.PI / 2, rotY: (Math.PI * 2) / 3, rotZ: 0, opacity: 0.13, target: this.innerShellGroup },
      { rx: 4.35, rz: 4.35, rotX: 0.34, rotY: 0.1, rotZ: -0.22, opacity: 0.28, target: this.outerBandGroup }, // Primary tilted astrolabe ring
      { rx: 5.15, rz: 4.85, rotX: -0.26, rotY: 0.4, rotZ: 0.31, opacity: 0.15, target: this.outerBandGroup }, // Outer calm halo orbit
      { rx: 2.35, rz: 2.35, rotX: 0.14, rotY: 0, rotZ: 0.18, opacity: 0.20, target: this.innerShellGroup }, // Inner gimbal ring
    ];
    for (const spec of ringSpecs) {
      const geo = buildEllipseLine(spec.rx, spec.rz, 160);
      const mat = new THREE.LineBasicMaterial({
        color: 0xe6ebf3,
        transparent: true,
        opacity: spec.opacity,
        depthWrite: false,
      });
      const line = new THREE.LineLoop(geo, mat);
      line.rotation.set(spec.rotX, spec.rotY, spec.rotZ);
      spec.target.add(line);
      this.meridianMats.push(mat);
      this.extraDisposables.push(geo, mat);
    }

    // 6. Precision Azimuth Graduation Ticks on Primary Astrolabe Ring
    const tickGeo = buildTickRing(4.35, 72);
    this.tickMat = new THREE.LineBasicMaterial({
      color: 0xeef2f7,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });
    const tickLines = new THREE.LineSegments(tickGeo, this.tickMat);
    tickLines.rotation.set(0.34, 0.1, -0.22);
    this.outerBandGroup.add(tickLines);
    this.extraDisposables.push(tickGeo, this.tickMat);

    // Subtle polar axis spine line (editorial instrument anchor)
    const axisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -4.4, 0),
      new THREE.Vector3(0, 4.4, 0),
    ]);
    const axisMat = new THREE.LineBasicMaterial({
      color: 0xd8dee9,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    });
    const axisLine = new THREE.Line(axisGeo, axisMat);
    this.innerShellGroup.add(axisLine);
    this.meridianMats.push(axisMat);
    this.extraDisposables.push(axisGeo, axisMat);

    // Single initial hairline 3D placeholder ring (visible right after clicking create before naming a sphere)
    const phGeo = buildEllipseLine(5.4, 5.4, 160);
    const phMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.placeholderRing = new THREE.LineLoop(phGeo, phMat);
    this.placeholderRing.rotation.set(0.24, 0, -0.14);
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

  public setState(initialized: boolean, rings: LifeRing3DInput[], selectedId: string | null): void {
    this.initialized = initialized;
    this.selectedId = selectedId;

    const hasRings = rings.length > 0;
    this.placeholderRing.visible = initialized && !hasRings;
    this.coreSprite.scale.setScalar(hasRings ? 3.8 : 5.2);
    (this.coreSprite.material as THREE.SpriteMaterial).opacity = hasRings ? 0.34 : 0.44;

    // Dial back decorative astrolabe gently when user's own spheres populate the orbit
    this.shellPointsMat.uniforms.uOpacity.value = hasRings ? (selectedId ? 0.36 : 0.56) : 0.92;
    this.filamentMat.opacity = hasRings ? (selectedId ? 0.04 : 0.07) : 0.10;
    this.tickMat.opacity = hasRings ? 0.14 : 0.26;
    const merScale = hasRings ? (selectedId ? 0.42 : 0.65) : 1.0;
    const baseOpacities = [0.24, 0.18, 0.13, 0.13, 0.28, 0.15, 0.20, 0.12];
    this.meridianMats.forEach((m, i) => {
      m.opacity = (baseOpacities[i] ?? 0.15) * merScale;
    });

    const incomingIds = new Set(rings.map((r) => r.id));

    // Remove deleted rings
    for (const [id, entry] of this.entries) {
      if (!incomingIds.has(id)) {
        this.rootGroup.remove(entry.tiltGroup);
        entry.ringLine.geometry.dispose();
        entry.ringMat.dispose();
        entry.planetMesh.geometry.dispose();
        entry.planetMat.dispose();
        entry.haloMesh.geometry.dispose();
        entry.haloMat.dispose();
        entry.planetGlowMat.dispose();
        entry.labelEl.remove();
        this.entries.delete(id);
      }
    }

    // Add or update active rings (starting outside the inner astrolabe radius)
    rings.forEach((meta, idx) => {
      const radius = 5.4 + idx * 1.65;
      const tiltX = (idx % 2 === 0 ? 1 : -1) * (0.16 + (idx % 4) * 0.11);
      const tiltZ = ((idx % 3) - 1) * 0.19;
      const existing = this.entries.get(meta.id);

      if (existing) {
        existing.meta = meta;
        existing.radius = radius;
        existing.tiltGroup.rotation.set(tiltX, 0, tiltZ);
        existing.ringLine.geometry.dispose();
        existing.ringLine.geometry = buildEllipseLine(radius, radius * 0.96, 160);
        existing.planetMat.color.set(meta.color);
        existing.ringMat.color.set(meta.color);
        existing.haloMat.color.set(meta.color);
        existing.planetGlowMat.color.set(meta.color);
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
        opacity: 0.36,
        depthWrite: false,
      });
      const ringLine = new THREE.LineLoop(ringGeo, ringMat);
      tiltGroup.add(ringLine);

      const planetGroup = new THREE.Group();
      const planetGeo = new THREE.SphereGeometry(0.32, 24, 24);
      const planetMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(meta.color) });
      const planetMesh = new THREE.Mesh(planetGeo, planetMat);
      planetMesh.userData.ringId = meta.id;
      planetGroup.add(planetMesh);

      const haloGeo = new THREE.RingGeometry(0.46, 0.56, 36);
      const haloMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(meta.color),
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      planetGroup.add(haloMesh);

      // Restrained additive halo — illuminates strongly ONLY when selected or hovered
      const planetGlowMat = new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: new THREE.Color(meta.color),
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const planetGlow = new THREE.Sprite(planetGlowMat);
      planetGlow.scale.set(2.0, 2.0, 1);
      planetGroup.add(planetGlow);

      tiltGroup.add(planetGroup);
      this.rootGroup.add(tiltGroup);

      // Build crisp un-scaled DOM pill button locked to 3D planet projection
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

      // Golden-angle starting phase guarantees 6-12 planets never pile up at top!
      const angle = idx * GOLDEN_ANGLE + 0.6;
      const speed = (idx % 2 === 0 ? 1 : -1) * Math.max(0.055, 0.14 - idx * 0.011);
      planetGroup.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius * 0.96);

      this.entries.set(meta.id, {
        meta,
        tiltGroup,
        ringLine,
        ringMat,
        planetGroup,
        planetMesh,
        planetMat,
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

    // Pull camera back gracefully as more rings are added so everything fits cleanly
    if (rings.length > 0 && !selectedId) {
      const targetDist = Math.min(36, Math.max(19, 15.5 + rings.length * 2.2));
      const curDist = this.camera.position.length();
      if (curDist < targetDist * 0.8) {
        const dir = this.camera.position.clone().normalize();
        this.camera.position.copy(dir.multiplyScalar(targetDist));
      }
    }
  }

  public zoomBy(delta: number): void {
    const dir = this.camera.position.clone().sub(this.controls.target);
    const nextLen = THREE.MathUtils.clamp(dir.length() + delta, this.controls.minDistance, this.controls.maxDistance);
    dir.setLength(nextLen);
    this.camera.position.copy(this.controls.target).add(dir);
  }

  public resetView(): void {
    const n = this.entries.size;
    const dist = Math.min(36, Math.max(19.5, 16.5 + n * 2.1));
    this.camera.position.set(0, dist * 0.34, dist * 0.94);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  private handleWheel(e: WheelEvent): void {
    if (!e.ctrlKey && !e.metaKey) return; // Let regular mouse wheel scroll the page!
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
    this.shellPointsMat.uniforms.uPixelRatio.value = dpr;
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
      this.shellPointsMat.uniforms.uTime.value = this.elapsed;
      this.deepStarsMat.uniforms.uTime.value = this.elapsed;

      // Calm counter-rotating astrolabe precession
      this.innerShellGroup.rotation.y += dt * 0.055;
      this.innerShellGroup.rotation.x = Math.sin(this.elapsed * 0.12) * 0.06;
      this.outerBandGroup.rotation.y -= dt * 0.028;
      this.outerBandGroup.rotation.z = Math.cos(this.elapsed * 0.09) * 0.04;

      const pulse = 1 + Math.sin(this.elapsed * 1.25) * 0.035;
      this.coreSphere.scale.setScalar(pulse);
      if (this.placeholderRing.visible) {
        this.placeholderRing.rotation.y += dt * 0.08;
      }
    }

    this.controls.autoRotate = !this.reducedMotion && !this.selectedId && !this.hoveredId;
    this.controls.update();

    // Update orbital positions, visual emphasis, and 3D->2D label positions
    const projected: Array<{ entry: RingEntry; x: number; y: number; depth: number; visible: boolean }> = [];

    for (const entry of this.entries.values()) {
      const isSelected = entry.meta.id === this.selectedId;
      const isHovered = entry.meta.id === this.hoveredId;
      const moveFactor = this.reducedMotion ? 0 : isSelected || isHovered ? 0.15 : 1;

      entry.angle += entry.speed * dt * moveFactor;
      entry.planetGroup.position.set(
        Math.cos(entry.angle) * entry.radius,
        0,
        Math.sin(entry.angle) * entry.radius * 0.96
      );
      entry.haloMesh.quaternion.copy(this.camera.quaternion);
      const scaleTarget = isSelected ? 1.42 : isHovered ? 1.24 : 1.0;
      entry.planetMesh.scale.lerp(this.worldVec.set(scaleTarget, scaleTarget, scaleTarget), Math.min(1, dt * 8));
      entry.haloMesh.scale.lerp(this.worldVec.set(scaleTarget * 1.12, scaleTarget * 1.12, 1), Math.min(1, dt * 8));

      const ringOpacityTarget = isSelected ? 0.88 : isHovered ? 0.68 : this.selectedId ? 0.14 : 0.36;
      entry.ringMat.opacity += (ringOpacityTarget - entry.ringMat.opacity) * Math.min(1, dt * 7);
      entry.haloMat.opacity = isSelected ? 0.78 : isHovered ? 0.56 : 0.24;
      entry.planetGlowMat.opacity = isSelected ? 0.72 : isHovered ? 0.48 : 0.16;
      entry.planetGlow.scale.setScalar(isSelected ? 3.2 : isHovered ? 2.5 : 1.8);

      entry.planetMesh.getWorldPosition(this.worldVec);
      this.projVec.copy(this.worldVec).project(this.camera);
      const sx = (this.projVec.x * 0.5 + 0.5) * this.width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * this.height;
      const visible = this.initialized && this.projVec.z >= -1 && this.projVec.z <= 1;
      projected.push({ entry, x: sx, y: sy, depth: this.projVec.z, visible });
    }

    // Light vertical anti-overlap pass so projected pill labels never pile up on top of each other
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
      ly = Math.max(36, Math.min(this.height - 62, ly));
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
      el.style.opacity = this.selectedId && !isSelected && !isHovered ? '0.45' : '1';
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
      entry.ringLine.geometry.dispose();
      entry.ringMat.dispose();
      entry.planetMesh.geometry.dispose();
      entry.planetMat.dispose();
      entry.haloMesh.geometry.dispose();
      entry.haloMat.dispose();
      entry.planetGlowMat.dispose();
      entry.labelEl.remove();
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
