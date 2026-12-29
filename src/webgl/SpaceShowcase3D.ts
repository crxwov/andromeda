import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { getHudConfig, subscribeHudConfig } from './hudStore';
import { resolveThemePalette, type HudThemePalette, type StudioHudConfig } from './types';

export type SpaceShowcaseMode = 'solo' | 'duo' | 'care';

export interface SpaceSoloNode {
  id: string;
  title: string;
  kind?: string;
  tone?: string;
  dateLabel?: string;
  story?: string;
}

export interface SpaceShowcaseOptions {
  mode: SpaceShowcaseMode;
  soloNodes?: SpaceSoloNode[];
  selectedSoloNodeId?: string | null;
  myLabel?: string;
  partnerLabel?: string;
  sharedLabel?: string;
  sharedCount?: number;
  bridgesCount?: number;
  casesCount?: number;
  careAccessOpen?: boolean;
  careDisclosureLevel?: 0 | 1 | 2 | 3 | 4;
  duoLinked?: boolean;
  paused?: boolean;
}

export interface SpaceShowcaseCallbacks {
  onSelectSoloNode?: (id: string) => void;
  onHoverSoloNode?: (node: SpaceSoloNode | null) => void;
  onSelectZone?: (zone: 'me' | 'shared' | 'partner') => void;
}

// ============================================================================
// Inline GLSL Shaders (Linear HDR + UnrealBloomPass + ACESFilmic)
// ============================================================================

const PARTICLE_VERTEX_SHADER = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute float aType;
attribute float aAlpha;
attribute float aColorMix;
attribute float aPulse;
attribute float aIndex;

uniform float uTime;
uniform float uPixelRatio;
uniform float uFocalDist;
uniform float uAperture;
uniform float uNodeSize;
uniform float uPulseWave;
uniform float uHoveredIdx;
uniform float uSelectedIdx;

varying float vAlpha;
varying float vBlur;
varying float vType;
varying float vColorMix;
varying float vFogDepth;
varying float vPulse;
varying float vHover;

void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  float dist = max(0.35, -mvPosition.z);
  vFogDepth = dist;

  float coc = clamp(abs(dist - uFocalDist) * uAperture, 0.0, 2.0);
  vBlur = coc;

  float isHov = 1.0 - step(0.5, abs(aIndex - uHoveredIdx));
  float isSel = 1.0 - step(0.5, abs(aIndex - uSelectedIdx));
  float hi = max(isHov, isSel * 0.9);
  vHover = hi;

  float twinkle = 0.78 + 0.22 * sin(uTime * (1.35 + mod(aPhase, 2.4)) + aPhase * 6.28318);
  float wave = exp(-pow(((position.y + 5.2) / 11.2 - uPulseWave) * 6.5, 2.0)) * step(2.5, aType) * step(aType, 3.5);

  float baseScale = aSize * uNodeSize * (1.0 + aPulse * 1.45 + wave * 0.45 + hi * 1.25);
  float dofPad = 1.0 + coc * 0.45;
  float sizePx = baseScale * (310.0 / dist) * uPixelRatio * dofPad;
  gl_PointSize = clamp(sizePx, 0.8, 110.0);

  vAlpha = aAlpha * twinkle * (1.0 + aPulse * 1.4 + wave * 0.85 + hi * 1.8);
  vType = aType;
  vColorMix = aColorMix;
  vPulse = aPulse;

  gl_Position = projectionMatrix * mvPosition;
}
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColorCore;
uniform vec3 uColorPrimary;
uniform vec3 uColorSecondary;
uniform vec3 uColorAccent;
uniform vec3 uColorFrost;
uniform float uFogDensity;
uniform float uGlow;

varying float vAlpha;
varying float vBlur;
varying float vType;
varying float vColorMix;
varying float vFogDepth;
varying float vPulse;
varying float vHover;

void main() {
  if (vAlpha <= 0.004) discard;

  vec2 uv = gl_PointCoord - vec2(0.5);
  float r = length(uv) * 2.0;
  if (r > 1.0) discard;

  float blurMix = clamp(vBlur * 0.5, 0.0, 1.0);
  float coreExp = mix(18.0, 6.0, blurMix);
  float haloExp = mix(5.5, 2.6, blurMix);

  float core = exp(-r * r * coreExp);
  float halo = exp(-r * r * haloExp) * (0.17 + 0.07 * (1.0 - blurMix));
  float edgeFade = smoothstep(1.0, 0.2, r);
  float shape = (core + halo) * edgeFade;

  // Type 5: 4-point diffraction star glint (far-field stars, bridge pulses, story nodes)
  if (vType > 4.5) {
    float spikeX = exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 4.8);
    float spikeY = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 4.8);
    shape += (spikeX + spikeY) * 0.85 * edgeFade;
  }

  vec3 baseCol = mix(uColorSecondary, uColorPrimary, clamp(vColorMix, 0.0, 1.0));
  if (vType > 2.5 && vType < 3.5) {
    baseCol = mix(uColorPrimary, uColorCore, 0.72 + core * 0.28);
  } else if (vType > 3.5 && vType < 4.5) {
    baseCol = mix(uColorFrost, uColorAccent, clamp(vColorMix * 0.65, 0.0, 1.0));
  } else if (vType > 4.5) {
    baseCol = mix(uColorAccent, uColorCore, 0.78 + core * 0.22);
  }

  float hdrGain = 0.5;
  if (vType > 2.5 && vType < 3.5) hdrGain = 1.02;
  else if (vType > 3.5 && vType < 4.5) hdrGain = 0.76;
  else if (vType > 4.5) hdrGain = 1.32;
  hdrGain += vHover * 1.45 + vPulse * 1.15;

  float bloomFactor = mix(0.45, 1.12, clamp(uGlow / 1.2, 0.0, 1.6));
  vec3 col = baseCol * (core * 1.3 + halo * 0.28) * hdrGain * bloomFactor;
  col = mix(col, uColorCore * (1.75 + vHover * 0.85), clamp(vHover * core + vPulse * 0.35, 0.0, 1.0));

  float fogFactor = 1.0 - exp(-pow(uFogDensity * vFogDepth, 2.0));
  col = mix(col, vec3(0.0), clamp(fogFactor * 0.92, 0.0, 1.0));

  float alpha = shape * vAlpha * mix(1.0, 0.48, blurMix) * (1.0 - fogFactor * 0.82);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;

const LINE_VERTEX_SHADER = /* glsl */ `
attribute float aAlpha;
attribute float aProgress;
attribute float aColorMix;

uniform float uPulseWave;
uniform float uBidirectional;

varying float vAlpha;
varying float vFogDepth;
varying float vColorMix;
varying float vPulse;

void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vFogDepth = max(0.2, -mvPosition.z);

  float waveA = exp(-pow((aProgress - uPulseWave) * 8.5, 2.0));
  float waveB = exp(-pow(((1.0 - aProgress) - uPulseWave) * 8.5, 2.0)) * uBidirectional;
  vPulse = max(waveA, waveB);
  vAlpha = aAlpha;
  vColorMix = aColorMix;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const LINE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColorPrimary;
uniform vec3 uColorSecondary;
uniform vec3 uColorCore;
uniform float uFogDensity;
uniform float uOpacity;

varying float vAlpha;
varying float vFogDepth;
varying float vColorMix;
varying float vPulse;

void main() {
  float a = vAlpha * uOpacity;
  if (a <= 0.003) discard;
  vec3 col = mix(uColorSecondary, uColorPrimary, clamp(vColorMix, 0.0, 1.0));
  col = mix(col, uColorCore, clamp(vPulse * 0.85, 0.0, 1.0));
  float hdr = 0.78 + vPulse * 1.45;
  float fog = 1.0 - exp(-pow(uFogDensity * vFogDepth, 2.0));
  col *= hdr * (1.0 - fog * 0.82);
  gl_FragColor = vec4(col, clamp(a * (1.0 + vPulse * 0.85) * (1.0 - fog * 0.75), 0.0, 1.0));
}
`;

const RIPPLE_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const RIPPLE_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform vec3 uColorPrimary;
uniform vec3 uColorAccent;

varying vec2 vUv;

void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  float fade = smoothstep(1.0, 0.14, r) * smoothstep(0.03, 0.18, r);
  float rings = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float t = fract(uTime * 0.11 + fi * 0.25);
    float ringPos = 0.08 + t * 0.88;
    float w = exp(-pow((r - ringPos) * 40.0, 2.0)) * (1.0 - t);
    rings += w;
  }
  float grid = smoothstep(0.96, 1.0, abs(sin(r * 24.0))) * 0.16;
  vec3 col = mix(uColorPrimary, uColorAccent, 0.4) * (rings * 0.65 + grid);
  float alpha = (rings * 0.4 + grid * 0.35) * fade * uOpacity;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.75));
}
`;

const SHIELD_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SHIELD_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uOpenAmount;
uniform float uImpactPulse;
uniform vec3 uColorCore;
uniform vec3 uColorPrimary;
uniform vec3 uColorSecondary;

varying vec2 vUv;

void main() {
  float r = length(vUv);
  if (r > 1.0) discard;

  float angle = atan(vUv.y, vUv.x);
  // Radial portal opening when consent gate unlocks
  float portalRadius = mix(0.0, 0.72, uOpenAmount);
  float mask = smoothstep(portalRadius - 0.06, portalRadius + 0.08, r);
  float rim = exp(-pow((r - max(0.08, portalRadius)) * 18.0, 2.0));
  float outerRim = exp(-pow((r - 0.96) * 26.0, 2.0));

  float hexWave = 0.5 + 0.5 * sin(r * 28.0 - uTime * 2.4 + cos(angle * 6.0) * 1.4);
  float radialTicks = smoothstep(0.92, 1.0, abs(cos(angle * 12.0 + uTime * 0.35)));
  float scan = exp(-pow((r - fract(uTime * 0.38)) * 14.0, 2.0)) * (1.0 - uOpenAmount * 0.75);

  float lockedIntensity = mix(1.0, 0.32, uOpenAmount);
  vec3 col = mix(uColorSecondary, uColorPrimary, hexWave * 0.6 + rim * 0.4);
  col = mix(col, uColorCore, clamp(rim * 0.75 + outerRim * 0.5 + uImpactPulse * 0.65, 0.0, 1.0));

  float alpha = (
    (hexWave * 0.14 + scan * 0.22 + radialTicks * 0.12) * mask * lockedIntensity +
    rim * (0.35 + uOpenAmount * 0.45 + uImpactPulse * 0.45) +
    outerRim * 0.32
  ) * smoothstep(1.0, 0.88, r);

  gl_FragColor = vec4(col * (1.05 + rim * 0.65 + uImpactPulse * 0.8), clamp(alpha, 0.0, 0.88));
}
`;

// ============================================================================
// Helpers & Deterministic PRNG
// ============================================================================

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cubicEase(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

interface CameraPreset {
  pos: [number, number, number];
  target: [number, number, number];
  autoRotateSpeed: number;
  minDist: number;
  maxDist: number;
}

const MODE_PRESETS: Record<SpaceShowcaseMode, CameraPreset> = {
  solo: {
    pos: [0, 2.0, 24.8],
    target: [0, 0.4, 0],
    autoRotateSpeed: 0.34,
    minDist: 10,
    maxDist: 38,
  },
  duo: {
    pos: [0, 4.2, 16.5],
    target: [0, -0.1, 0],
    autoRotateSpeed: 0.42,
    minDist: 9,
    maxDist: 38,
  },
  care: {
    pos: [0, 2.5, 17.2],
    target: [0, -0.15, 0],
    autoRotateSpeed: 0.12,
    minDist: 10,
    maxDist: 36,
  },
};

// ============================================================================
// Internal Scene Data Types
// ============================================================================

interface SoloNodeAnchor {
  meta: SpaceSoloNode;
  basePos: THREE.Vector3;
  livePos: THREE.Vector3;
  swayWeight: number;
  phase: number;
  particleIndex: number;
  haloIndex: number;
}

interface SoloTreeData {
  count: number;
  basePos: Float32Array;
  swayWeight: Float32Array;
  phases: Float32Array;
  kinds: Uint8Array; // 0 = canopy, 1 = sap, 2 = root sparkle, 3 = pollen, 4 = story node, 5 = story halo
  sapSplineIdx: Uint8Array;
  sapOffset: Float32Array;
  sapSpeed: Float32Array;
  sapSplines: THREE.Vector3[][];
  tipAnchors: Array<{ pos: THREE.Vector3; swayWeight: number; phase: number }>;
  branchBasePos: Float32Array;
  branchSwayWeight: Float32Array;
  branchPhase: Float32Array;
  branchGeo: THREE.BufferGeometry;
  branchMat: THREE.ShaderMaterial;
  branchLines: THREE.LineSegments;
  rippleGeo: THREE.PlaneGeometry;
  rippleMat: THREE.ShaderMaterial;
  rippleMesh: THREE.Mesh;
  laserGeo: THREE.BufferGeometry;
  laserMat: THREE.ShaderMaterial;
  laserLine: THREE.Line;
  nodeAnchors: SoloNodeAnchor[];
}

interface DuoPulseMeta {
  particleIndex: number;
  filamentIndex: number;
  side: 0 | 1; // 0 = left -> center, 1 = right -> center
  phase: number;
  speed: number;
}

interface DuoGalaxyData {
  count: number;
  localPos: Float32Array;
  galaxyTag: Int8Array; // -1 = left, +1 = right, 0 = far-field / bridge
  leftCenter: THREE.Vector3;
  rightCenter: THREE.Vector3;
  leftQuat: THREE.Quaternion;
  rightQuat: THREE.Quaternion;
  filaments: THREE.Vector3[][];
  pulses: DuoPulseMeta[];
  bridgeGeo: THREE.BufferGeometry;
  bridgeMat: THREE.ShaderMaterial;
  bridgeLines: THREE.LineSegments;
  leftGuideLines: THREE.LineSegments;
  rightGuideLines: THREE.LineSegments;
  guideMat: THREE.ShaderMaterial;
  hitGroup: THREE.Group;
  hitSpheres: Array<{ zone: 'me' | 'shared' | 'partner'; mesh: THREE.Mesh }>;
}

interface CarePacketMeta {
  particleIndex: number;
  progress: number;
  speed: number;
  laneAngle: number;
  laneRadius: number;
  permitted: boolean;
  bouncing: boolean;
  bounceT: number;
  orbitAngle: number;
}

interface CareVaultData {
  count: number;
  soloCoreLocal: Float32Array;
  soloCoreIndices: number[];
  careCoreLocal: Float32Array;
  careCoreIndices: number[];
  packets: CarePacketMeta[];
  gateOpenMix: number;
  impactPulse: number;
  soloGroup: THREE.Group;
  soloOuterCage: THREE.LineSegments;
  soloInnerCage: THREE.LineSegments;
  soloOrbitRings: THREE.Line[];
  gateGroup: THREE.Group;
  gateOuterRing: THREE.LineSegments;
  gateMidRing: THREE.LineSegments;
  gateInnerRing: THREE.Line;
  irisBlades: THREE.LineLoop[];
  shieldMesh: THREE.Mesh;
  shieldMat: THREE.ShaderMaterial;
  careGroup: THREE.Group;
  careOuterPrism: THREE.LineSegments;
  careInnerPrism: THREE.LineSegments;
  tunnelLines: THREE.LineSegments;
  tunnelMat: THREE.ShaderMaterial;
  floorGrid: THREE.LineSegments;
  floorMat: THREE.ShaderMaterial;
}

// ============================================================================
// SpaceShowcase3D Engine
// ============================================================================

export class SpaceShowcase3D {
  private readonly container: HTMLElement;
  private readonly labelLayer: HTMLElement | null;
  private readonly callbacks: SpaceShowcaseCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly renderTarget: THREE.WebGLRenderTarget;
  private readonly fog: THREE.FogExp2;

  private config: StudioHudConfig;
  private theme: HudThemePalette;
  private mode: SpaceShowcaseMode;
  private paused: boolean;
  private readonly reducedMotion: boolean;

  private soloNodes: SpaceSoloNode[];
  private selectedSoloNodeId: string | null;
  private hoveredSoloNodeId: string | null = null;

  private myLabel: string;
  private partnerLabel: string;
  private sharedLabel: string;
  private sharedCount?: number;
  private bridgesCount?: number;
  private casesCount?: number;
  private careAccessOpen: boolean;
  private careDisclosureLevel: 0 | 1 | 2 | 3 | 4;
  private duoLinked = true;
  private duoLinkMix = 1.0;

  // Shared Particle Cloud
  private particleGeo: THREE.BufferGeometry | null = null;
  private particleMat: THREE.ShaderMaterial | null = null;
  private particlePoints: THREE.Points | null = null;
  private posAttr: THREE.BufferAttribute | null = null;
  private pulseAttr: THREE.BufferAttribute | null = null;
  private sizeAttr: THREE.BufferAttribute | null = null;
  private alphaAttr: THREE.BufferAttribute | null = null;

  // Mode Sub-Scenes
  private activeGroup: THREE.Group;
  private soloData: SoloTreeData | null = null;
  private duoData: DuoGalaxyData | null = null;
  private careData: CareVaultData | null = null;

  // Interaction & Camera Fly-To
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(-99, -99);
  private pointerDownPos = { x: 0, y: 0 };
  private userDragging = false;

  private flyActive = false;
  private flyT = 0;
  private flyDuration = 0.9;
  private readonly flyFromPos = new THREE.Vector3();
  private readonly flyToPos = new THREE.Vector3();
  private readonly flyFromTarget = new THREE.Vector3();
  private readonly flyToTarget = new THREE.Vector3();

  // DOM Label Pool
  private labelElements: HTMLElement[] = [];

  // Lifecycle
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private viewportW = 1;
  private viewportH = 1;
  private disposed = false;
  private contextLost = false;
  private resizeObserver: ResizeObserver | null = null;
  private unsubHud: (() => void) | null = null;

  // Reusable scratch vectors
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpQuatA = new THREE.Quaternion();
  private readonly tmpQuatB = new THREE.Quaternion();

  // Bound listeners
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerLeaveBound: () => void;
  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onContextLostBound: (e: Event) => void;
  private readonly onContextRestoredBound: () => void;
  private readonly onControlStartBound: () => void;
  private readonly onControlEndBound: () => void;

  constructor(
    container: HTMLElement,
    labelLayer: HTMLElement | null,
    options: SpaceShowcaseOptions,
    callbacks: SpaceShowcaseCallbacks = {}
  ) {
    this.container = container;
    this.labelLayer = labelLayer;
    this.callbacks = callbacks;

    this.config = { ...getHudConfig() };
    this.theme = resolveThemePalette(this.config);
    this.mode = options.mode;
    this.paused = options.paused ?? false;
    this.duoLinked = options.duoLinked ?? true;
    this.duoLinkMix = this.duoLinked ? 1.0 : 0.0;
    this.soloNodes = options.soloNodes ?? [];
    this.selectedSoloNodeId = options.selectedSoloNodeId ?? null;
    this.myLabel = options.myLabel ?? 'Ты';
    this.partnerLabel = options.partnerLabel ?? 'Близкий человек';
    this.sharedLabel = options.sharedLabel ?? 'Общие моменты';
    this.sharedCount = options.sharedCount;
    this.bridgesCount = options.bridgesCount;
    this.casesCount = options.casesCount;
    this.careAccessOpen = options.careAccessOpen ?? false;
    this.careDisclosureLevel =
      options.careDisclosureLevel ?? (this.careAccessOpen ? 3 : 0);

    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const rect = container.getBoundingClientRect();
    this.viewportW = Math.max(1, Math.round(rect.width || 800));
    this.viewportH = Math.max(1, Math.round(rect.height || 440));
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(this.viewportW, this.viewportH);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'pan-y';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.theme.background);
    this.fog = new THREE.FogExp2(this.theme.fog, 0.011);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(45, this.viewportW / this.viewportH, 0.1, 240);
    const preset = MODE_PRESETS[this.mode];
    const initAspect = this.viewportW / Math.max(1, this.viewportH);
    const initScale = initAspect < 1.25 ? Math.min(2.15, 1.38 / Math.max(0.55, initAspect)) : 1.0;
    this.camera.position.set(preset.pos[0], preset.pos[1] * (initScale > 1 ? 1.15 : 1), preset.pos[2] * initScale);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.enableRotate = true;
    this.controls.enableZoom = false; // Keep page scrolling silky smooth
    this.controls.rotateSpeed = 0.65;
    this.controls.minDistance = preset.minDist;
    this.controls.maxDistance = preset.maxDist;
    this.controls.target.set(...preset.target);
    this.controls.autoRotate = !this.paused && !this.reducedMotion;
    this.controls.autoRotateSpeed = preset.autoRotateSpeed;
    this.controls.update();

    this.renderTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.round(this.viewportW * pixelRatio)),
      Math.max(1, Math.round(this.viewportH * pixelRatio)),
      { type: THREE.HalfFloatType }
    );
    this.composer = new EffectComposer(this.renderer, this.renderTarget);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(this.viewportW, this.viewportH);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.viewportW, this.viewportH),
      0.55 * (this.config.glow / 1.2) * this.theme.bloomBias,
      0.42,
      0.85
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.activeGroup = new THREE.Group();
    this.scene.add(this.activeGroup);

    // Event bindings
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerLeaveBound = this.handlePointerLeave.bind(this);
    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerUpBound = this.handlePointerUp.bind(this);
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
    };
    this.onControlStartBound = () => {
      this.userDragging = true;
      this.flyActive = false;
    };
    this.onControlEndBound = () => {
      this.userDragging = false;
    };

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMoveBound);
    dom.addEventListener('pointerleave', this.onPointerLeaveBound);
    dom.addEventListener('pointerdown', this.onPointerDownBound);
    dom.addEventListener('pointerup', this.onPointerUpBound);
    dom.addEventListener('webglcontextlost', this.onContextLostBound);
    dom.addEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.controls.addEventListener('start', this.onControlStartBound);
    this.controls.addEventListener('end', this.onControlEndBound);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }

    this.unsubHud = subscribeHudConfig((cfg) => this.applyConfig(cfg));

    this.buildActiveModeScene();
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  // ==========================================================================
  // Public Control API
  // ==========================================================================

  public setMode(nextMode: SpaceShowcaseMode): void {
    if (nextMode === this.mode || this.disposed) return;
    this.mode = nextMode;
    this.hoveredSoloNodeId = null;
    this.buildActiveModeScene();

    const preset = MODE_PRESETS[nextMode];
    this.controls.minDistance = preset.minDist;
    this.controls.maxDistance = preset.maxDist;
    this.controls.autoRotateSpeed = preset.autoRotateSpeed;
    this.camera.position.set(...preset.pos);
    this.controls.target.set(...preset.target);
    this.controls.update();
    this.flyActive = false;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setSoloNodes(nodes: SpaceSoloNode[], selectedId?: string | null): void {
    this.soloNodes = nodes;
    if (selectedId !== undefined) {
      this.selectedSoloNodeId = selectedId;
    }
    if (this.mode === 'solo' && this.soloData) {
      this.assignSoloNodesToTree();
      this.syncSoloSelectionUniforms();
    }
  }

  public setSelectedSoloNodeId(id: string | null): void {
    this.selectedSoloNodeId = id;
    if (this.mode === 'solo') {
      this.syncSoloSelectionUniforms();
    }
  }

  public setDuoMeta(meta: {
    myLabel?: string;
    partnerLabel?: string;
    sharedLabel?: string;
    sharedCount?: number;
    bridgesCount?: number;
    casesCount?: number;
  }): void {
    if (meta.myLabel !== undefined) this.myLabel = meta.myLabel;
    if (meta.partnerLabel !== undefined) this.partnerLabel = meta.partnerLabel;
    if (meta.sharedLabel !== undefined) this.sharedLabel = meta.sharedLabel;
    if (meta.sharedCount !== undefined) this.sharedCount = meta.sharedCount;
    if (meta.bridgesCount !== undefined) this.bridgesCount = meta.bridgesCount;
    if (meta.casesCount !== undefined) this.casesCount = meta.casesCount;
    if (this.mode === 'duo') {
      this.rebuildDomLabels();
    }
  }

  public setDuoLinked(linked: boolean): void {
    this.duoLinked = linked;
  }

  public setCareAccessOpen(open: boolean): void {
    this.careAccessOpen = open;
    this.careDisclosureLevel = open ? Math.max(2, this.careDisclosureLevel) as 2 | 3 | 4 : 0;
    if (this.mode === 'care') {
      this.rebuildDomLabels();
    }
  }

  public setCareDisclosureLevel(level: 0 | 1 | 2 | 3 | 4): void {
    this.careDisclosureLevel = level;
    this.careAccessOpen = level > 0;
    if (this.mode === 'care') {
      this.rebuildDomLabels();
    }
  }

  public focusZone(zone: 'me' | 'shared' | 'partner'): void {
    if (this.mode !== 'duo') return;
    if (zone === 'me') {
      this.startFlyTo(new THREE.Vector3(-4.2, 5.2, 18.6), new THREE.Vector3(-5.6, 0.1, 0), 0.9);
    } else if (zone === 'partner') {
      this.startFlyTo(new THREE.Vector3(4.2, 5.2, 18.6), new THREE.Vector3(5.6, -0.1, 0), 0.9);
    } else {
      this.startFlyTo(new THREE.Vector3(0, 5.0, 17.8), new THREE.Vector3(0, 0, 0), 0.9);
    }
  }

  public resetView(): void {
    const preset = MODE_PRESETS[this.mode];
    this.startFlyTo(
      new THREE.Vector3(...preset.pos),
      new THREE.Vector3(...preset.target),
      0.85
    );
  }

  public applyConfig(cfg: StudioHudConfig): void {
    this.config = { ...cfg };
    this.theme = resolveThemePalette(cfg);
    const densityNorm = THREE.MathUtils.clamp((cfg.density - 0.4) / 1.1, 0, 1);

    (this.scene.background as THREE.Color).setHex(this.theme.background);
    this.fog.color.setHex(this.theme.fog);

    if (this.particleGeo) {
      const total = (this.particleGeo.attributes.position as THREE.BufferAttribute | undefined)?.count ?? 0;
      if (total > 0) {
        this.particleGeo.setDrawRange(0, Math.round(total * (0.3 + densityNorm * 0.7)));
      }
    }

    if (this.particleMat) {
      this.particleMat.uniforms.uColorCore.value.set(...this.theme.core);
      this.particleMat.uniforms.uColorPrimary.value.set(...this.theme.primary);
      this.particleMat.uniforms.uColorSecondary.value.set(...this.theme.secondary);
      this.particleMat.uniforms.uColorAccent.value.set(...this.theme.accent);
      this.particleMat.uniforms.uColorFrost.value.set(...this.theme.frost);
      this.particleMat.uniforms.uGlow.value = cfg.glow;
      this.particleMat.uniforms.uNodeSize.value = cfg.nodeSize * (0.85 + densityNorm * 0.35);
    }

    const lineMats: THREE.ShaderMaterial[] = [];
    if (this.soloData) {
      lineMats.push(this.soloData.branchMat, this.soloData.laserMat);
      this.soloData.rippleMat.uniforms.uColorPrimary.value.set(...this.theme.primary);
      this.soloData.rippleMat.uniforms.uColorAccent.value.set(...this.theme.accent);
    }
    if (this.duoData) {
      lineMats.push(this.duoData.bridgeMat, this.duoData.guideMat);
    }
    if (this.careData) {
      lineMats.push(this.careData.tunnelMat, this.careData.floorMat);
      this.careData.shieldMat.uniforms.uColorCore.value.set(...this.theme.core);
      this.careData.shieldMat.uniforms.uColorPrimary.value.set(...this.theme.primary);
      this.careData.shieldMat.uniforms.uColorSecondary.value.set(...this.theme.secondary);
    }
    for (const mat of lineMats) {
      mat.uniforms.uColorPrimary.value.set(...this.theme.primary);
      mat.uniforms.uColorSecondary.value.set(...this.theme.secondary);
      mat.uniforms.uColorCore.value.set(...this.theme.core);
    }

    this.bloomPass.strength = 0.62 * (cfg.glow / 1.2) * this.theme.bloomBias;
    this.bloomPass.radius = 0.44;
    this.bloomPass.threshold = 0.84;
  }

  // ==========================================================================
  // Mode Scene Disposal & Construction
  // ==========================================================================

  private clearActiveScene(): void {
    this.clearDomLabels();

    if (this.particlePoints) {
      this.activeGroup.remove(this.particlePoints);
      this.particlePoints = null;
    }
    this.particleGeo?.dispose();
    this.particleMat?.dispose();
    this.particleGeo = null;
    this.particleMat = null;
    this.posAttr = null;
    this.pulseAttr = null;
    this.sizeAttr = null;
    this.alphaAttr = null;

    if (this.soloData) {
      this.soloData.branchGeo.dispose();
      this.soloData.branchMat.dispose();
      this.soloData.rippleGeo.dispose();
      this.soloData.rippleMat.dispose();
      this.soloData.laserGeo.dispose();
      this.soloData.laserMat.dispose();
      this.soloData = null;
    }

    if (this.duoData) {
      this.duoData.bridgeGeo.dispose();
      this.duoData.bridgeMat.dispose();
      this.duoData.leftGuideLines.geometry.dispose();
      this.duoData.rightGuideLines.geometry.dispose();
      this.duoData.guideMat.dispose();
      for (const h of this.duoData.hitSpheres) {
        h.mesh.geometry.dispose();
        (h.mesh.material as THREE.Material).dispose();
      }
      this.duoData = null;
    }

    if (this.careData) {
      this.careData.soloOuterCage.geometry.dispose();
      (this.careData.soloOuterCage.material as THREE.Material).dispose();
      this.careData.soloInnerCage.geometry.dispose();
      (this.careData.soloInnerCage.material as THREE.Material).dispose();
      for (const r of this.careData.soloOrbitRings) {
        r.geometry.dispose();
        (r.material as THREE.Material).dispose();
      }
      this.careData.gateOuterRing.geometry.dispose();
      (this.careData.gateOuterRing.material as THREE.Material).dispose();
      this.careData.gateMidRing.geometry.dispose();
      (this.careData.gateMidRing.material as THREE.Material).dispose();
      this.careData.gateInnerRing.geometry.dispose();
      (this.careData.gateInnerRing.material as THREE.Material).dispose();
      for (const b of this.careData.irisBlades) {
        b.geometry.dispose();
        (b.material as THREE.Material).dispose();
      }
      this.careData.shieldMesh.geometry.dispose();
      this.careData.shieldMat.dispose();
      this.careData.careOuterPrism.geometry.dispose();
      (this.careData.careOuterPrism.material as THREE.Material).dispose();
      this.careData.careInnerPrism.geometry.dispose();
      (this.careData.careInnerPrism.material as THREE.Material).dispose();
      this.careData.tunnelLines.geometry.dispose();
      this.careData.tunnelMat.dispose();
      this.careData.floorGrid.geometry.dispose();
      this.careData.floorMat.dispose();
      this.careData = null;
    }

    while (this.activeGroup.children.length > 0) {
      this.activeGroup.remove(this.activeGroup.children[0]);
    }
  }

  private buildActiveModeScene(): void {
    this.clearActiveScene();
    if (this.mode === 'solo') {
      this.buildSoloScene();
    } else if (this.mode === 'duo') {
      this.buildDuoScene();
    } else {
      this.buildCareScene();
    }
    this.applyConfig(this.config);
    this.rebuildDomLabels();
  }

  private createParticleCloud(
    count: number,
    positions: Float32Array,
    sizes: Float32Array,
    phases: Float32Array,
    types: Float32Array,
    alphas: Float32Array,
    colorMixes: Float32Array,
    pulses: Float32Array
  ): void {
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const pulseAttr = new THREE.BufferAttribute(pulses, 1);
    pulseAttr.setUsage(THREE.DynamicDrawUsage);
    const sizeAttr = new THREE.BufferAttribute(sizes, 1);
    sizeAttr.setUsage(THREE.DynamicDrawUsage);
    const alphaAttr = new THREE.BufferAttribute(alphas, 1);
    alphaAttr.setUsage(THREE.DynamicDrawUsage);

    const indices = new Float32Array(count);
    for (let i = 0; i < count; i++) indices[i] = i;

    geo.setAttribute('position', posAttr);
    geo.setAttribute('aSize', sizeAttr);
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aType', new THREE.BufferAttribute(types, 1));
    geo.setAttribute('aAlpha', alphaAttr);
    geo.setAttribute('aColorMix', new THREE.BufferAttribute(colorMixes, 1));
    geo.setAttribute('aPulse', pulseAttr);
    geo.setAttribute('aIndex', new THREE.BufferAttribute(indices, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 50);

    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: this.elapsed },
        uPixelRatio: { value: pixelRatio },
        uFocalDist: { value: 21.0 },
        uAperture: { value: 0.028 },
        uNodeSize: { value: this.config.nodeSize },
        uPulseWave: { value: 0.0 },
        uHoveredIdx: { value: -1 },
        uSelectedIdx: { value: -1 },
        uColorCore: { value: new THREE.Vector3(...this.theme.core) },
        uColorPrimary: { value: new THREE.Vector3(...this.theme.primary) },
        uColorSecondary: { value: new THREE.Vector3(...this.theme.secondary) },
        uColorAccent: { value: new THREE.Vector3(...this.theme.accent) },
        uColorFrost: { value: new THREE.Vector3(...this.theme.frost) },
        uFogDensity: { value: 0.011 },
        uGlow: { value: this.config.glow },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;

    this.particleGeo = geo;
    this.particleMat = mat;
    this.particlePoints = points;
    this.posAttr = posAttr;
    this.pulseAttr = pulseAttr;
    this.sizeAttr = sizeAttr;
    this.alphaAttr = alphaAttr;

    this.activeGroup.add(points);
  }

  private createLineMaterial(bidirectional = 0): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: LINE_VERTEX_SHADER,
      fragmentShader: LINE_FRAGMENT_SHADER,
      uniforms: {
        uColorPrimary: { value: new THREE.Vector3(...this.theme.primary) },
        uColorSecondary: { value: new THREE.Vector3(...this.theme.secondary) },
        uColorCore: { value: new THREE.Vector3(...this.theme.core) },
        uFogDensity: { value: 0.011 },
        uOpacity: { value: 1.0 },
        uPulseWave: { value: 0.0 },
        uBidirectional: { value: bidirectional },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }

  // ==========================================================================
  // MODE 1: SOLO — Luminous 3D Fractal World Tree
  // ==========================================================================

  private buildSoloScene(): void {
    const rand = mulberry32(202607);
    const segStarts: THREE.Vector3[] = [];
    const segEnds: THREE.Vector3[] = [];
    const segProgress: Array<[number, number]> = [];
    const segAlpha: Array<[number, number]> = [];
    const segColorMix: Array<[number, number]> = [];
    const segSway: Array<[number, number]> = [];
    const segPhase: number[] = [];

    const sapSplines: THREE.Vector3[][] = [];
    const tipAnchors: Array<{ pos: THREE.Vector3; swayWeight: number; phase: number }> = [];

    const pushCurveSegments = (
      curve: THREE.CatmullRomCurve3,
      steps: number,
      p0: number,
      p1: number,
      a0: number,
      a1: number,
      c0: number,
      c1: number,
      sway0: number,
      sway1: number,
      phase: number
    ) => {
      const pts = curve.getPoints(steps);
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        segStarts.push(pts[i]);
        segEnds.push(pts[i + 1]);
        segProgress.push([p0 + (p1 - p0) * t0, p0 + (p1 - p0) * t1]);
        segAlpha.push([a0 + (a1 - a0) * t0, a0 + (a1 - a0) * t1]);
        segColorMix.push([c0 + (c1 - c0) * t0, c0 + (c1 - c0) * t1]);
        segSway.push([sway0 + (sway1 - sway0) * t0, sway0 + (sway1 - sway0) * t1]);
        segPhase.push(phase);
      }
      return pts;
    };

    // 1. Braided Trunk + Flared Root Tendrils
    const trunkStrands = 6;
    for (let s = 0; s < trunkStrands; s++) {
      const baseAngle = (s / trunkStrands) * Math.PI * 2;
      const ctrl: THREE.Vector3[] = [];
      const rootRadius = 1.9 + rand() * 1.1;
      ctrl.push(new THREE.Vector3(Math.cos(baseAngle) * rootRadius, -5.18, Math.sin(baseAngle) * rootRadius));
      ctrl.push(new THREE.Vector3(Math.cos(baseAngle + 0.18) * 0.95, -4.45, Math.sin(baseAngle + 0.18) * 0.95));
      ctrl.push(new THREE.Vector3(Math.cos(baseAngle + 0.55) * 0.36, -3.1, Math.sin(baseAngle + 0.55) * 0.36));
      ctrl.push(new THREE.Vector3(Math.cos(baseAngle + 1.05) * 0.24, -1.75, Math.sin(baseAngle + 1.05) * 0.24));
      ctrl.push(new THREE.Vector3(Math.cos(baseAngle + 1.45) * 0.32, -0.55, Math.sin(baseAngle + 1.45) * 0.32));

      const curve = new THREE.CatmullRomCurve3(ctrl);
      const pts = pushCurveSegments(curve, 14, 0.0, 0.36, 0.55, 0.85, 0.72, 0.95, 0.0, 0.08, baseAngle);
      sapSplines.push(pts);
    }

    // Extra sinuous root tendrils flaring outward across ground plane
    for (let r = 0; r < 10; r++) {
      const ang = (r / 10) * Math.PI * 2 + (rand() - 0.5) * 0.35;
      const len = 2.6 + rand() * 2.2;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ang) * 0.45, -4.85, Math.sin(ang) * 0.45),
        new THREE.Vector3(Math.cos(ang + 0.14) * len * 0.48, -5.1, Math.sin(ang + 0.14) * len * 0.48),
        new THREE.Vector3(Math.cos(ang - 0.12) * len * 0.82, -5.18, Math.sin(ang - 0.12) * len * 0.82),
        new THREE.Vector3(Math.cos(ang + 0.08) * len, -5.2, Math.sin(ang + 0.08) * len),
      ]);
      pushCurveSegments(curve, 8, 0.0, 0.16, 0.48, 0.08, 0.65, 0.25, 0.0, 0.0, ang);
    }

    // 2. Recursive 8-Level Organic Fractal Branching (levels 0..7)
    const maxLevel = 7;
    const growBranch = (
      origin: THREE.Vector3,
      dir: THREE.Vector3,
      length: number,
      level: number,
      phase: number,
      sapChain: THREE.Vector3[] | null
    ) => {
      const bend = new THREE.Vector3(
        (rand() - 0.5) * 0.34,
        0.16 + rand() * 0.16,
        (rand() - 0.5) * 0.34
      );
      const mid = origin
        .clone()
        .addScaledVector(dir, length * 0.52)
        .addScaledVector(bend, length * 0.24);
      const tip = origin
        .clone()
        .addScaledVector(dir, length)
        .addScaledVector(bend, length * 0.18);

      // Gentle upward canopy arch
      tip.y = Math.max(-2.2, tip.y);

      const curve = new THREE.CatmullRomCurve3([origin.clone(), mid, tip.clone()]);
      const segSteps = level < 3 ? 5 : 3;
      const p0 = 0.34 + (level / (maxLevel + 1)) * 0.62;
      const p1 = 0.34 + ((level + 1) / (maxLevel + 1)) * 0.62;
      const alpha = Math.max(0.18, 0.82 - level * 0.082);
      const colorMix = Math.max(0.32, 0.94 - level * 0.075);
      const sway0 = Math.max(0, (level - 0.5) / maxLevel) * 0.22;
      const sway1 = ((level + 1) / maxLevel) * 0.26;

      const pts = pushCurveSegments(
        curve,
        segSteps,
        p0,
        p1,
        alpha,
        alpha * 0.82,
        colorMix,
        colorMix * 0.92,
        sway0,
        sway1,
        phase
      );

      if (sapChain && level <= 3) {
        for (let i = 1; i < pts.length; i++) sapChain.push(pts[i]);
      }

      if (level >= 4) {
        tipAnchors.push({ pos: tip.clone(), swayWeight: sway1, phase });
      }

      if (level >= maxLevel) return;

      const children = level < 2 ? 3 : 2;
      // Rotate perpendicular basis around dir
      const upRef = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const tangent = new THREE.Vector3().crossVectors(dir, upRef).normalize();
      const bitangent = new THREE.Vector3().crossVectors(dir, tangent).normalize();
      const baseSpin = rand() * Math.PI * 2;

      for (let c = 0; c < children; c++) {
        const az = baseSpin + (c / children) * Math.PI * 2 + (rand() - 0.5) * 0.55;
        const spread = 0.36 + rand() * 0.28 + (level === 0 ? 0.14 : 0);
        const childDir = dir
          .clone()
          .addScaledVector(tangent, Math.cos(az) * spread)
          .addScaledVector(bitangent, Math.sin(az) * spread);
        childDir.y += 0.12 - level * 0.012;
        childDir.normalize();

        const nextLen = length * (0.71 + rand() * 0.11);
        const nextChain = level < 3 && c === 0 ? sapChain : null;
        growBranch(tip, childDir, nextLen, level + 1, phase + c * 1.13 + rand() * 0.5, nextChain);
      }
    };

    const primaryBoughs = 5;
    for (let b = 0; b < primaryBoughs; b++) {
      const az = (b / primaryBoughs) * Math.PI * 2 + 0.25;
      const start = new THREE.Vector3(Math.cos(az) * 0.24, -0.68, Math.sin(az) * 0.24);
      const dir = new THREE.Vector3(Math.cos(az) * 0.52, 0.84, Math.sin(az) * 0.52).normalize();
      const chain = sapSplines[b % sapSplines.length].slice();
      growBranch(start, dir, 2.25 + rand() * 0.35, 0, az, chain);
      sapSplines.push(chain);
    }

    // Build branch BufferGeometry
    const segCount = segStarts.length;
    const branchPos = new Float32Array(segCount * 6);
    const branchBasePos = new Float32Array(segCount * 6);
    const branchProg = new Float32Array(segCount * 2);
    const branchAlpha = new Float32Array(segCount * 2);
    const branchMix = new Float32Array(segCount * 2);
    const branchSway = new Float32Array(segCount * 2);
    const branchPhase = new Float32Array(segCount * 2);

    for (let i = 0; i < segCount; i++) {
      const s = segStarts[i];
      const e = segEnds[i];
      const p6 = i * 6;
      const p2 = i * 2;
      branchPos[p6] = branchBasePos[p6] = s.x;
      branchPos[p6 + 1] = branchBasePos[p6 + 1] = s.y;
      branchPos[p6 + 2] = branchBasePos[p6 + 2] = s.z;
      branchPos[p6 + 3] = branchBasePos[p6 + 3] = e.x;
      branchPos[p6 + 4] = branchBasePos[p6 + 4] = e.y;
      branchPos[p6 + 5] = branchBasePos[p6 + 5] = e.z;

      branchProg[p2] = segProgress[i][0];
      branchProg[p2 + 1] = segProgress[i][1];
      branchAlpha[p2] = segAlpha[i][0];
      branchAlpha[p2 + 1] = segAlpha[i][1];
      branchMix[p2] = segColorMix[i][0];
      branchMix[p2 + 1] = segColorMix[i][1];
      branchSway[p2] = segSway[i][0];
      branchSway[p2 + 1] = segSway[i][1];
      branchPhase[p2] = segPhase[i];
      branchPhase[p2 + 1] = segPhase[i];
    }

    const branchGeo = new THREE.BufferGeometry();
    const bPosAttr = new THREE.BufferAttribute(branchPos, 3);
    bPosAttr.setUsage(THREE.DynamicDrawUsage);
    branchGeo.setAttribute('position', bPosAttr);
    branchGeo.setAttribute('aProgress', new THREE.BufferAttribute(branchProg, 1));
    branchGeo.setAttribute('aAlpha', new THREE.BufferAttribute(branchAlpha, 1));
    branchGeo.setAttribute('aColorMix', new THREE.BufferAttribute(branchMix, 1));

    const branchMat = this.createLineMaterial(0);
    const branchLines = new THREE.LineSegments(branchGeo, branchMat);
    branchLines.frustumCulled = false;
    this.activeGroup.add(branchLines);

    // 3. Ground Ripple Disc
    const rippleGeo = new THREE.PlaneGeometry(14, 14, 1, 1);
    const rippleMat = new THREE.ShaderMaterial({
      vertexShader: RIPPLE_VERTEX_SHADER,
      fragmentShader: RIPPLE_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.78 },
        uColorPrimary: { value: new THREE.Vector3(...this.theme.primary) },
        uColorAccent: { value: new THREE.Vector3(...this.theme.accent) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const rippleMesh = new THREE.Mesh(rippleGeo, rippleMat);
    rippleMesh.rotation.x = -Math.PI / 2;
    rippleMesh.position.y = -5.22;
    this.activeGroup.add(rippleMesh);

    // 4. Laser Link Line from hovered/selected story star down to trunk heart
    const laserVerts = 24;
    const laserPos = new Float32Array(laserVerts * 3);
    const laserProg = new Float32Array(laserVerts);
    const laserAlpha = new Float32Array(laserVerts);
    const laserMix = new Float32Array(laserVerts);
    for (let i = 0; i < laserVerts; i++) {
      const t = i / (laserVerts - 1);
      laserProg[i] = t;
      laserAlpha[i] = Math.sin(t * Math.PI) * 0.85 + 0.15;
      laserMix[i] = 1.0;
    }
    const laserGeo = new THREE.BufferGeometry();
    const lPosAttr = new THREE.BufferAttribute(laserPos, 3);
    lPosAttr.setUsage(THREE.DynamicDrawUsage);
    laserGeo.setAttribute('position', lPosAttr);
    laserGeo.setAttribute('aProgress', new THREE.BufferAttribute(laserProg, 1));
    laserGeo.setAttribute('aAlpha', new THREE.BufferAttribute(laserAlpha, 1));
    laserGeo.setAttribute('aColorMix', new THREE.BufferAttribute(laserMix, 1));
    const laserMat = this.createLineMaterial(0);
    laserMat.uniforms.uOpacity.value = 0.0;
    const laserLine = new THREE.Line(laserGeo, laserMat);
    laserLine.visible = false;
    laserLine.frustumCulled = false;
    this.activeGroup.add(laserLine);

    // 5. ~6,500 Volumetric HDR Micro-Particles + Story Star Node Slots
    const canopyCount = 3600;
    const sapCount = 1250;
    const rootSparkCount = 950;
    const pollenCount = 660;
    const maxStorySlots = 40; // 20 story stars + 20 orbital halos
    const totalCount = canopyCount + sapCount + rootSparkCount + pollenCount + maxStorySlots;

    const positions = new Float32Array(totalCount * 3);
    const basePos = new Float32Array(totalCount * 3);
    const swayWeight = new Float32Array(totalCount);
    const phases = new Float32Array(totalCount);
    const types = new Float32Array(totalCount);
    const sizes = new Float32Array(totalCount);
    const alphas = new Float32Array(totalCount);
    const colorMixes = new Float32Array(totalCount);
    const pulses = new Float32Array(totalCount);
    const kinds = new Uint8Array(totalCount);
    const sapSplineIdx = new Uint8Array(totalCount);
    const sapOffset = new Float32Array(totalCount);
    const sapSpeed = new Float32Array(totalCount);

    let idx = 0;

    // 5a. Frosted crystalline canopy clustered around outer branch tips
    for (let i = 0; i < canopyCount; i++) {
      const anchor = tipAnchors[i % tipAnchors.length];
      const u = rand() * Math.PI * 2;
      const v = Math.acos(2 * rand() - 1);
      const rad = Math.pow(rand(), 0.65) * 1.18;
      const px = anchor.pos.x + Math.sin(v) * Math.cos(u) * rad * 1.2;
      const py = anchor.pos.y + Math.cos(v) * rad * 0.82;
      const pz = anchor.pos.z + Math.sin(v) * Math.sin(u) * rad * 1.2;

      positions[idx * 3] = basePos[idx * 3] = px;
      positions[idx * 3 + 1] = basePos[idx * 3 + 1] = py;
      positions[idx * 3 + 2] = basePos[idx * 3 + 2] = pz;
      swayWeight[idx] = anchor.swayWeight;
      phases[idx] = anchor.phase + rand() * 0.4;
      types[idx] = rand() > 0.88 ? 3.0 : 4.0;
      sizes[idx] = 0.08 + rand() * 0.16;
      alphas[idx] = 0.38 + rand() * 0.56;
      colorMixes[idx] = 0.45 + rand() * 0.55;
      kinds[idx] = 0;
      idx++;
    }

    // 5b. Upward luminous sap stream along trunk & boughs
    for (let i = 0; i < sapCount; i++) {
      const spIdx = i % sapSplines.length;
      const sp = sapSplines[spIdx];
      const t = rand();
      const sIdx = Math.min(sp.length - 1, Math.floor(t * (sp.length - 1)));
      const p = sp[sIdx];
      positions[idx * 3] = basePos[idx * 3] = p.x;
      positions[idx * 3 + 1] = basePos[idx * 3 + 1] = p.y;
      positions[idx * 3 + 2] = basePos[idx * 3 + 2] = p.z;
      swayWeight[idx] = 0.06;
      phases[idx] = rand() * 6.28;
      types[idx] = 3.0;
      sizes[idx] = 0.1 + rand() * 0.13;
      alphas[idx] = 0.45 + rand() * 0.45;
      colorMixes[idx] = 0.85 + rand() * 0.15;
      kinds[idx] = 1;
      sapSplineIdx[idx] = spIdx;
      sapOffset[idx] = t;
      sapSpeed[idx] = 0.065 + rand() * 0.095;
      idx++;
    }

    // 5c. Ground ripple sparkles
    for (let i = 0; i < rootSparkCount; i++) {
      const ang = rand() * Math.PI * 2;
      const r = 1.2 + Math.pow(rand(), 0.72) * 5.6;
      const px = Math.cos(ang) * r;
      const py = -5.18 + (rand() - 0.5) * 0.12;
      const pz = Math.sin(ang) * r;
      positions[idx * 3] = basePos[idx * 3] = px;
      positions[idx * 3 + 1] = basePos[idx * 3 + 1] = py;
      positions[idx * 3 + 2] = basePos[idx * 3 + 2] = pz;
      swayWeight[idx] = 0;
      phases[idx] = rand() * 6.28;
      types[idx] = 1.0;
      sizes[idx] = 0.07 + rand() * 0.11;
      alphas[idx] = 0.25 + rand() * 0.45;
      colorMixes[idx] = 0.3 + rand() * 0.5;
      kinds[idx] = 2;
      idx++;
    }

    // 5d. Falling pollen motes
    for (let i = 0; i < pollenCount; i++) {
      const ang = rand() * Math.PI * 2;
      const r = 0.6 + rand() * 6.5;
      const px = Math.cos(ang) * r;
      const py = -4.6 + rand() * 10.6;
      const pz = Math.sin(ang) * r;
      positions[idx * 3] = basePos[idx * 3] = px;
      positions[idx * 3 + 1] = basePos[idx * 3 + 1] = py;
      positions[idx * 3 + 2] = basePos[idx * 3 + 2] = pz;
      swayWeight[idx] = 0.15;
      phases[idx] = rand() * 6.28;
      types[idx] = 4.0;
      sizes[idx] = 0.07 + rand() * 0.12;
      alphas[idx] = 0.22 + rand() * 0.42;
      colorMixes[idx] = 0.55 + rand() * 0.45;
      kinds[idx] = 3;
      sapSpeed[idx] = 0.16 + rand() * 0.22;
      idx++;
    }

    // 5e. Story node slots (initially hidden until assigned)
    const storySlotStart = idx;
    for (let i = 0; i < maxStorySlots; i++) {
      types[idx] = i % 2 === 0 ? 5.0 : 3.0;
      sizes[idx] = 0.0;
      alphas[idx] = 0.0;
      colorMixes[idx] = 1.0;
      kinds[idx] = i % 2 === 0 ? 4 : 5;
      idx++;
    }

    this.createParticleCloud(totalCount, positions, sizes, phases, types, alphas, colorMixes, pulses);

    this.soloData = {
      count: totalCount,
      basePos,
      swayWeight,
      phases,
      kinds,
      sapSplineIdx,
      sapOffset,
      sapSpeed,
      sapSplines,
      tipAnchors,
      branchBasePos,
      branchSwayWeight: branchSway,
      branchPhase,
      branchGeo,
      branchMat,
      branchLines,
      rippleGeo,
      rippleMat,
      rippleMesh,
      laserGeo,
      laserMat,
      laserLine,
      nodeAnchors: [],
    };

    this.assignSoloNodesToTree(storySlotStart);
    this.syncSoloSelectionUniforms();
  }

  private assignSoloNodesToTree(slotStartOverride?: number): void {
    const data = this.soloData;
    if (!data || !this.posAttr || !this.sizeAttr || !this.alphaAttr) return;

    const slotStart = slotStartOverride ?? data.count - 40;
    const posArr = this.posAttr.array as Float32Array;
    const sizeArr = this.sizeAttr.array as Float32Array;
    const alphaArr = this.alphaAttr.array as Float32Array;

    // Reset all 40 story slots
    for (let i = slotStart; i < data.count; i++) {
      sizeArr[i] = 0;
      alphaArr[i] = 0;
    }
    data.nodeAnchors = [];

    // Filter outer crown anchors above y = 0.25 and spread them azimuthally
    const candidates = data.tipAnchors
      .filter((a) => a.pos.y > 0.2 && a.pos.length() > 2.2)
      .sort((a, b) => Math.atan2(a.pos.z, a.pos.x) - Math.atan2(b.pos.z, b.pos.x));

    const nodes = this.soloNodes.slice(0, 20);
    if (nodes.length > 0 && candidates.length > 0) {
      const step = Math.max(1, Math.floor(candidates.length / nodes.length));
      for (let n = 0; n < nodes.length; n++) {
        const cand = candidates[(n * step + n * 3) % candidates.length];
        const starIdx = slotStart + n * 2;
        const haloIdx = starIdx + 1;

        const base = cand.pos.clone().multiplyScalar(1.04);
        posArr[starIdx * 3] = data.basePos[starIdx * 3] = base.x;
        posArr[starIdx * 3 + 1] = data.basePos[starIdx * 3 + 1] = base.y;
        posArr[starIdx * 3 + 2] = data.basePos[starIdx * 3 + 2] = base.z;
        data.swayWeight[starIdx] = cand.swayWeight;
        data.phases[starIdx] = cand.phase;
        sizeArr[starIdx] = 0.44;
        alphaArr[starIdx] = 0.98;

        posArr[haloIdx * 3] = data.basePos[haloIdx * 3] = base.x;
        posArr[haloIdx * 3 + 1] = data.basePos[haloIdx * 3 + 1] = base.y;
        posArr[haloIdx * 3 + 2] = data.basePos[haloIdx * 3 + 2] = base.z;
        data.swayWeight[haloIdx] = cand.swayWeight;
        data.phases[haloIdx] = cand.phase + 0.7;
        sizeArr[haloIdx] = 0.72;
        alphaArr[haloIdx] = 0.34;

        data.nodeAnchors.push({
          meta: nodes[n],
          basePos: base.clone(),
          livePos: base.clone(),
          swayWeight: cand.swayWeight,
          phase: cand.phase,
          particleIndex: starIdx,
          haloIndex: haloIdx,
        });
      }
    }

    this.posAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    this.rebuildDomLabels();
  }

  private syncSoloSelectionUniforms(): void {
    if (!this.soloData || !this.particleMat) return;
    const hovered = this.soloData.nodeAnchors.find((n) => n.meta.id === this.hoveredSoloNodeId);
    const selected = this.soloData.nodeAnchors.find((n) => n.meta.id === this.selectedSoloNodeId);
    this.particleMat.uniforms.uHoveredIdx.value = hovered ? hovered.particleIndex : -1;
    this.particleMat.uniforms.uSelectedIdx.value = selected ? selected.particleIndex : -1;

    // Update DOM pin active styling
    for (let i = 0; i < this.soloData.nodeAnchors.length; i++) {
      const el = this.labelElements[i];
      if (!el) continue;
      const anchor = this.soloData.nodeAnchors[i];
      const active =
        anchor.meta.id === this.selectedSoloNodeId || anchor.meta.id === this.hoveredSoloNodeId;
      el.dataset.active = active ? 'true' : 'false';
      el.style.borderColor = active ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.18)';
      el.style.background = active ? 'rgba(18,18,20,0.88)' : 'rgba(8,8,10,0.66)';
      el.style.color = active ? 'rgba(255,255,255,0.98)' : 'rgba(255,255,255,0.72)';
    }
  }

  // ==========================================================================
  // MODE 2: DUO — Two Interacting 3D Volumetric Spiral Galaxies + Tidal Bridge
  // ==========================================================================

  private buildDuoScene(): void {
    const rand = mulberry32(202609);

    const leftCenter = new THREE.Vector3(-5.85, 0.22, 0);
    const rightCenter = new THREE.Vector3(5.85, -0.18, 0);
    const leftQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.28, 0.14, 0.22));
    const rightQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.24, -0.16, -0.22));

    // 7 Sweeping Luminous Tidal Energy Bridge Arcs crossing between the two Andromeda cores
    const filamentSpecs: Array<{ midY: number; midZ: number; twist: number }> = [
      { midY: 3.1, midZ: 1.25, twist: 0.0 },
      { midY: -2.6, midZ: -1.1, twist: 0.0 },
      { midY: 1.45, midZ: -1.25, twist: 0.65 },
      { midY: -1.35, midZ: 1.15, twist: -0.65 },
      { midY: 0.55, midZ: 0.45, twist: 1.1 },
      { midY: -0.45, midZ: -0.45, twist: -1.1 },
      { midY: 0.0, midZ: 0.0, twist: 1.85 },
    ];

    const filaments: THREE.Vector3[][] = [];
    const bridgeStarts: THREE.Vector3[] = [];
    const bridgeEnds: THREE.Vector3[] = [];
    const bridgeProg: Array<[number, number]> = [];
    const bridgeAlpha: Array<[number, number]> = [];
    const bridgeMix: Array<[number, number]> = [];

    for (let f = 0; f < filamentSpecs.length; f++) {
      const spec = filamentSpecs[f];
      const ctrl: THREE.Vector3[] = [];
      const stepsCtrl = 7;
      for (let s = 0; s <= stepsCtrl; s++) {
        const t = s / stepsCtrl;
        const x = THREE.MathUtils.lerp(leftCenter.x, rightCenter.x, t);
        const arch = Math.sin(t * Math.PI);
        const wave = Math.sin(t * Math.PI * 2 + spec.twist) * 0.42 * arch;
        const y = THREE.MathUtils.lerp(leftCenter.y, rightCenter.y, t) + spec.midY * arch + wave;
        const z = spec.midZ * arch + Math.cos(t * Math.PI * 2 + spec.twist) * 0.38 * arch;
        ctrl.push(new THREE.Vector3(x, y, z));
      }
      const curve = new THREE.CatmullRomCurve3(ctrl);
      const pts = curve.getPoints(48);
      filaments.push(pts);

      const isOuter = f < 2;
      const baseAlpha = isOuter ? 0.44 : 0.62;
      for (let i = 0; i < pts.length - 1; i++) {
        const t0 = i / (pts.length - 1);
        const t1 = (i + 1) / (pts.length - 1);
        bridgeStarts.push(pts[i]);
        bridgeEnds.push(pts[i + 1]);
        bridgeProg.push([t0, t1]);
        bridgeAlpha.push([
          baseAlpha * (0.45 + 0.55 * Math.sin(t0 * Math.PI)),
          baseAlpha * (0.45 + 0.55 * Math.sin(t1 * Math.PI)),
        ]);
        bridgeMix.push([0.55 + 0.45 * Math.sin(t0 * Math.PI), 0.55 + 0.45 * Math.sin(t1 * Math.PI)]);
      }
    }

    const bSegCount = bridgeStarts.length;
    const bPos = new Float32Array(bSegCount * 6);
    const bProg = new Float32Array(bSegCount * 2);
    const bAlpha = new Float32Array(bSegCount * 2);
    const bMix = new Float32Array(bSegCount * 2);
    for (let i = 0; i < bSegCount; i++) {
      const s = bridgeStarts[i];
      const e = bridgeEnds[i];
      bPos[i * 6] = s.x;
      bPos[i * 6 + 1] = s.y;
      bPos[i * 6 + 2] = s.z;
      bPos[i * 6 + 3] = e.x;
      bPos[i * 6 + 4] = e.y;
      bPos[i * 6 + 5] = e.z;
      bProg[i * 2] = bridgeProg[i][0];
      bProg[i * 2 + 1] = bridgeProg[i][1];
      bAlpha[i * 2] = bridgeAlpha[i][0];
      bAlpha[i * 2 + 1] = bridgeAlpha[i][1];
      bMix[i * 2] = bridgeMix[i][0];
      bMix[i * 2 + 1] = bridgeMix[i][1];
    }

    const bridgeGeo = new THREE.BufferGeometry();
    bridgeGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    bridgeGeo.setAttribute('aProgress', new THREE.BufferAttribute(bProg, 1));
    bridgeGeo.setAttribute('aAlpha', new THREE.BufferAttribute(bAlpha, 1));
    bridgeGeo.setAttribute('aColorMix', new THREE.BufferAttribute(bMix, 1));
    const bridgeMat = this.createLineMaterial(1);
    bridgeMat.uniforms.uOpacity.value = 0.85;
    const bridgeLines = new THREE.LineSegments(bridgeGeo, bridgeMat);
    bridgeLines.frustumCulled = false;
    this.activeGroup.add(bridgeLines);

    // Particle budget: TWO full entry-grade Andromeda Galaxy Vault spheres!
    // Each: Fibonacci incandescent core + corona shell + 7 tilted clustered 3D orbital star rings
    const perGalaxyStars = 5200;
    const farFieldCount = 720;
    const bridgeStarCount = 1500;
    const pulseCount = 36;
    const totalCount = perGalaxyStars * 2 + farFieldCount + bridgeStarCount + pulseCount;

    const positions = new Float32Array(totalCount * 3);
    const localPos = new Float32Array(totalCount * 3);
    const galaxyTag = new Int8Array(totalCount);
    const phases = new Float32Array(totalCount);
    const types = new Float32Array(totalCount);
    const sizes = new Float32Array(totalCount);
    const alphas = new Float32Array(totalCount);
    const colorMixes = new Float32Array(totalCount);
    const particlePulses = new Float32Array(totalCount);

    const ringDefs = [
      { r: 1.85, tiltX: 0.28,  tiltZ: 0.14,  clusters: 3, width: 0.18, weight: 0.13 },
      { r: 2.45, tiltX: -0.44, tiltZ: 0.36,  clusters: 4, width: 0.22, weight: 0.14 },
      { r: 3.05, tiltX: 0.62,  tiltZ: -0.22, clusters: 3, width: 0.26, weight: 0.15 },
      { r: 3.72, tiltX: -0.18, tiltZ: -0.58, clusters: 5, width: 0.3,  weight: 0.16 },
      { r: 4.38, tiltX: 0.42,  tiltZ: 0.48,  clusters: 4, width: 0.34, weight: 0.15 },
      { r: 5.02, tiltX: -0.68, tiltZ: -0.16, clusters: 3, width: 0.38, weight: 0.14 },
      { r: 5.68, tiltX: 0.18,  tiltZ: -0.42, clusters: 4, width: 0.42, weight: 0.13 },
    ];

    const rotXZ = (x: number, y: number, z: number, tx: number, tz: number) => {
      const cx = Math.cos(tx);
      const sx = Math.sin(tx);
      const y1 = y * cx - z * sx;
      const z1 = y * sx + z * cx;
      const cz = Math.cos(tz);
      const sz = Math.sin(tz);
      return [x * cz - y1 * sz, x * sz + y1 * cz, z1] as const;
    };

    const buildGuideLines = (mirror: number, mat: THREE.ShaderMaterial) => {
      const gPos: number[] = [];
      const gProg: number[] = [];
      const gAlpha: number[] = [];
      const gMix: number[] = [];
      const segs = 80;
      for (let rIdx = 0; rIdx < ringDefs.length; rIdx++) {
        const def = ringDefs[rIdx];
        const aBase = 0.28 - rIdx * 0.018;
        for (let s = 0; s < segs; s++) {
          const a0 = (s / segs) * Math.PI * 2;
          const a1 = ((s + 1) / segs) * Math.PI * 2;
          const p0 = rotXZ(Math.cos(a0) * def.r, 0, Math.sin(a0) * def.r, def.tiltX * mirror, def.tiltZ * mirror);
          const p1 = rotXZ(Math.cos(a1) * def.r, 0, Math.sin(a1) * def.r, def.tiltX * mirror, def.tiltZ * mirror);
          gPos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2]);
          const m0 = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(a0 * def.clusters + rIdx), 2);
          const m1 = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(a1 * def.clusters + rIdx), 2);
          gProg.push(s / segs, (s + 1) / segs);
          gAlpha.push(aBase * m0, aBase * m1);
          gMix.push(0.7, 0.7);
        }
      }
      const gGeo = new THREE.BufferGeometry();
      gGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(gPos), 3));
      gGeo.setAttribute('aProgress', new THREE.BufferAttribute(new Float32Array(gProg), 1));
      gGeo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(gAlpha), 1));
      gGeo.setAttribute('aColorMix', new THREE.BufferAttribute(new Float32Array(gMix), 1));
      const lines = new THREE.LineSegments(gGeo, mat);
      lines.frustumCulled = false;
      this.activeGroup.add(lines);
      return lines;
    };

    const guideMat = this.createLineMaterial(1);
    guideMat.uniforms.uOpacity.value = 0.92;
    const leftGuideLines = buildGuideLines(1, guideMat);
    const rightGuideLines = buildGuideLines(-1, guideMat);
    leftGuideLines.position.copy(leftCenter);
    rightGuideLines.position.copy(rightCenter);

    let idx = 0;
    const golden = Math.PI * (3 - Math.sqrt(5));
    const populateGalaxy = (tag: -1 | 1, center: THREE.Vector3, quat: THREE.Quaternion, armSpinSign: number) => {
      const coreCount = 980;
      const coronaCount = 340;
      const ringBudget = perGalaxyStars - coreCount - coronaCount;

      // 1. Fibonacci Sphere white incandescent core
      for (let i = 0; i < coreCount; i++) {
        const y = 1 - (i / (coreCount - 1)) * 2;
        const rr = Math.sqrt(Math.max(0, 1 - y * y));
        const th = golden * i;
        const innerHot = i < 260;
        const shell = innerHot ? Math.pow(rand(), 0.72) * 0.65 : 0.72 + rand() * 0.45;
        const lx = Math.cos(th) * rr * shell;
        const ly = y * shell;
        const lz = Math.sin(th) * rr * shell;

        localPos[idx * 3] = lx;
        localPos[idx * 3 + 1] = ly;
        localPos[idx * 3 + 2] = lz;
        galaxyTag[idx] = tag;
        this.tmpVecA.set(lx, ly, lz).applyQuaternion(quat).add(center);
        positions[idx * 3] = this.tmpVecA.x;
        positions[idx * 3 + 1] = this.tmpVecA.y;
        positions[idx * 3 + 2] = this.tmpVecA.z;
        phases[idx] = rand() * 6.28;
        types[idx] = 3.0;
        sizes[idx] = innerHot ? 0.14 + rand() * 0.16 : 0.065 + rand() * 0.08;
        alphas[idx] = innerHot ? 0.82 + rand() * 0.18 : 0.42 + rand() * 0.4;
        colorMixes[idx] = innerHot ? 1.0 : 0.72 + rand() * 0.25;
        idx++;
      }

      // 2. Pulsating inner corona halo shell
      for (let k = 0; k < coronaCount; k++) {
        const u = rand() * 2 - 1;
        const th = rand() * Math.PI * 2;
        const rr = Math.sqrt(Math.max(0, 1 - u * u));
        const rad = 1.2 + Math.pow(rand(), 1.4) * 0.68;
        const lx = Math.cos(th) * rr * rad;
        const ly = u * rad;
        const lz = Math.sin(th) * rr * rad;
        localPos[idx * 3] = lx;
        localPos[idx * 3 + 1] = ly;
        localPos[idx * 3 + 2] = lz;
        galaxyTag[idx] = tag;
        this.tmpVecA.set(lx, ly, lz).applyQuaternion(quat).add(center);
        positions[idx * 3] = this.tmpVecA.x;
        positions[idx * 3 + 1] = this.tmpVecA.y;
        positions[idx * 3 + 2] = this.tmpVecA.z;
        phases[idx] = rand() * 6.28;
        types[idx] = 3.0;
        sizes[idx] = 0.055 + rand() * 0.075;
        alphas[idx] = 0.22 + rand() * 0.32;
        colorMixes[idx] = 0.45 + rand() * 0.4;
        idx++;
      }

      // 3. 7 tilted concentric 3D orbital star rings with harmonic clustering
      let used = 0;
      for (let rIdx = 0; rIdx < ringDefs.length; rIdx++) {
        const def = ringDefs[rIdx];
        const count = rIdx === ringDefs.length - 1 ? ringBudget - used : Math.round(ringBudget * def.weight);
        used += count;
        for (let j = 0; j < count; j++) {
          let theta = rand() * Math.PI * 2;
          if (Math.sin(theta * def.clusters + rIdx * 1.9) < -0.25 && rand() < 0.56) {
            theta += (rand() - 0.5) * 0.9 + Math.PI / def.clusters;
          }
          const radJitter = (rand() - 0.5) * 2 * def.width * (rand() < 0.68 ? 0.45 : 1.0);
          const rad = def.r + radJitter;
          const yJit = (rand() - 0.5) * (0.09 + rIdx * 0.02);
          const pt = rotXZ(Math.cos(theta) * rad, yJit, Math.sin(theta) * rad, def.tiltX * armSpinSign, def.tiltZ * armSpinSign);

          localPos[idx * 3] = pt[0];
          localPos[idx * 3 + 1] = pt[1];
          localPos[idx * 3 + 2] = pt[2];
          galaxyTag[idx] = tag;
          this.tmpVecA.set(pt[0], pt[1], pt[2]).applyQuaternion(quat).add(center);
          positions[idx * 3] = this.tmpVecA.x;
          positions[idx * 3 + 1] = this.tmpVecA.y;
          positions[idx * 3 + 2] = this.tmpVecA.z;

          const isHero = rand() < 0.05;
          const isMid = !isHero && rand() < 0.3;
          phases[idx] = rand() * 6.28;
          types[idx] = isHero ? 5.0 : isMid ? 2.0 : 1.0;
          sizes[idx] = isHero ? 0.22 + rand() * 0.14 : isMid ? 0.095 + rand() * 0.075 : 0.048 + rand() * 0.05;
          alphas[idx] = isHero ? 0.94 : isMid ? 0.52 + rand() * 0.34 : 0.24 + rand() * 0.36;
          colorMixes[idx] = isHero ? 1.0 : 0.42 + rand() * 0.52;
          idx++;
        }
      }
    };

    populateGalaxy(-1, leftCenter, leftQuat, 1);
    populateGalaxy(1, rightCenter, rightQuat, -1);

    // Far-field stars & 4-point star glints
    for (let i = 0; i < farFieldCount; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const r = 13.5 + rand() * 14.0;
      const px = Math.sin(phi) * Math.cos(theta) * r * 1.35;
      const py = Math.cos(phi) * r * 0.85;
      const pz = Math.sin(phi) * Math.sin(theta) * r - 4.0;
      positions[idx * 3] = localPos[idx * 3] = px;
      positions[idx * 3 + 1] = localPos[idx * 3 + 1] = py;
      positions[idx * 3 + 2] = localPos[idx * 3 + 2] = pz;
      galaxyTag[idx] = 0;
      phases[idx] = rand() * 6.28;
      const isGlint = i < 160;
      types[idx] = isGlint ? 5.0 : 1.0;
      sizes[idx] = isGlint ? 0.19 + rand() * 0.12 : 0.055 + rand() * 0.065;
      alphas[idx] = isGlint ? 0.55 + rand() * 0.35 : 0.22 + rand() * 0.34;
      colorMixes[idx] = 0.4 + rand() * 0.6;
      idx++;
    }

    // 1,200 Sparkling Bridge Stars along the 5 tidal filaments
    for (let i = 0; i < bridgeStarCount; i++) {
      const fil = filaments[i % filaments.length];
      const t = rand();
      const s = t * (fil.length - 1);
      const i0 = Math.min(fil.length - 2, Math.floor(s));
      const frac = s - i0;
      this.tmpVecA.lerpVectors(fil[i0], fil[i0 + 1], frac);
      const jitter = 0.26 * Math.sin(t * Math.PI) + 0.06;
      positions[idx * 3] = this.tmpVecA.x + (rand() - 0.5) * jitter;
      positions[idx * 3 + 1] = this.tmpVecA.y + (rand() - 0.5) * jitter;
      positions[idx * 3 + 2] = this.tmpVecA.z + (rand() - 0.5) * jitter;
      galaxyTag[idx] = 0;
      phases[idx] = rand() * 6.28;
      types[idx] = rand() > 0.9 ? 5.0 : 4.0;
      sizes[idx] = types[idx] > 4.5 ? 0.18 : 0.06 + rand() * 0.095;
      alphas[idx] = (0.32 + rand() * 0.58) * (0.4 + 0.6 * Math.sin(t * Math.PI));
      colorMixes[idx] = 0.65 + 0.35 * Math.sin(t * Math.PI);
      idx++;
    }

    // 28 Animated Light Pulses traveling from both sides into shared center and back
    const pulses: DuoPulseMeta[] = [];
    for (let i = 0; i < pulseCount; i++) {
      const filIdx = i % filaments.length;
      const side: 0 | 1 = i % 2 === 0 ? 0 : 1;
      const startPt = filaments[filIdx][side === 0 ? 0 : filaments[filIdx].length - 1];
      positions[idx * 3] = startPt.x;
      positions[idx * 3 + 1] = startPt.y;
      positions[idx * 3 + 2] = startPt.z;
      galaxyTag[idx] = 0;
      phases[idx] = rand() * 6.28;
      types[idx] = 5.0;
      sizes[idx] = 0.32 + rand() * 0.12;
      alphas[idx] = 0.95;
      colorMixes[idx] = 1.0;
      particlePulses[idx] = 0.65;
      pulses.push({
        particleIndex: idx,
        filamentIndex: filIdx,
        side,
        phase: rand(),
        speed: 0.14 + rand() * 0.1,
      });
      idx++;
    }

    this.createParticleCloud(totalCount, positions, sizes, phases, types, alphas, colorMixes, particlePulses);

    // Invisible raycast spheres for clicking galaxies or bridge
    const hitGroup = new THREE.Group();
    const hitSpecs: Array<{ zone: 'me' | 'shared' | 'partner'; pos: THREE.Vector3; radius: number }> = [
      { zone: 'me', pos: leftCenter, radius: 3.4 },
      { zone: 'shared', pos: new THREE.Vector3(0, 0.1, 0), radius: 2.5 },
      { zone: 'partner', pos: rightCenter, radius: 3.4 },
    ];
    const hitSpheres: Array<{ zone: 'me' | 'shared' | 'partner'; mesh: THREE.Mesh }> = [];
    for (const spec of hitSpecs) {
      const geo = new THREE.SphereGeometry(spec.radius, 12, 12);
      const mat = new THREE.MeshBasicMaterial({ visible: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(spec.pos);
      hitGroup.add(mesh);
      hitSpheres.push({ zone: spec.zone, mesh });
    }
    this.activeGroup.add(hitGroup);

    this.duoData = {
      count: totalCount,
      localPos,
      galaxyTag,
      leftCenter,
      rightCenter,
      leftQuat,
      rightQuat,
      filaments,
      pulses,
      bridgeGeo,
      bridgeMat,
      bridgeLines,
      leftGuideLines,
      rightGuideLines,
      guideMat,
      hitGroup,
      hitSpheres,
    };
  }

  // ==========================================================================
  // MODE 3: CARE — Interactive 3D Encrypted Privacy Bridge Vault
  // ==========================================================================

  private buildCareScene(): void {
    const rand = mulberry32(202611);
    const soloX = -5.8;
    const careX = 5.8;

    // 1. Left Chamber: SOLO VAULT (geodesic icosahedral shield + orbital rings)
    const soloGroup = new THREE.Group();
    soloGroup.position.set(soloX, 0, 0);

    const icoOuter = new THREE.IcosahedronGeometry(2.65, 2);
    const icoOuterEdges = new THREE.EdgesGeometry(icoOuter);
    icoOuter.dispose();
    const soloOuterCage = new THREE.LineSegments(
      icoOuterEdges,
      new THREE.LineBasicMaterial({ color: 0xd8dce4, transparent: true, opacity: 0.28 })
    );
    soloGroup.add(soloOuterCage);

    const icoInner = new THREE.IcosahedronGeometry(1.92, 1);
    const icoInnerEdges = new THREE.EdgesGeometry(icoInner);
    icoInner.dispose();
    const soloInnerCage = new THREE.LineSegments(
      icoInnerEdges,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42 })
    );
    soloGroup.add(soloInnerCage);

    const soloOrbitRings: THREE.Line[] = [];
    for (let r = 0; r < 3; r++) {
      const pts: THREE.Vector3[] = [];
      const rad = 2.95 + r * 0.28;
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * rad, Math.sin(a) * rad, 0));
      }
      const ringGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const ringMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.16 + r * 0.04,
      });
      const ring = new THREE.Line(ringGeo, ringMat);
      ring.rotation.set(0.6 + r * 0.45, r * 0.72, 0.3);
      soloGroup.add(ring);
      soloOrbitRings.push(ring);
    }
    this.activeGroup.add(soloGroup);

    // 2. Center Gate: CONSENT GATE (Astrolabe lock rings + articulated iris blades + shield barrier)
    const gateGroup = new THREE.Group();
    gateGroup.position.set(0, 0, 0);

    const makeTickRing = (radius: number, ticks: number, tickLen: number, opacity: number) => {
      const verts: number[] = [];
      const segs = 96;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        verts.push(0, Math.cos(a0) * radius, Math.sin(a0) * radius);
        verts.push(0, Math.cos(a1) * radius, Math.sin(a1) * radius);
      }
      for (let t = 0; t < ticks; t++) {
        const a = (t / ticks) * Math.PI * 2;
        const len = t % 3 === 0 ? tickLen * 1.65 : tickLen;
        verts.push(0, Math.cos(a) * radius, Math.sin(a) * radius);
        verts.push(0, Math.cos(a) * (radius + len), Math.sin(a) * (radius + len));
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      const mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity });
      return new THREE.LineSegments(geo, mat);
    };

    const gateOuterRing = makeTickRing(2.58, 72, 0.12, 0.48);
    const gateMidRing = makeTickRing(2.14, 36, 0.1, 0.62);
    gateGroup.add(gateOuterRing, gateMidRing);

    const innerPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      innerPts.push(new THREE.Vector3(0, Math.cos(a) * 1.68, Math.sin(a) * 1.68));
    }
    const gateInnerRing = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(innerPts),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72 })
    );
    gateGroup.add(gateInnerRing);

    // 12 Articulated Iris Aperture Blades in YZ plane
    const irisBlades: THREE.LineLoop[] = [];
    const bladeCount = 12;
    for (let b = 0; b < bladeCount; b++) {
      const a = (b / bladeCount) * Math.PI * 2;
      const bladeGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -1.62, 0.04),
        new THREE.Vector3(0, -1.38, 0.66),
        new THREE.Vector3(0, -0.18, 0.34),
      ]);
      const bladeMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.56,
      });
      const blade = new THREE.LineLoop(bladeGeo, bladeMat);
      blade.position.set((b % 2 === 0 ? 1 : -1) * 0.02, Math.cos(a) * 1.66, Math.sin(a) * 1.66);
      blade.rotation.x = a;
      gateGroup.add(blade);
      irisBlades.push(blade);
    }

    // Shimmering Vertical Cryptographic Barrier Shield
    const shieldGeo = new THREE.CircleGeometry(2.22, 64);
    const shieldMat = new THREE.ShaderMaterial({
      vertexShader: SHIELD_VERTEX_SHADER,
      fragmentShader: SHIELD_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uOpenAmount: { value: this.careAccessOpen ? 1.0 : 0.0 },
        uImpactPulse: { value: 0.0 },
        uColorCore: { value: new THREE.Vector3(...this.theme.core) },
        uColorPrimary: { value: new THREE.Vector3(...this.theme.primary) },
        uColorSecondary: { value: new THREE.Vector3(...this.theme.secondary) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    shieldMesh.rotation.y = Math.PI / 2;
    gateGroup.add(shieldMesh);
    this.activeGroup.add(gateGroup);

    // 3. Right Chamber: CARE CHAMBER (Minimalist wireframe octahedron prism)
    const careGroup = new THREE.Group();
    careGroup.position.set(careX, 0, 0);

    const octOuter = new THREE.OctahedronGeometry(2.25, 0);
    const octOuterEdges = new THREE.EdgesGeometry(octOuter);
    octOuter.dispose();
    const careOuterPrism = new THREE.LineSegments(
      octOuterEdges,
      new THREE.LineBasicMaterial({ color: 0xe6eaf0, transparent: true, opacity: 0.42 })
    );
    careGroup.add(careOuterPrism);

    const octInner = new THREE.OctahedronGeometry(1.22, 0);
    const octInnerEdges = new THREE.EdgesGeometry(octInner);
    octInner.dispose();
    const careInnerPrism = new THREE.LineSegments(
      octInnerEdges,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.56 })
    );
    careGroup.add(careInnerPrism);
    this.activeGroup.add(careGroup);

    // 4. Selective Consent Tunnel Guides (SOLO <-> GATE <-> CARE)
    const tStarts: THREE.Vector3[] = [];
    const tEnds: THREE.Vector3[] = [];
    const tProg: Array<[number, number]> = [];
    const tAlpha: Array<[number, number]> = [];
    const tMix: Array<[number, number]> = [];

    for (let lane = 0; lane < 6; lane++) {
      const a = (lane / 6) * Math.PI * 2;
      const r = 0.72;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(soloX + 1.8, Math.cos(a) * 0.45, Math.sin(a) * 0.45),
        new THREE.Vector3(-2.6, Math.cos(a) * r, Math.sin(a) * r),
        new THREE.Vector3(0, Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75),
        new THREE.Vector3(2.6, Math.cos(a) * r, Math.sin(a) * r),
        new THREE.Vector3(careX - 1.6, Math.cos(a) * 0.42, Math.sin(a) * 0.42),
      ]);
      const pts = curve.getPoints(28);
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = i / (pts.length - 1);
        const p1 = (i + 1) / (pts.length - 1);
        tStarts.push(pts[i]);
        tEnds.push(pts[i + 1]);
        tProg.push([p0, p1]);
        tAlpha.push([0.32, 0.32]);
        tMix.push([0.7, 0.7]);
      }
    }

    const tSegCount = tStarts.length;
    const tPos = new Float32Array(tSegCount * 6);
    const tP = new Float32Array(tSegCount * 2);
    const tA = new Float32Array(tSegCount * 2);
    const tM = new Float32Array(tSegCount * 2);
    for (let i = 0; i < tSegCount; i++) {
      tPos[i * 6] = tStarts[i].x;
      tPos[i * 6 + 1] = tStarts[i].y;
      tPos[i * 6 + 2] = tStarts[i].z;
      tPos[i * 6 + 3] = tEnds[i].x;
      tPos[i * 6 + 4] = tEnds[i].y;
      tPos[i * 6 + 5] = tEnds[i].z;
      tP[i * 2] = tProg[i][0];
      tP[i * 2 + 1] = tProg[i][1];
      tA[i * 2] = tAlpha[i][0];
      tA[i * 2 + 1] = tAlpha[i][1];
      tM[i * 2] = tMix[i][0];
      tM[i * 2 + 1] = tMix[i][1];
    }
    const tunnelGeo = new THREE.BufferGeometry();
    tunnelGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
    tunnelGeo.setAttribute('aProgress', new THREE.BufferAttribute(tP, 1));
    tunnelGeo.setAttribute('aAlpha', new THREE.BufferAttribute(tA, 1));
    tunnelGeo.setAttribute('aColorMix', new THREE.BufferAttribute(tM, 1));
    const tunnelMat = this.createLineMaterial(0);
    tunnelMat.uniforms.uOpacity.value = this.careAccessOpen ? 0.85 : 0.25;
    const tunnelLines = new THREE.LineSegments(tunnelGeo, tunnelMat);
    tunnelLines.frustumCulled = false;
    this.activeGroup.add(tunnelLines);

    // Subtle Obsidian Floor Architectural Grid
    const gridVerts: number[] = [];
    const gridProg: number[] = [];
    const gridAlpha: number[] = [];
    const gridMix: number[] = [];
    const floorY = -3.45;
    for (let gx = -9; gx <= 9; gx += 1.5) {
      gridVerts.push(gx, floorY, -4.5, gx, floorY, 4.5);
      const a = 0.14 * (1 - Math.abs(gx) / 10.5);
      gridProg.push(0, 1);
      gridAlpha.push(a, a);
      gridMix.push(0.4, 0.4);
    }
    for (let gz = -4.5; gz <= 4.5; gz += 1.5) {
      gridVerts.push(-9, floorY, gz, 9, floorY, gz);
      const a = 0.14 * (1 - Math.abs(gz) / 5.5);
      gridProg.push(0, 1);
      gridAlpha.push(a, a);
      gridMix.push(0.4, 0.4);
    }
    const floorGeo = new THREE.BufferGeometry();
    floorGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridVerts, 3));
    floorGeo.setAttribute('aProgress', new THREE.Float32BufferAttribute(gridProg, 1));
    floorGeo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(gridAlpha, 1));
    floorGeo.setAttribute('aColorMix', new THREE.Float32BufferAttribute(gridMix, 1));
    const floorMat = this.createLineMaterial(0);
    floorMat.uniforms.uOpacity.value = 0.65;
    const floorGrid = new THREE.LineSegments(floorGeo, floorMat);
    this.activeGroup.add(floorGrid);

    // 5. Particles: SOLO Nucleus (1,650) + CARE Prism Cloud (550) + 240 Animated Data Packets + Ambient Dust (260)
    const soloCoreCount = 1650;
    const careCoreCount = 550;
    const packetCount = 240;
    const ambientCount = 260;
    const totalCount = soloCoreCount + careCoreCount + packetCount + ambientCount;

    const positions = new Float32Array(totalCount * 3);
    const phases = new Float32Array(totalCount);
    const types = new Float32Array(totalCount);
    const sizes = new Float32Array(totalCount);
    const alphas = new Float32Array(totalCount);
    const colorMixes = new Float32Array(totalCount);
    const pulses = new Float32Array(totalCount);

    const soloCoreLocal = new Float32Array(soloCoreCount * 3);
    const soloCoreIndices: number[] = [];
    const careCoreLocal = new Float32Array(careCoreCount * 3);
    const careCoreIndices: number[] = [];
    const packets: CarePacketMeta[] = [];

    let idx = 0;

    // 5a. SOLO Protected Point-Cloud Nucleus
    for (let i = 0; i < soloCoreCount; i++) {
      const u = rand() * Math.PI * 2;
      const v = Math.acos(2 * rand() - 1);
      const r = Math.pow(rand(), 0.72) * 1.55;
      const lx = Math.sin(v) * Math.cos(u) * r;
      const ly = Math.cos(v) * r;
      const lz = Math.sin(v) * Math.sin(u) * r;
      soloCoreLocal[i * 3] = lx;
      soloCoreLocal[i * 3 + 1] = ly;
      soloCoreLocal[i * 3 + 2] = lz;
      soloCoreIndices.push(idx);

      positions[idx * 3] = soloX + lx;
      positions[idx * 3 + 1] = ly;
      positions[idx * 3 + 2] = lz;
      phases[idx] = rand() * 6.28;
      types[idx] = r < 0.65 ? 3.0 : 4.0;
      sizes[idx] = r < 0.65 ? 0.14 : 0.08 + rand() * 0.09;
      alphas[idx] = r < 0.65 ? 0.85 : 0.42 + rand() * 0.42;
      colorMixes[idx] = 0.65 + (1 - r / 1.6) * 0.35;
      idx++;
    }

    // 5b. CARE Minimalist Chamber Cloud
    for (let i = 0; i < careCoreCount; i++) {
      const u = rand() * Math.PI * 2;
      const v = Math.acos(2 * rand() - 1);
      const r = Math.pow(rand(), 0.6) * 1.35;
      const lx = Math.sin(v) * Math.cos(u) * r;
      const ly = Math.cos(v) * r;
      const lz = Math.sin(v) * Math.sin(u) * r;
      careCoreLocal[i * 3] = lx;
      careCoreLocal[i * 3 + 1] = ly;
      careCoreLocal[i * 3 + 2] = lz;
      careCoreIndices.push(idx);

      positions[idx * 3] = careX + lx;
      positions[idx * 3 + 1] = ly;
      positions[idx * 3 + 2] = lz;
      phases[idx] = rand() * 6.28;
      types[idx] = 1.0;
      sizes[idx] = 0.07 + rand() * 0.08;
      alphas[idx] = 0.28 + rand() * 0.32;
      colorMixes[idx] = 0.5 + rand() * 0.4;
      idx++;
    }

    // 5c. 240 Animated Data Packets
    for (let i = 0; i < packetCount; i++) {
      const permitted = i % 5 < 2; // 40% selective permitted packets when gate is open
      positions[idx * 3] = soloX;
      positions[idx * 3 + 1] = 0;
      positions[idx * 3 + 2] = 0;
      phases[idx] = rand() * 6.28;
      types[idx] = permitted ? 5.0 : 3.0;
      sizes[idx] = permitted ? 0.22 + rand() * 0.08 : 0.14 + rand() * 0.08;
      alphas[idx] = 0.88;
      colorMixes[idx] = permitted ? 1.0 : 0.65;
      packets.push({
        particleIndex: idx,
        progress: rand(),
        speed: 0.16 + rand() * 0.16,
        laneAngle: rand() * Math.PI * 2,
        laneRadius: 0.32 + rand() * 0.72,
        permitted,
        bouncing: false,
        bounceT: 0,
        orbitAngle: rand() * Math.PI * 2,
      });
      idx++;
    }

    // 5d. Sparse Obsidian Ambient Dust
    for (let i = 0; i < ambientCount; i++) {
      positions[idx * 3] = (rand() - 0.5) * 22;
      positions[idx * 3 + 1] = (rand() - 0.5) * 10;
      positions[idx * 3 + 2] = (rand() - 0.5) * 12;
      phases[idx] = rand() * 6.28;
      types[idx] = 1.0;
      sizes[idx] = 0.05 + rand() * 0.07;
      alphas[idx] = 0.16 + rand() * 0.22;
      colorMixes[idx] = 0.35;
      idx++;
    }

    this.createParticleCloud(totalCount, positions, sizes, phases, types, alphas, colorMixes, pulses);

    this.careData = {
      count: totalCount,
      soloCoreLocal,
      soloCoreIndices,
      careCoreLocal,
      careCoreIndices,
      packets,
      gateOpenMix: this.careAccessOpen ? 1.0 : 0.0,
      impactPulse: 0.0,
      soloGroup,
      soloOuterCage,
      soloInnerCage,
      soloOrbitRings,
      gateGroup,
      gateOuterRing,
      gateMidRing,
      gateInnerRing,
      irisBlades,
      shieldMesh,
      shieldMat,
      careGroup,
      careOuterPrism,
      careInnerPrism,
      tunnelLines,
      tunnelMat,
      floorGrid,
      floorMat,
    };
  }

  // ==========================================================================
  // Projected DOM Label Layer (Zero React Churn)
  // ==========================================================================

  private clearDomLabels(): void {
    for (const el of this.labelElements) {
      el.remove();
    }
    this.labelElements = [];
  }

  private rebuildDomLabels(): void {
    this.clearDomLabels();
    if (!this.labelLayer) return;

    if (this.mode === 'solo' && this.soloData) {
      for (const anchor of this.soloData.nodeAnchors) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-label', anchor.meta.title);
        btn.dataset.soloId = anchor.meta.id;
        btn.style.cssText = [
          'position:absolute',
          'left:0',
          'top:0',
          'transform:translate3d(-9999px,-9999px,0)',
          'display:inline-flex',
          'align-items:center',
          'gap:6px',
          'padding:4px',
          'border-radius:999px',
          'border:1px solid rgba(255,255,255,0.45)',
          'background:rgba(10,10,14,0.55)',
          'backdrop-filter:blur(10px)',
          'color:rgba(255,255,255,0.92)',
          'font-family:var(--font-mono,monospace)',
          'font-size:10px',
          'letter-spacing:0.06em',
          'white-space:nowrap',
          'cursor:pointer',
          'pointer-events:auto',
          'transition:border-color 180ms ease,color 180ms ease,background 180ms ease,padding 180ms ease',
        ].join(';');

        const dot = document.createElement('span');
        dot.style.cssText = 'width:6px;height:6px;border-radius:999px;background:#ffffff;box-shadow:0 0 8px rgba(255,255,255,0.85);flex:0 0 auto;';
        const txt = document.createElement('span');
        txt.textContent = anchor.meta.title;
        txt.style.cssText = 'display:none;max-width:190px;overflow:hidden;text-overflow:ellipsis;';
        btn.appendChild(dot);
        btn.appendChild(txt);

        btn.addEventListener('mouseenter', () => {
          this.hoveredSoloNodeId = anchor.meta.id;
          this.syncSoloSelectionUniforms();
          this.callbacks.onHoverSoloNode?.(anchor.meta);
        });
        btn.addEventListener('mouseleave', () => {
          if (this.hoveredSoloNodeId === anchor.meta.id) {
            this.hoveredSoloNodeId = null;
            this.syncSoloSelectionUniforms();
            this.callbacks.onHoverSoloNode?.(null);
          }
        });
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.selectedSoloNodeId = anchor.meta.id;
          this.syncSoloSelectionUniforms();
          this.callbacks.onSelectSoloNode?.(anchor.meta.id);
        });

        this.labelLayer.appendChild(btn);
        this.labelElements.push(btn);
      }
      this.syncSoloSelectionUniforms();
    } else if (this.mode === 'duo') {
      const mySuffix = typeof this.casesCount === 'number' ? ` · ${this.casesCount}` : '';
      const sharedNum = this.sharedCount ?? this.bridgesCount;
      const sharedSuffix = typeof sharedNum === 'number' ? ` · ${sharedNum}` : '';
      const specs: Array<{ zone: 'me' | 'shared' | 'partner'; text: string }> = [
        { zone: 'me', text: `${this.myLabel}${mySuffix}` },
        { zone: 'shared', text: `${this.sharedLabel}${sharedSuffix}` },
        { zone: 'partner', text: this.partnerLabel },
      ];
      for (const spec of specs) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = spec.text;
        btn.style.cssText = [
          'position:absolute',
          'left:0',
          'top:0',
          'transform:translate3d(-9999px,-9999px,0)',
          'padding:4px 10px',
          'border-radius:999px',
          'border:1px solid rgba(255,255,255,0.14)',
          'background:rgba(6,6,8,0.68)',
          'backdrop-filter:blur(10px)',
          'color:rgba(255,255,255,0.78)',
          'font-family:var(--font-mono,monospace)',
          'font-size:10px',
          'letter-spacing:0.08em',
          'text-transform:uppercase',
          'white-space:nowrap',
          'cursor:pointer',
          'pointer-events:auto',
          'transition:border-color 180ms ease,color 180ms ease',
        ].join(';');
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.focusZone(spec.zone);
          this.callbacks.onSelectZone?.(spec.zone);
        });
        this.labelLayer.appendChild(btn);
        this.labelElements.push(btn);
      }
    } else if (this.mode === 'care') {
      const gateLabels: Record<0 | 1 | 2 | 3 | 4, string> = {
        0: 'УР. 0 · ПРИВАТНО',
        1: 'УР. 1 · СООБЩЕНИЕ',
        2: 'УР. 2 · РЕЗЮМЕ',
        3: 'УР. 3 · СОВМЕСТНО',
        4: 'УР. 4 · ОБЩАЯ ИСТОРИЯ',
      };
      const specs = [
        'SOLO · ЛИЧНОЕ',
        gateLabels[this.careDisclosureLevel],
        'CARE · СПЕЦИАЛИСТ',
      ];
      for (const text of specs) {
        const pill = document.createElement('div');
        pill.textContent = text;
        pill.style.cssText = [
          'position:absolute',
          'left:0',
          'top:0',
          'transform:translate3d(-9999px,-9999px,0)',
          'padding:3px 9px',
          'border-radius:999px',
          'border:1px solid rgba(255,255,255,0.12)',
          'background:rgba(6,6,8,0.66)',
          'backdrop-filter:blur(10px)',
          'color:rgba(255,255,255,0.72)',
          'font-family:var(--font-mono,monospace)',
          'font-size:9.5px',
          'letter-spacing:0.09em',
          'white-space:nowrap',
          'pointer-events:none',
        ].join(';');
        this.labelLayer.appendChild(pill);
        this.labelElements.push(pill);
      }
    }
  }

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number; visible: boolean } {
    this.tmpVecB.copy(worldPos).project(this.camera);
    const visible = this.tmpVecB.z > -1 && this.tmpVecB.z < 1;
    const x = (this.tmpVecB.x * 0.5 + 0.5) * this.viewportW;
    const y = (-this.tmpVecB.y * 0.5 + 0.5) * this.viewportH;
    return { x, y, visible };
  }

  private updateDomLabels(): void {
    if (!this.labelLayer || this.labelElements.length === 0) return;

    if (this.mode === 'solo' && this.soloData) {
      for (let i = 0; i < this.soloData.nodeAnchors.length; i++) {
        const el = this.labelElements[i];
        if (!el) continue;
        const anchor = this.soloData.nodeAnchors[i];
        const isActive =
          anchor.meta.id === this.hoveredSoloNodeId ||
          anchor.meta.id === this.selectedSoloNodeId;
        const txt = el.children[1] as HTMLElement | undefined;
        if (txt) txt.style.display = isActive ? 'inline' : 'none';
        el.style.padding = isActive ? '4px 10px' : '6px';
        el.style.zIndex = isActive ? '20' : '2';
        el.style.border = isActive ? '1px solid rgba(255,255,255,0.78)' : '1px solid transparent';
        el.style.background = isActive ? 'rgba(8,8,12,0.88)' : 'transparent';
        el.style.backdropFilter = isActive ? 'blur(10px)' : 'none';
        el.style.boxShadow = isActive ? '0 0 18px rgba(255,255,255,0.16)' : 'none';
        const proj = this.projectToScreen(anchor.livePos);
        if (!proj.visible || proj.x < 18 || proj.x > this.viewportW - 18 || proj.y < 18 || proj.y > this.viewportH - 18) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        } else {
          el.style.opacity = isActive ? '1' : '0.88';
          el.style.pointerEvents = 'auto';
          el.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
      }
    } else if (this.mode === 'duo' && this.duoData) {
      const anchors = [
        new THREE.Vector3(this.duoData.leftCenter.x, -3.55, 0),
        new THREE.Vector3(0, -3.15, 0),
        new THREE.Vector3(this.duoData.rightCenter.x, -3.55, 0),
      ];
      for (let i = 0; i < anchors.length; i++) {
        const el = this.labelElements[i];
        if (!el) continue;
        const proj = this.projectToScreen(anchors[i]);
        if (!proj.visible) {
          el.style.opacity = '0';
        } else {
          el.style.opacity = '1';
          el.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
      }
    } else if (this.mode === 'care') {
      const anchors = [
        new THREE.Vector3(-5.8, -3.15, 0),
        new THREE.Vector3(0, -3.95, 0),
        new THREE.Vector3(5.8, -3.15, 0),
      ];
      for (let i = 0; i < anchors.length; i++) {
        const el = this.labelElements[i];
        if (!el) continue;
        const proj = this.projectToScreen(anchors[i]);
        if (!proj.visible) {
          el.style.opacity = '0';
        } else {
          el.style.opacity = '1';
          el.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
      }
    }
  }

  // ==========================================================================
  // Per-Frame Simulation Updates
  // ==========================================================================

  private stepSolo(dt: number): void {
    const data = this.soloData;
    if (!data || !this.posAttr || !this.pulseAttr) return;

    const t = this.elapsed;
    const posArr = this.posAttr.array as Float32Array;
    const pulseArr = this.pulseAttr.array as Float32Array;

    // 1. Wind sway on fractal branches
    const bPos = (data.branchGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
    const bBase = data.branchBasePos;
    const bCount = bPos.length / 3;
    for (let i = 0; i < bCount; i++) {
      const sw = data.branchSwayWeight[i];
      if (sw > 0.001) {
        const ph = data.branchPhase[i];
        const dx = Math.sin(t * 0.9 + ph + bBase[i * 3 + 1] * 0.35) * sw * 0.95;
        const dz = Math.cos(t * 0.72 + ph * 1.1) * sw * 0.75;
        bPos[i * 3] = bBase[i * 3] + dx;
        bPos[i * 3 + 1] = bBase[i * 3 + 1] + Math.sin(t * 1.2 + ph) * sw * 0.16;
        bPos[i * 3 + 2] = bBase[i * 3 + 2] + dz;
      }
    }
    (data.branchGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    const pulseWave = (t * 0.32) % 1.35 - 0.15;
    data.branchMat.uniforms.uPulseWave.value = pulseWave;
    data.rippleMat.uniforms.uTime.value = t;
    if (this.particleMat) {
      this.particleMat.uniforms.uPulseWave.value = pulseWave;
    }

    // 2. Step particles (canopy sway, sap flow, root sparkles, pollen, story stars)
    for (let i = 0; i < data.count; i++) {
      const k = data.kinds[i];
      const i3 = i * 3;
      if (k === 0 || k === 4 || k === 5) {
        const sw = data.swayWeight[i];
        const ph = data.phases[i];
        const dx = Math.sin(t * 0.9 + ph + data.basePos[i3 + 1] * 0.35) * sw * 0.95;
        const dy = Math.sin(t * 1.2 + ph) * sw * 0.16;
        const dz = Math.cos(t * 0.72 + ph * 1.1) * sw * 0.75;
        posArr[i3] = data.basePos[i3] + dx;
        posArr[i3 + 1] = data.basePos[i3 + 1] + dy;
        posArr[i3 + 2] = data.basePos[i3 + 2] + dz;
      } else if (k === 1) {
        // Sap stream moving smoothly upward along trunk/bough curves
        data.sapOffset[i] = (data.sapOffset[i] + dt * data.sapSpeed[i]) % 1.0;
        const sp = data.sapSplines[data.sapSplineIdx[i]];
        const s = data.sapOffset[i] * (sp.length - 1);
        const s0 = Math.min(sp.length - 2, Math.floor(s));
        const frac = s - s0;
        this.tmpVecA.lerpVectors(sp[s0], sp[s0 + 1], frac);
        posArr[i3] = this.tmpVecA.x;
        posArr[i3 + 1] = this.tmpVecA.y;
        posArr[i3 + 2] = this.tmpVecA.z;
        pulseArr[i] = Math.sin(data.sapOffset[i] * Math.PI) * 0.45;
      } else if (k === 3) {
        // Gently drifting falling pollen motes
        const ph = data.phases[i];
        let y = posArr[i3 + 1] - dt * data.sapSpeed[i];
        if (y < -5.1) y = 5.4;
        posArr[i3] = data.basePos[i3] + Math.sin(t * 0.42 + ph) * 0.45;
        posArr[i3 + 1] = y;
        posArr[i3 + 2] = data.basePos[i3 + 2] + Math.cos(t * 0.36 + ph) * 0.45;
      }
    }

    // 3. Sync livePositions of Story Nodes & Laser Link Line
    let activeAnchor: SoloNodeAnchor | null = null;
    for (const anchor of data.nodeAnchors) {
      const i3 = anchor.particleIndex * 3;
      anchor.livePos.set(posArr[i3], posArr[i3 + 1], posArr[i3 + 2]);
      if (anchor.meta.id === this.hoveredSoloNodeId) {
        activeAnchor = anchor;
      } else if (!activeAnchor && anchor.meta.id === this.selectedSoloNodeId) {
        activeAnchor = anchor;
      }
    }

    if (activeAnchor) {
      data.laserLine.visible = true;
      data.laserMat.uniforms.uOpacity.value += (0.85 - data.laserMat.uniforms.uOpacity.value) * Math.min(1, dt * 8);
      data.laserMat.uniforms.uPulseWave.value = (t * 0.85) % 1.2 - 0.1;

      const heart = new THREE.Vector3(0, -2.55, 0);
      const mid = activeAnchor.livePos.clone().lerp(heart, 0.5);
      mid.x *= 0.45;
      mid.z *= 0.45;
      const curve = new THREE.CatmullRomCurve3([heart, mid, activeAnchor.livePos]);
      const pts = curve.getPoints(23);
      const lAttr = data.laserGeo.attributes.position as THREE.BufferAttribute;
      const lArr = lAttr.array as Float32Array;
      for (let i = 0; i < pts.length; i++) {
        lArr[i * 3] = pts[i].x;
        lArr[i * 3 + 1] = pts[i].y;
        lArr[i * 3 + 2] = pts[i].z;
      }
      lAttr.needsUpdate = true;
    } else {
      data.laserMat.uniforms.uOpacity.value *= Math.max(0, 1 - dt * 8);
      if (data.laserMat.uniforms.uOpacity.value < 0.01) {
        data.laserLine.visible = false;
      }
    }

    this.posAttr.needsUpdate = true;
    this.pulseAttr.needsUpdate = true;
  }

  private stepDuo(): void {
    const data = this.duoData;
    if (!data || !this.posAttr || !this.pulseAttr) return;

    const t = this.elapsed;
    const posArr = this.posAttr.array as Float32Array;
    const pulseArr = this.pulseAttr.array as Float32Array;

    // Smooth binary link-up animation (unlinked = waiting right slot, linked = twin Andromedas pull together!)
    const targetMix = this.duoLinked ? 1.0 : 0.0;
    this.duoLinkMix += (targetMix - this.duoLinkMix) * 0.045;
    const m = this.duoLinkMix;

    const baseSep = THREE.MathUtils.lerp(7.3, 5.15, m);
    const swayY = Math.sin(t * 0.62) * 0.28;
    const swayZ = Math.cos(t * 0.44) * 0.35;
    data.leftCenter.set(-baseSep, swayY + 0.18, swayZ);
    data.rightCenter.set(baseSep, -swayY - 0.12, -swayZ);

    // 1. Alive rotation & counter-precession for both twin Andromeda galaxies
    this.tmpQuatA.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t * 0.28);
    this.tmpQuatA.premultiply(data.leftQuat);
    this.tmpQuatB.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -t * 0.25);
    this.tmpQuatB.premultiply(data.rightQuat);
    data.leftGuideLines.position.copy(data.leftCenter);
    data.rightGuideLines.position.copy(data.rightCenter);
    data.leftGuideLines.quaternion.copy(this.tmpQuatA);
    data.rightGuideLines.quaternion.copy(this.tmpQuatB);
    data.guideMat.uniforms.uOpacity.value = 0.55 + m * 0.4;

    const rightScale = THREE.MathUtils.lerp(0.72 + Math.sin(t * 1.4) * 0.03, 1.0, m);
    data.rightGuideLines.scale.setScalar(rightScale);

    for (let i = 0; i < data.count; i++) {
      const tag = data.galaxyTag[i];
      if (tag === 0) continue;
      const i3 = i * 3;
      this.tmpVecA.set(data.localPos[i3], data.localPos[i3 + 1], data.localPos[i3 + 2]);
      if (tag === -1) {
        this.tmpVecA.applyQuaternion(this.tmpQuatA).add(data.leftCenter);
      } else {
        this.tmpVecA.multiplyScalar(rightScale).applyQuaternion(this.tmpQuatB).add(data.rightCenter);
        pulseArr[i] = m > 0.5 ? pulseArr[i] * 0.94 : -0.35;
      }
      posArr[i3] = this.tmpVecA.x;
      posArr[i3 + 1] = this.tmpVecA.y;
      posArr[i3 + 2] = this.tmpVecA.z;
    }

    // 2. Tidal bridge pulse waves blazing between the two cores once linked
    data.bridgeMat.uniforms.uOpacity.value = 0.14 + m * 0.86;
    data.bridgeMat.uniforms.uPulseWave.value = (t * 0.58) % 1.3 - 0.15;

    for (const p of data.pulses) {
      const fil = data.filaments[p.filamentIndex];
      const cycle = (t * (p.speed * 1.85) + p.phase) % 1.0;
      const span = 0.5 * (0.5 - 0.5 * Math.cos(cycle * Math.PI * 2));
      const u = p.side === 0 ? span : 1.0 - span;
      const fIdx = u * (fil.length - 1);
      const i0 = Math.min(fil.length - 2, Math.floor(fIdx));
      this.tmpVecA.lerpVectors(fil[i0], fil[i0 + 1], fIdx - i0);
      const i3 = p.particleIndex * 3;
      posArr[i3] = this.tmpVecA.x;
      posArr[i3 + 1] = this.tmpVecA.y;
      posArr[i3 + 2] = this.tmpVecA.z;

      const centerGlow = Math.exp(-Math.pow((u - 0.5) * 4.2, 2));
      pulseArr[p.particleIndex] = (0.2 + m * 0.8) * (0.55 + centerGlow * 1.15);
    }

    this.posAttr.needsUpdate = true;
    this.pulseAttr.needsUpdate = true;
  }

  private stepCare(dt: number, rawDt: number): void {
    const data = this.careData;
    if (!data || !this.posAttr || !this.pulseAttr) return;

    const t = this.elapsed;
    const posArr = this.posAttr.array as Float32Array;
    const pulseArr = this.pulseAttr.array as Float32Array;

    // 1. Smoothly animate Consent Gate open/closed aperture (5 Adaptive Disclosure levels)
    const apertureTargets = [0.0, 0.28, 0.54, 0.80, 1.0];
    const targetOpen = apertureTargets[this.careDisclosureLevel] ?? (this.careAccessOpen ? 1.0 : 0.0);
    data.gateOpenMix += (targetOpen - data.gateOpenMix) * Math.min(1, rawDt * 4.2);
    data.impactPulse = Math.max(0, data.impactPulse - rawDt * 2.4);

    // Rotate SOLO geodesic vault cages & orbital shells
    data.soloOuterCage.rotation.y = t * 0.14;
    data.soloOuterCage.rotation.x = Math.sin(t * 0.21) * 0.18;
    data.soloInnerCage.rotation.y = -t * 0.24;
    data.soloInnerCage.rotation.z = t * 0.12;
    for (let r = 0; r < data.soloOrbitRings.length; r++) {
      data.soloOrbitRings[r].rotation.z += dt * (0.16 + r * 0.08);
    }

    // Rotate SOLO nucleus particles inside left vault
    this.tmpQuatA.setFromEuler(new THREE.Euler(t * 0.12, t * 0.19, 0));
    for (let i = 0; i < data.soloCoreIndices.length; i++) {
      const pIdx = data.soloCoreIndices[i];
      this.tmpVecA
        .set(data.soloCoreLocal[i * 3], data.soloCoreLocal[i * 3 + 1], data.soloCoreLocal[i * 3 + 2])
        .applyQuaternion(this.tmpQuatA);
      posArr[pIdx * 3] = -5.8 + this.tmpVecA.x;
      posArr[pIdx * 3 + 1] = this.tmpVecA.y;
      posArr[pIdx * 3 + 2] = this.tmpVecA.z;
    }

    // Rotate CARE octahedron prism & subtle sparse cloud
    data.careOuterPrism.rotation.y = -t * 0.15;
    data.careInnerPrism.rotation.y = t * 0.26;
    data.careInnerPrism.rotation.x = Math.sin(t * 0.3) * 0.14;
    const careMatOuter = data.careOuterPrism.material as THREE.LineBasicMaterial;
    const careMatInner = data.careInnerPrism.material as THREE.LineBasicMaterial;
    careMatOuter.opacity = 0.28 + data.gateOpenMix * 0.32;
    careMatInner.opacity = 0.35 + data.gateOpenMix * 0.42;

    this.tmpQuatB.setFromEuler(new THREE.Euler(0, -t * 0.12, 0));
    for (let i = 0; i < data.careCoreIndices.length; i++) {
      const pIdx = data.careCoreIndices[i];
      this.tmpVecA
        .set(data.careCoreLocal[i * 3], data.careCoreLocal[i * 3 + 1], data.careCoreLocal[i * 3 + 2])
        .applyQuaternion(this.tmpQuatB);
      posArr[pIdx * 3] = 5.8 + this.tmpVecA.x;
      posArr[pIdx * 3 + 1] = this.tmpVecA.y;
      posArr[pIdx * 3 + 2] = this.tmpVecA.z;
    }

    // Animate Center Consent Gate Astrolabe Rings + Articulated Iris Blades
    const ringSpin = 0.15 + data.gateOpenMix * 0.35;
    data.gateOuterRing.rotation.x = t * ringSpin;
    data.gateMidRing.rotation.x = -t * ringSpin * 1.45;
    (data.gateInnerRing.material as THREE.LineBasicMaterial).opacity = 0.48 + data.gateOpenMix * 0.45;

    const bladeCount = data.irisBlades.length;
    for (let b = 0; b < bladeCount; b++) {
      const blade = data.irisBlades[b];
      const baseAngle = (b / bladeCount) * Math.PI * 2 + t * 0.08;
      const rad = 1.66 + data.gateOpenMix * 0.22;
      blade.position.y = Math.cos(baseAngle) * rad;
      blade.position.z = Math.sin(baseAngle) * rad;
      // Rotate each iris blade cleanly around its pivot to open the portal aperture
      blade.rotation.x = baseAngle + data.gateOpenMix * 0.72;
      (blade.material as THREE.LineBasicMaterial).opacity = 0.62 - data.gateOpenMix * 0.22;
    }

    data.shieldMat.uniforms.uTime.value = t;
    data.shieldMat.uniforms.uOpenAmount.value = data.gateOpenMix;
    data.shieldMat.uniforms.uImpactPulse.value = data.impactPulse;

    data.tunnelMat.uniforms.uOpacity.value = 0.22 + data.gateOpenMix * 0.72;
    data.tunnelMat.uniforms.uPulseWave.value = (t * 0.48) % 1.3 - 0.15;
    data.floorMat.uniforms.uPulseWave.value = (t * 0.22) % 1.4 - 0.2;

    // 2. Step 240 Data Packets (Bounce back when locked, selective stream scales by disclosure level)
    const levelPassFractions = [0.0, 0.22, 0.48, 0.78, 1.0];
    const passFraction = levelPassFractions[this.careDisclosureLevel] ?? 0;
    const gateUnlocked = data.gateOpenMix >= 0.18 && passFraction > 0;
    for (let pktIdx = 0; pktIdx < data.packets.length; pktIdx++) {
      const pkt = data.packets[pktIdx];
      const i3 = pkt.particleIndex * 3;
      const hashFrac = ((pktIdx * 37) % 100) / 100;
      const willCross = gateUnlocked && (this.careDisclosureLevel === 4 || (pkt.permitted && hashFrac < passFraction));

      if (willCross) {
        pkt.bouncing = false;
        pkt.progress = (pkt.progress + dt * pkt.speed) % 1.0;
        const p = pkt.progress;
        // Smooth trajectory from SOLO (-5.8) -> through GATE (0) -> into CARE (+5.8)
        const x = THREE.MathUtils.lerp(-5.4, 5.8, p);
        const envelope = Math.sin(p * Math.PI);
        const squeeze = 1.0 - Math.exp(-Math.pow(x * 0.7, 2)) * 0.62;
        const ang = pkt.laneAngle + p * 3.2;
        const rad = pkt.laneRadius * envelope * squeeze;
        posArr[i3] = x;
        posArr[i3 + 1] = Math.cos(ang) * rad;
        posArr[i3 + 2] = Math.sin(ang) * rad;
        // Subtle glow peak as packet passes through the open portal
        pulseArr[pkt.particleIndex] = Math.exp(-Math.pow(x * 0.85, 2)) * 0.95;
      } else {
        // Locked (or private non-selected packet): travel toward barrier (-0.35), spark, curve back into SOLO
        pkt.progress = (pkt.progress + dt * (pkt.speed * 1.15)) % 1.0;
        const p = pkt.progress;
        if (p < 0.5) {
          // Outbound from SOLO (-5.6) toward barrier (-0.36)
          const u = p * 2.0;
          const easeU = 1.0 - Math.pow(1.0 - u, 1.5);
          const x = THREE.MathUtils.lerp(-5.6, -0.36, easeU);
          const ang = pkt.laneAngle + u * 1.1;
          const rad = pkt.laneRadius * (0.45 + 0.55 * Math.sin(u * Math.PI));
          posArr[i3] = x;
          posArr[i3 + 1] = Math.cos(ang) * rad;
          posArr[i3 + 2] = Math.sin(ang) * rad;
          const nearShield = Math.exp(-Math.pow((u - 0.96) * 14.0, 2));
          pulseArr[pkt.particleIndex] = nearShield * 1.35;
          if (u > 0.94 && !gateUnlocked) {
            data.impactPulse = Math.min(1.0, data.impactPulse + dt * 1.4);
          }
        } else {
          // Deflected smooth arc returning safely back into SOLO (-0.36 -> -5.8)
          const u = (p - 0.5) * 2.0;
          const x = THREE.MathUtils.lerp(-0.36, -5.8, cubicEase(u));
          const flare = Math.sin(u * Math.PI) * (0.95 + pkt.laneRadius * 0.8);
          const ang = pkt.laneAngle + 1.1 + u * 2.1;
          posArr[i3] = x;
          posArr[i3 + 1] = Math.cos(ang) * (pkt.laneRadius * 0.5 + flare);
          posArr[i3 + 2] = Math.sin(ang) * (pkt.laneRadius * 0.5 + flare);
          pulseArr[pkt.particleIndex] = Math.exp(-Math.pow(u * 6.0, 2)) * 1.1;
        }
      }
    }

    this.posAttr.needsUpdate = true;
    this.pulseAttr.needsUpdate = true;
  }

  // ==========================================================================
  // Pointer Picking & Camera Fly-To
  // ==========================================================================

  private handlePointerMove(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    if (this.userDragging) return;

    if (this.mode === 'solo' && this.soloData) {
      const hit = this.pickSoloAnchor(e.clientX - rect.left, e.clientY - rect.top);
      const nextId = hit?.meta.id ?? null;
      if (nextId !== this.hoveredSoloNodeId) {
        this.hoveredSoloNodeId = nextId;
        this.syncSoloSelectionUniforms();
        this.callbacks.onHoverSoloNode?.(hit?.meta ?? null);
      }
      this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    } else if (this.mode === 'duo' && this.duoData) {
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(
        this.duoData.hitSpheres.map((h) => h.mesh),
        false
      );
      this.renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    } else {
      this.renderer.domElement.style.cursor = 'grab';
    }
  }

  private handlePointerLeave(): void {
    this.renderer.domElement.style.cursor = 'grab';
    if (this.hoveredSoloNodeId !== null) {
      this.hoveredSoloNodeId = null;
      this.syncSoloSelectionUniforms();
      this.callbacks.onHoverSoloNode?.(null);
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.renderer.domElement.style.cursor = 'grabbing';
  }

  private handlePointerUp(e: PointerEvent): void {
    this.renderer.domElement.style.cursor = 'grab';
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 6) return; // Dragged, not clicked

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    if (this.mode === 'solo' && this.soloData) {
      const hit = this.pickSoloAnchor(e.clientX - rect.left, e.clientY - rect.top);
      if (hit) {
        this.selectedSoloNodeId = hit.meta.id;
        this.syncSoloSelectionUniforms();
        this.callbacks.onSelectSoloNode?.(hit.meta.id);
      }
    } else if (this.mode === 'duo' && this.duoData) {
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      for (const item of this.duoData.hitSpheres) {
        if (this.raycaster.intersectObject(item.mesh, false).length > 0) {
          this.focusZone(item.zone);
          this.callbacks.onSelectZone?.(item.zone);
          break;
        }
      }
    }
  }

  private pickSoloAnchor(localX: number, localY: number): SoloNodeAnchor | null {
    if (!this.soloData) return null;
    let best: SoloNodeAnchor | null = null;
    let bestDist = 28; // 28px pick threshold
    for (const anchor of this.soloData.nodeAnchors) {
      const proj = this.projectToScreen(anchor.livePos);
      if (!proj.visible) continue;
      const d = Math.hypot(proj.x - localX, proj.y - localY);
      if (d < bestDist) {
        bestDist = d;
        best = anchor;
      }
    }
    return best;
  }

  private startFlyTo(pos: THREE.Vector3, target: THREE.Vector3, duration: number): void {
    this.flyFromPos.copy(this.camera.position);
    this.flyToPos.copy(pos);
    this.flyFromTarget.copy(this.controls.target);
    this.flyToTarget.copy(target);
    this.flyT = 0;
    this.flyDuration = Math.max(0.25, duration);
    this.flyActive = true;
  }

  // ==========================================================================
  // Resize, Loop & Disposal
  // ==========================================================================

  private handleResize(): void {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (w === this.viewportW && h === this.viewportH) return;

    this.viewportW = w;
    this.viewportH = h;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const aspect = w / Math.max(1, h);
    const scale = aspect < 1.25 ? Math.min(2.15, 1.38 / Math.max(0.55, aspect)) : 1.0;
    const preset = MODE_PRESETS[this.mode];
    this.controls.maxDistance = preset.maxDist * scale;
    this.camera.position.set(preset.pos[0], preset.pos[1] * (scale > 1 ? 1.15 : 1), preset.pos[2] * scale);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
    if (this.particleMat) {
      this.particleMat.uniforms.uPixelRatio.value = pixelRatio;
    }
  }

  private readonly loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
    if (this.contextLost) return;

    const rawDt = Math.max(0.001, Math.min(0.05, (now - this.lastTs) / 1000));
    this.lastTs = now;

    const dt = this.paused || this.reducedMotion ? 0 : rawDt;
    this.elapsed += dt;

    if (this.flyActive) {
      this.flyT = Math.min(1, this.flyT + rawDt / this.flyDuration);
      const ease = cubicEase(this.flyT);
      this.camera.position.lerpVectors(this.flyFromPos, this.flyToPos, ease);
      this.controls.target.lerpVectors(this.flyFromTarget, this.flyToTarget, ease);
      if (this.flyT >= 1) this.flyActive = false;
    }

    this.controls.autoRotate =
      !this.paused && !this.reducedMotion && !this.flyActive && !this.userDragging;
    this.controls.update();

    if (this.mode === 'solo') {
      this.stepSolo(dt);
    } else if (this.mode === 'duo') {
      this.stepDuo();
    } else {
      this.stepCare(dt, rawDt);
    }

    if (this.particleMat) {
      this.particleMat.uniforms.uTime.value = this.elapsed;
      this.particleMat.uniforms.uFocalDist.value = this.camera.position.distanceTo(this.controls.target);
    }

    this.composer.render();
    this.updateDomLabels();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    this.unsubHud?.();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMoveBound);
    dom.removeEventListener('pointerleave', this.onPointerLeaveBound);
    dom.removeEventListener('pointerdown', this.onPointerDownBound);
    dom.removeEventListener('pointerup', this.onPointerUpBound);
    dom.removeEventListener('webglcontextlost', this.onContextLostBound);
    dom.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.controls.removeEventListener('start', this.onControlStartBound);
    this.controls.removeEventListener('end', this.onControlEndBound);
    this.controls.dispose();

    this.clearActiveScene();
    this.bloomPass.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
    this.renderer.dispose();

    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
