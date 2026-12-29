import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { getHudConfig, subscribeHudConfig } from './hudStore';
import { resolveThemePalette, type StudioHudConfig } from './types';

export type HumanLayerId = 'person' | 'situation' | 'state' | 'time';

const LAYER_TO_CODE: Record<HumanLayerId, number> = {
  person: 0,
  situation: 1,
  state: 2,
  time: 3,
};

const CODE_TO_LAYER: HumanLayerId[] = ['person', 'situation', 'state', 'time'];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// ---------------------------------------------------------------------------
// Dedicated inline GLSL shaders for razor-sharp monochrome particle sculpture
// ---------------------------------------------------------------------------

const HOLOGRAM_POINT_VERTEX = /* glsl */ `
attribute vec3 aNormal;
attribute float aSize;
attribute float aAlpha;
attribute float aPhase;
attribute float aColorMix;
attribute float aLayer;
attribute float aKind;

uniform float uTime;
uniform float uPixelRatio;
uniform float uMotionScale;
uniform vec4 uLayerWeights;

varying float vAlpha;
varying float vColorMix;
varying float vFresnel;
varying float vKind;
varying float vFogDepth;
varying float vPhase;

float getLayerWeight(float layerId) {
  if (layerId < -0.5) return 0.96;
  if (layerId < 0.5) return uLayerWeights.x;
  if (layerId < 1.5) return uLayerWeights.y;
  if (layerId < 2.5) return uLayerWeights.z;
  return uLayerWeights.w;
}

void main() {
  vec3 pos = position;
  float lw = getLayerWeight(aLayer);

  // Subtle organic breathing on body & person/state layers
  if (uMotionScale > 0.001) {
    if (aLayer < -0.5) {
      float chestZone = smoothstep(0.35, 1.18, pos.y) * (1.0 - smoothstep(1.38, 1.65, pos.y));
      float breath = sin(uTime * 1.15) * 0.011 * chestZone * uMotionScale;
      pos += aNormal * breath;
      pos.y += sin(uTime * 1.15 - 0.5) * 0.006 * smoothstep(-1.2, 2.2, pos.y) * uMotionScale;
    } else if (aKind > 3.5 && aKind < 4.5) {
      // Undulating time terrain wave beneath the feet
      float r = length(pos.xz);
      float fade = smoothstep(0.55, 1.45, r) * (1.0 - smoothstep(3.4, 5.5, r));
      float w1 = sin(pos.x * 1.15 + uTime * 0.65) * cos(pos.z * 0.95 - uTime * 0.48);
      float w2 = 0.45 * sin(r * 1.85 - uTime * 0.85);
      pos.y += (w1 + w2) * 0.115 * fade * uMotionScale;
    } else if (aKind > 2.5 && aKind < 3.5) {
      // Harmonic state ribbon oscillation
      float angle = atan(pos.z, pos.x);
      float osc = sin(angle * 3.0 - uTime * 1.35 + aPhase * 6.28318) * 0.032 * uMotionScale;
      pos.y += osc;
      pos.xz *= 1.0 + cos(uTime * 0.95 + aPhase * 6.28318) * 0.025 * uMotionScale;
    }
  }

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  float dist = max(0.5, -mvPos.z);
  vFogDepth = dist;

  // Rim / Fresnel calculation for crisp 360-degree anatomical silhouette
  vec3 viewNormal = normalize(normalMatrix * aNormal);
  vec3 viewDir = normalize(-mvPos.xyz);
  float ndotv = abs(dot(viewNormal, viewDir));
  float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 1.65);
  vFresnel = aLayer < -0.5 ? fresnel : 0.35;

  // Subtle cardiac double-pulse for cardiac core (aKind == 1)
  float heartBoost = 1.0;
  if (aKind > 0.5 && aKind < 1.5) {
    float cyc = fract(uTime * 0.92);
    float lub = exp(-pow((cyc - 0.18) * 14.0, 2.0));
    float dub = exp(-pow((cyc - 0.34) * 12.0, 2.0)) * 0.72;
    heartBoost = 1.0 + (lub + dub) * 0.42 * uMotionScale;
  }

  float twinkle = 0.86 + 0.14 * sin(uTime * (1.1 + aPhase * 1.9) + aPhase * 6.28318) * uMotionScale;
  float rimGain = aLayer < -0.5 ? (0.76 + fresnel * 1.18) : 1.0;
  float focusScale = aLayer < -0.5 ? 1.0 : mix(0.72, 1.12, lw);

  float pointPx = aSize * focusScale * heartBoost * (245.0 / dist) * uPixelRatio;
  gl_PointSize = clamp(pointPx, 1.05, 22.0);

  vAlpha = aAlpha * lw * rimGain * twinkle * heartBoost;
  vColorMix = aColorMix;
  vKind = aKind;
  vPhase = aPhase;

  gl_Position = projectionMatrix * mvPos;
}
`;

const HOLOGRAM_POINT_FRAGMENT = /* glsl */ `
uniform vec3 uColorCore;
uniform vec3 uColorPrimary;
uniform vec3 uColorSecondary;
uniform vec3 uColorAccent;
uniform vec3 uColorFrost;
uniform float uFogDensity;

varying float vAlpha;
varying float vColorMix;
varying float vFresnel;
varying float vKind;
varying float vFogDepth;
varying float vPhase;

void main() {
  if (vAlpha <= 0.005) discard;

  vec2 uv = gl_PointCoord - vec2(0.5);
  float d2 = dot(uv, uv);
  if (d2 > 0.25) discard;

  // Tight crystalline micro-grain profile — sharp center, zero muddy fog blob
  float core = exp(-d2 * 26.0);
  float halo = exp(-d2 * 7.5) * 0.28;
  float shape = core + halo;

  vec3 baseCol = mix(uColorSecondary, uColorPrimary, clamp(vColorMix, 0.0, 1.0));
  vec3 rimCol = mix(baseCol, uColorFrost, clamp(vFresnel * 0.72, 0.0, 0.85));

  // Highlight accents for synapses, cardiac crystal, and orbiting star nodes
  if (vKind > 0.5 && vKind < 2.5) {
    rimCol = mix(uColorAccent, uColorCore, core * 0.75);
  } else if (vKind > 4.5) {
    rimCol = mix(uColorPrimary, uColorCore, core * 0.85);
  }

  // Distance fog fade so terrain edges dissolve smoothly into obsidian black
  float fogFactor = exp(-pow(vFogDepth * uFogDensity, 2.0));
  float alpha = clamp(vAlpha * shape * fogFactor, 0.0, 0.92);

  // Strictly bounded HDR brightness to prevent blown-out white blobs
  vec3 col = rimCol * (0.72 + core * 0.42 + vFresnel * 0.22);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

const HOLOGRAM_LINE_VERTEX = /* glsl */ `
attribute float aAlpha;
attribute float aColorMix;
attribute float aLayer;

uniform vec4 uLayerWeights;
varying float vAlpha;
varying float vColorMix;
varying float vFogDepth;

float getLayerWeight(float layerId) {
  if (layerId < -0.5) return 0.95;
  if (layerId < 0.5) return uLayerWeights.x;
  if (layerId < 1.5) return uLayerWeights.y;
  if (layerId < 2.5) return uLayerWeights.z;
  return uLayerWeights.w;
}

void main() {
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vFogDepth = max(0.5, -mvPos.z);
  vAlpha = aAlpha * getLayerWeight(aLayer);
  vColorMix = aColorMix;
  gl_Position = projectionMatrix * mvPos;
}
`;

const HOLOGRAM_LINE_FRAGMENT = /* glsl */ `
uniform vec3 uColorCore;
uniform vec3 uColorPrimary;
uniform vec3 uColorSecondary;
uniform vec3 uColorAccent;
uniform float uFogDensity;

varying float vAlpha;
varying float vColorMix;
varying float vFogDepth;

void main() {
  if (vAlpha <= 0.003) discard;
  vec3 col = mix(uColorSecondary, uColorPrimary, clamp(vColorMix, 0.0, 1.0));
  if (vColorMix > 0.85) {
    col = mix(col, uColorAccent, (vColorMix - 0.85) * 4.0);
  }
  float fogFactor = exp(-pow(vFogDepth * uFogDensity, 2.0));
  float a = clamp(vAlpha * fogFactor, 0.0, 0.85);
  gl_FragColor = vec4(col * a, a);
}
`;

// ---------------------------------------------------------------------------
// Anatomical Volumetric Geometry & 4-Layer Builder
// ---------------------------------------------------------------------------

interface PulseTracer {
  curve: THREE.CatmullRomCurve3;
  offset: number;
  speed: number;
}

interface OrbitStarLink {
  starLocal: THREE.Vector3;
  bodyAnchor: THREE.Vector3;
  ringGroupIndex: number;
}

interface BodyHologramData {
  positions: Float32Array;
  normals: Float32Array;
  sizes: Float32Array;
  alphas: Float32Array;
  phases: Float32Array;
  colorMix: Float32Array;
  layerIds: Float32Array;
  kinds: Float32Array;
  count: number;

  edgePositions: Float32Array;
  edgeAlphas: Float32Array;
  edgeColorMix: Float32Array;
  edgeLayerIds: Float32Array;
  edgeVertexCount: number;

  impulseCurves: PulseTracer[];

  // Dedicated dynamic groups for situation armillary & time astrolabe sweep
  situationRingData: Array<{
    tiltX: number;
    tiltZ: number;
    rotYSpeed: number;
    positions: Float32Array;
    alphas: Float32Array;
    colorMix: Float32Array;
    starNodes: Array<{ pos: THREE.Vector3; anchor: THREE.Vector3 }>;
  }>;
  orbitLinks: OrbitStarLink[];
  timeSweepRadius: number;
}

interface TorsoProfile {
  y: number;
  rx: number;
  rzFront: number;
  rzBack: number;
  zCenter: number;
}

const TORSO_PROFILE: TorsoProfile[] = [
  { y: -0.14, rx: 0.405, rzFront: 0.235, rzBack: 0.265, zCenter: -0.020 }, // Lower pelvis / gluteal fold
  { y: 0.06,  rx: 0.415, rzFront: 0.255, rzBack: 0.255, zCenter: -0.012 }, // Hip / trochanter
  { y: 0.28,  rx: 0.375, rzFront: 0.240, rzBack: 0.215, zCenter: 0.015 },  // Iliac crest
  { y: 0.50,  rx: 0.335, rzFront: 0.220, rzBack: 0.195, zCenter: 0.028 },  // Waist (lumbar lordosis)
  { y: 0.76,  rx: 0.388, rzFront: 0.250, rzBack: 0.225, zCenter: 0.018 },  // Lower ribcage / solar plexus
  { y: 1.04,  rx: 0.465, rzFront: 0.285, rzBack: 0.265, zCenter: -0.010 }, // Mid chest / pectorals / scapula
  { y: 1.32,  rx: 0.495, rzFront: 0.258, rzBack: 0.248, zCenter: -0.022 }, // Upper chest / lat taper
  { y: 1.50,  rx: 0.415, rzFront: 0.175, rzBack: 0.195, zCenter: -0.020 }, // Clavicle / shoulder line
  { y: 1.58,  rx: 0.205, rzFront: 0.155, rzBack: 0.165, zCenter: -0.012 }, // Neck base
  { y: 1.72,  rx: 0.135, rzFront: 0.138, rzBack: 0.138, zCenter: 0.004 },  // Mid neck
  { y: 1.84,  rx: 0.145, rzFront: 0.145, rzBack: 0.140, zCenter: 0.018 },  // Upper neck / submental
];

function sampleTorsoAtY(y: number): TorsoProfile {
  if (y <= TORSO_PROFILE[0].y) return TORSO_PROFILE[0];
  const last = TORSO_PROFILE[TORSO_PROFILE.length - 1];
  if (y >= last.y) return last;

  let i = 0;
  while (i < TORSO_PROFILE.length - 2 && y > TORSO_PROFILE[i + 1].y) i++;
  const p0 = TORSO_PROFILE[Math.max(0, i - 1)];
  const p1 = TORSO_PROFILE[i];
  const p2 = TORSO_PROFILE[i + 1];
  const p3 = TORSO_PROFILE[Math.min(TORSO_PROFILE.length - 1, i + 2)];
  const t = clamp((y - p1.y) / Math.max(0.0001, p2.y - p1.y), 0, 1);

  const catmull = (v0: number, v1: number, v2: number, v3: number) => {
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      0.5 *
      (2 * v1 +
        (-v0 + v2) * t +
        (2 * v0 - 5 * v1 + 4 * v2 - v3) * t2 +
        (-v0 + 3 * v1 - 3 * v2 + v3) * t3)
    );
  };

  return {
    y,
    rx: catmull(p0.rx, p1.rx, p2.rx, p3.rx),
    rzFront: catmull(p0.rzFront, p1.rzFront, p2.rzFront, p3.rzFront),
    rzBack: catmull(p0.rzBack, p1.rzBack, p2.rzBack, p3.rzBack),
    zCenter: catmull(p0.zCenter, p1.zCenter, p2.zCenter, p3.zCenter),
  };
}

function buildHumanHologram(): BodyHologramData {
  const rng = mulberry32(84217);

  const pPos: number[] = [];
  const pNorm: number[] = [];
  const pSize: number[] = [];
  const pAlpha: number[] = [];
  const pPhase: number[] = [];
  const pMix: number[] = [];
  const pLayer: number[] = [];
  const pKind: number[] = [];

  const ePos: number[] = [];
  const eAlpha: number[] = [];
  const eMix: number[] = [];
  const eLayer: number[] = [];

  // layerId: -1 for base body, 0..3 for person/situation/state/time
  // kind: 0=body dust, 1=cardiac crystal, 2=synapse/star, 3=state ribbon, 4=time terrain, 5=nerve pulse
  const pushPt = (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    size: number,
    alpha: number,
    mix: number,
    layerCode: number,
    kind = 0
  ) => {
    const nLen = Math.hypot(nx, ny, nz) || 1;
    pPos.push(x, y, z);
    pNorm.push(nx / nLen, ny / nLen, nz / nLen);
    pSize.push(size);
    pAlpha.push(alpha);
    pPhase.push(rng());
    pMix.push(mix);
    pLayer.push(layerCode);
    pKind.push(kind);
  };

  const pushSeg = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    alpha: number,
    mix: number,
    layerCode: number
  ) => {
    ePos.push(ax, ay, az, bx, by, bz);
    eAlpha.push(alpha, alpha);
    eMix.push(mix, mix);
    eLayer.push(layerCode, layerCode);
  };

  const pushCurveFilament = (
    pts: THREE.Vector3[],
    alpha: number,
    mix: number,
    layerCode: number
  ) => {
    for (let i = 0; i < pts.length - 1; i++) {
      pushSeg(
        pts[i].x, pts[i].y, pts[i].z,
        pts[i + 1].x, pts[i + 1].y, pts[i + 1].z,
        alpha, mix, layerCode
      );
    }
  };

  // -------------------------------------------------------------------------
  // 1. SCULPTED HEAD, FACE & CRANIUM (~2,200 micro-particles)
  // Head center around (0, 2.13, 0.015), crown at +2.45, chin at +1.83
  // -------------------------------------------------------------------------
  const headCenterY = 2.14;
  const headCount = 2200;
  for (let i = 0; i < headCount; i++) {
    // Stratified Fibonacci-like spherical sampling + jitter for even coverage
    const u = (i + rng()) / headCount;
    const phi = Math.acos(1 - 2 * u); // 0 (crown) .. PI (base)
    const theta = rng() * Math.PI * 2; // 0 = +X, PI/2 = +Z (face), 3PI/2 = -Z (occiput)

    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    let rx = 0.215;
    let ry = 0.305;
    let rz = 0.258;

    // Taper jaw smoothly below cheekbone level
    const lowerFace = smoothstep(0.0, -0.82, cosP);
    rx *= 1.0 - lowerFace * 0.42;
    rz *= 1.0 - lowerFace * 0.28;

    // Occiput fullness at back of skull
    if (sinT < 0) {
      rz += 0.025 * (-sinT) * smoothstep(-0.2, 0.5, cosP);
    }

    let x = rx * sinP * cosT;
    let y = headCenterY + ry * cosP;
    let z = 0.012 + rz * sinP * sinT;

    // Subtle anatomical facial mask features on front (+Z)
    if (sinT > 0.22) {
      const frontWeight = smoothstep(0.22, 0.85, sinT);
      // Brow ridge (y ~ 2.19)
      const brow = Math.exp(-Math.pow((y - 2.19) / 0.032, 2)) * (1.0 - smoothstep(0.08, 0.17, Math.abs(x)));
      z += brow * 0.024 * frontWeight;

      // Recessed eye sockets (subtle hollow, NO bright blobs)
      const eyeL = Math.exp(-Math.pow((x - 0.072) / 0.038, 2) - Math.pow((y - 2.115) / 0.026, 2));
      const eyeR = Math.exp(-Math.pow((x + 0.072) / 0.038, 2) - Math.pow((y - 2.115) / 0.026, 2));
      z -= (eyeL + eyeR) * 0.026 * frontWeight;

      // Nose bridge & tip
      const noseBridge =
        Math.exp(-Math.pow(x / 0.022, 2)) *
        smoothstep(2.15, 2.09, y) *
        smoothstep(1.96, 2.01, y);
      const noseTip = Math.exp(-Math.pow(x / 0.025, 2) - Math.pow((y - 2.015) / 0.022, 2));
      z += (noseBridge * 0.032 + noseTip * 0.028) * frontWeight;

      // Cheekbones (zygomatic arch)
      const cheekL = Math.exp(-Math.pow((x - 0.115) / 0.045, 2) - Math.pow((y - 2.04) / 0.04, 2));
      const cheekR = Math.exp(-Math.pow((x + 0.115) / 0.045, 2) - Math.pow((y - 2.04) / 0.04, 2));
      z += (cheekL + cheekR) * 0.020 * frontWeight;

      // Lips & chin prominence
      const lips = Math.exp(-Math.pow(x / 0.048, 2) - Math.pow((y - 1.93) / 0.018, 2));
      const chin = Math.exp(-Math.pow(x / 0.042, 2) - Math.pow((y - 1.855) / 0.028, 2));
      z += (lips * 0.016 + chin * 0.028) * frontWeight;
    }

    // Subtle ear contours
    const earMask =
      Math.exp(-Math.pow((Math.abs(x) - 0.205) / 0.022, 2) - Math.pow((y - 2.06) / 0.055, 2)) *
      Math.exp(-Math.pow((z - 0.0) / 0.035, 2));
    x += Math.sign(x) * earMask * 0.018;

    // 78% surface shell, 22% subtle inner volume
    const shellScale = rng() < 0.78 ? lerp(0.985, 1.012, rng()) : lerp(0.84, 0.97, rng());
    x *= shellScale;
    z = 0.012 + (z - 0.012) * shellScale;
    y = headCenterY + (y - headCenterY) * shellScale;
    y = Math.min(2.45, y);

    const nx = x;
    const ny = (y - headCenterY) * 0.85;
    const nz = z - 0.012;

    const isSilhouetteEdge = Math.abs(sinT) < 0.45 || y > 2.38;
    const size = lerp(0.074, 0.112, rng());
    const alpha = (isSilhouetteEdge ? 0.34 : 0.22) * (0.76 + rng() * 0.32);
    pushPt(x, y, z, nx, ny, nz, size, alpha, lerp(0.45, 0.9, rng()), -1.0);
  }

  // -------------------------------------------------------------------------
  // 2. SCULPTED TORSO, NECK & PELVIS (~5,400 micro-particles)
  // -------------------------------------------------------------------------
  const torsoCount = 5400;
  for (let i = 0; i < torsoCount; i++) {
    const u = rng();
    const y = lerp(-0.14, 1.84, u);
    const prof = sampleTorsoAtY(y);
    const theta = rng() * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    let rX = prof.rx;
    let rZ = sinT >= 0 ? prof.rzFront : prof.rzBack;

    // Anatomical contour harmonics
    if (sinT >= 0) {
      // Pectoral fullness + central sternal groove (y = 0.95..1.38)
      const pecZone = smoothstep(0.86, 1.08, y) * (1.0 - smoothstep(1.32, 1.48, y));
      const sternumNotch = Math.exp(-Math.pow(cosT / 0.16, 2));
      const pecMound = Math.exp(-Math.pow((Math.abs(cosT) - 0.48) / 0.34, 2));
      rZ += (pecMound * 0.032 - sternumNotch * 0.022) * pecZone;

      // Abdominal & linea alba subtle contour (y = 0.25..0.84)
      const absZone = smoothstep(0.22, 0.42, y) * (1.0 - smoothstep(0.75, 0.90, y));
      rZ -= Math.exp(-Math.pow(cosT / 0.12, 2)) * 0.012 * absZone;
    } else {
      // Dorsal spinal furrow along the entire back + scapular fullness
      const spineGroove = Math.exp(-Math.pow(cosT / 0.15, 2));
      const backZone = smoothstep(0.08, 0.35, y) * (1.0 - smoothstep(1.42, 1.56, y));
      rZ -= spineGroove * 0.028 * backZone;

      const scapZone = smoothstep(0.95, 1.15, y) * (1.0 - smoothstep(1.38, 1.52, y));
      const scapMound = Math.exp(-Math.pow((Math.abs(cosT) - 0.46) / 0.28, 2));
      rZ += scapMound * 0.024 * scapZone;

      // Gluteal cleft & bilateral curve (y = -0.14..0.16)
      const gluteZone = 1.0 - smoothstep(0.06, 0.24, y);
      const gluteMound = Math.exp(-Math.pow((Math.abs(cosT) - 0.45) / 0.34, 2));
      rZ += (gluteMound * 0.038 - spineGroove * 0.036) * gluteZone;
    }

    // Trapezius slope from neck to shoulders
    if (y > 1.44 && y < 1.76) {
      const trapSpan = smoothstep(1.76, 1.50, y) * Math.pow(Math.abs(cosT), 1.4);
      rX += trapSpan * 0.06;
    }

    // 76% crisp outer shell, 24% inner volumetric fill
    const shell = rng() < 0.76 ? lerp(0.985, 1.012, rng()) : lerp(0.76, 0.96, rng());
    const x = rX * cosT * shell;
    const z = prof.zCenter + rZ * sinT * shell;

    const nx = cosT / Math.max(0.08, rX);
    const nz = sinT / Math.max(0.08, rZ);
    const ny = 0.08 * (y > 1.48 ? 1 : -0.2);

    const size = lerp(0.095, 0.148, rng());
    const alpha = lerp(0.32, 0.54, rng()) * (shell > 0.97 ? 1.0 : 0.65);
    pushPt(x, y, z, nx, ny, nz, size, alpha, lerp(0.28, 0.88, rng()), -1.0);
  }

  // -------------------------------------------------------------------------
  // 3. SCULPTED ARMS & ARTICULATED HANDS (~2,600 micro-particles, both sides)
  // -------------------------------------------------------------------------
  for (const side of [-1, 1] as const) {
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.49, 1.42, -0.020), // Shoulder socket
      new THREE.Vector3(side * 0.61, 1.30, -0.015), // Deltoid cap
      new THREE.Vector3(side * 0.67, 1.02, -0.032), // Bicep / Tricep
      new THREE.Vector3(side * 0.72, 0.70, -0.058), // Elbow
      new THREE.Vector3(side * 0.76, 0.42, -0.005), // Upper forearm
      new THREE.Vector3(side * 0.80, 0.08,  0.058), // Wrist
    ]);

    const armCount = 1080;
    const tmpPt = new THREE.Vector3();
    const tmpTan = new THREE.Vector3();
    const worldForward = new THREE.Vector3(0, 0, 1);
    const binorm = new THREE.Vector3();
    const normVec = new THREE.Vector3();

    for (let i = 0; i < armCount; i++) {
      const t = rng();
      armCurve.getPoint(t, tmpPt);
      armCurve.getTangent(t, tmpTan);

      normVec.crossVectors(worldForward, tmpTan).normalize();
      binorm.crossVectors(tmpTan, normVec).normalize();

      // Anatomical radius profile: deltoid -> bicep -> elbow pinch -> forearm bulge -> wrist
      let rx = 0.105;
      let rz = 0.105;
      if (t < 0.22) {
        const k = t / 0.22;
        rx = lerp(0.145, 0.122, k);
        rz = lerp(0.142, 0.125, k);
      } else if (t < 0.56) {
        const k = (t - 0.22) / 0.34;
        rx = lerp(0.122, 0.086, k);
        rz = lerp(0.125, 0.092, k);
      } else if (t < 0.74) {
        const k = (t - 0.56) / 0.18;
        rx = lerp(0.086, 0.096, k);
        rz = lerp(0.092, 0.102, k);
      } else {
        const k = (t - 0.74) / 0.26;
        rx = lerp(0.096, 0.050, k);
        rz = lerp(0.102, 0.072, k);
      }

      const theta = rng() * Math.PI * 2;
      const shell = rng() < 0.78 ? lerp(0.985, 1.014, rng()) : lerp(0.74, 0.96, rng());
      const cx = Math.cos(theta) * rx * shell;
      const cz = Math.sin(theta) * rz * shell;

      const px = tmpPt.x + normVec.x * cx + binorm.x * cz;
      const py = tmpPt.y + normVec.y * cx + binorm.y * cz;
      const pz = tmpPt.z + normVec.z * cx + binorm.z * cz;

      const nx = normVec.x * Math.cos(theta) + binorm.x * Math.sin(theta);
      const ny = normVec.y * Math.cos(theta) + binorm.y * Math.sin(theta);
      const nz = normVec.z * Math.cos(theta) + binorm.z * Math.sin(theta);

      pushPt(px, py, pz, nx, ny, nz, lerp(0.09, 0.135, rng()), lerp(0.32, 0.52, rng()), lerp(0.3, 0.85, rng()), -1.0);
    }

    // Palm & 5 Relaxed Articulated Fingers (~220 particles per hand)
    const wrist = new THREE.Vector3(side * 0.80, 0.08, 0.058);
    for (let i = 0; i < 115; i++) {
      const u = rng();
      const v = rng() * 2 - 1;
      const w = rng() * 2 - 1;
      const px = wrist.x + side * lerp(0.005, 0.025, u) + w * 0.024 * (1 - u * 0.2);
      const py = wrist.y - u * 0.185;
      const pz = wrist.z + u * 0.028 + v * lerp(0.068, 0.058, u);
      pushPt(px, py, pz, side * Math.sign(w || 1), -0.1, v, lerp(0.082, 0.115, rng()), lerp(0.36, 0.56, rng()), 0.65, -1.0);
    }

    const fingerSpecs = [
      { zOff:  0.072, len: 0.13, curlX: -0.05, curlZ:  0.045, yStart: -0.08 }, // Thumb
      { zOff:  0.046, len: 0.18, curlX: -0.04, curlZ:  0.014, yStart: -0.175 }, // Index
      { zOff:  0.016, len: 0.20, curlX: -0.045, curlZ: 0.005, yStart: -0.18 }, // Middle
      { zOff: -0.016, len: 0.18, curlX: -0.045, curlZ: -0.005, yStart: -0.178 }, // Ring
      { zOff: -0.045, len: 0.145, curlX: -0.04, curlZ: -0.015, yStart: -0.17 }, // Pinky
    ];
    for (const f of fingerSpecs) {
      for (let k = 0; k < 22; k++) {
        const s = rng();
        const th = rng() * Math.PI * 2;
        const rad = lerp(0.014, 0.009, s);
        const px = wrist.x + side * (0.02 + f.curlX * s * s) + Math.cos(th) * rad;
        const py = wrist.y + f.yStart - s * f.len;
        const pz = wrist.z + f.zOff + f.curlZ * s + Math.sin(th) * rad;
        pushPt(px, py, pz, Math.cos(th), -0.2, Math.sin(th), 0.088, 0.48, 0.72, -1.0);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4. SCULPTED LEGS & GROUNDED FEET (~4,400 micro-particles, both sides)
  // Feet rest cleanly at y = -2.45
  // -------------------------------------------------------------------------
  for (const side of [-1, 1] as const) {
    const legCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.21, -0.04, -0.010), // Hip joint
      new THREE.Vector3(side * 0.215, -0.68, 0.022), // Mid thigh (quadriceps curve)
      new THREE.Vector3(side * 0.22, -1.22, 0.028),  // Knee (patella)
      new THREE.Vector3(side * 0.23, -1.56, -0.022), // Upper calf (gastrocnemius)
      new THREE.Vector3(side * 0.235, -1.94, -0.026),// Lower shin
      new THREE.Vector3(side * 0.24, -2.28, -0.032), // Ankle
    ]);

    const legCount = 1920;
    const tmpPt = new THREE.Vector3();
    const tmpTan = new THREE.Vector3();
    const worldForward = new THREE.Vector3(0, 0, 1);
    const normVec = new THREE.Vector3();
    const binorm = new THREE.Vector3();

    for (let i = 0; i < legCount; i++) {
      const t = rng();
      legCurve.getPoint(t, tmpPt);
      legCurve.getTangent(t, tmpTan);

      normVec.crossVectors(worldForward, tmpTan).normalize();
      binorm.crossVectors(tmpTan, normVec).normalize();

      // Anatomical leg cross-section
      let rx = 0.13;
      let rzFront = 0.13;
      let rzBack = 0.13;

      if (t < 0.28) {
        const k = t / 0.28;
        rx = lerp(0.188, 0.152, k);
        rzFront = lerp(0.185, 0.165, k);
        rzBack = lerp(0.205, 0.160, k);
      } else if (t < 0.52) {
        const k = (t - 0.28) / 0.24;
        rx = lerp(0.152, 0.112, k);
        rzFront = lerp(0.165, 0.122, k);
        rzBack = lerp(0.160, 0.112, k);
      } else if (t < 0.68) {
        // Gastrocnemius calf curve (fuller posteriorly!)
        const k = (t - 0.52) / 0.16;
        rx = lerp(0.112, 0.118, Math.sin(k * Math.PI));
        rzFront = lerp(0.122, 0.095, k);
        rzBack = lerp(0.112, 0.148, Math.sin(k * Math.PI * 0.85));
      } else {
        const k = (t - 0.68) / 0.32;
        rx = lerp(0.114, 0.068, k);
        rzFront = lerp(0.095, 0.075, k);
        rzBack = lerp(0.122, 0.076, k);
      }

      const theta = rng() * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const rz = sinT >= 0 ? rzFront : rzBack;
      const shell = rng() < 0.78 ? lerp(0.986, 1.012, rng()) : lerp(0.76, 0.96, rng());

      const cx = cosT * rx * shell;
      const cz = sinT * rz * shell;

      const px = tmpPt.x + normVec.x * cx + binorm.x * cz;
      const py = tmpPt.y + normVec.y * cx + binorm.y * cz;
      const pz = tmpPt.z + normVec.z * cx + binorm.z * cz;

      const nx = normVec.x * cosT + binorm.x * sinT;
      const ny = normVec.y * cosT + binorm.y * sinT;
      const nz = normVec.z * cosT + binorm.z * sinT;

      pushPt(px, py, pz, nx, ny, nz, lerp(0.095, 0.14, rng()), lerp(0.32, 0.53, rng()), lerp(0.28, 0.85, rng()), -1.0);
    }

    // Grounded Foot resting cleanly at y = -2.45, rotated 11 deg outward
    const yaw = side * 0.19;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const ankleX = side * 0.24;
    const ankleZ = -0.032;

    for (let i = 0; i < 280; i++) {
      // u along foot length: 0 = heel (-0.10), 1 = toe tip (+0.29)
      const u = rng();
      const localZ = lerp(-0.105, 0.295, u);
      const widthScale = u < 0.2 ? lerp(0.68, 0.9, u / 0.2) : u < 0.72 ? lerp(0.9, 1.08, (u - 0.2) / 0.52) : lerp(1.08, 0.56, (u - 0.72) / 0.28);
      const th = rng() * Math.PI * 2;
      const localX = Math.cos(th) * 0.072 * widthScale;

      // Top instep slopes down from ankle (-2.28) to toe (-2.41); sole sits flat at -2.45
      const topY = lerp(-2.28, -2.41, smoothstep(0.05, 0.95, u));
      const soleY = -2.45 + (u > 0.22 && u < 0.58 ? 0.014 * Math.max(0, -Math.cos(th) * side) : 0);
      const localY = Math.sin(th) >= 0 ? lerp(-2.445, topY, Math.sin(th)) : lerp(-2.445, soleY, -Math.sin(th));

      const px = ankleX + localX * cosY + localZ * sinY;
      const pz = ankleZ - localX * sinY + localZ * cosY;
      const py = clamp(localY, -2.45, -2.27);

      pushPt(px, py, pz, Math.cos(th), Math.sin(th), 0.2, 0.105, 0.48, 0.65, -1.0);
    }
  }

  // -------------------------------------------------------------------------
  // 5. SUBTLE LONGITUDINAL MERIDIAN FILAMENTS (NO horizontal leg hoops!)
  // -------------------------------------------------------------------------
  const torsoMeridianAngles = [0, Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75, Math.PI, Math.PI * 1.25, Math.PI * 1.5, Math.PI * 1.75];
  for (const ang of torsoMeridianAngles) {
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 32; s++) {
      const y = lerp(-0.12, 1.80, s / 32);
      const prof = sampleTorsoAtY(y);
      const cosT = Math.cos(ang);
      const sinT = Math.sin(ang);
      const rz = sinT >= 0 ? prof.rzFront : prof.rzBack;
      pts.push(new THREE.Vector3(prof.rx * cosT * 1.005, y, prof.zCenter + rz * sinT * 1.005));
    }
    pushCurveFilament(pts, 0.078, 0.55, -1.0);
  }

  // Vertical meridian filaments along each leg (4 smooth longitudinal lines, zero hoops)
  for (const side of [-1, 1] as const) {
    const legSpline = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.21, -0.04, -0.010),
      new THREE.Vector3(side * 0.215, -0.68, 0.022),
      new THREE.Vector3(side * 0.22, -1.22, 0.028),
      new THREE.Vector3(side * 0.23, -1.56, -0.022),
      new THREE.Vector3(side * 0.24, -2.28, -0.032),
    ]);
    for (const ang of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 24; s++) {
        const t = s / 24;
        const c = legSpline.getPoint(t);
        const tan = legSpline.getTangent(t);
        const nv = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 0, 1), tan).normalize();
        const bv = new THREE.Vector3().crossVectors(tan, nv).normalize();
        const rad = t < 0.35 ? lerp(0.18, 0.13, t / 0.35) : t < 0.65 ? lerp(0.13, 0.115, (t - 0.35) / 0.3) : lerp(0.115, 0.07, (t - 0.65) / 0.35);
        pts.push(c.addScaledVector(nv, Math.cos(ang) * rad).addScaledVector(bv, Math.sin(ang) * rad));
      }
      pushCurveFilament(pts, 0.068, 0.5, -1.0);
    }
  }

  // -------------------------------------------------------------------------
  // LAYER 0: PERSON — Cranial Neural Constellation + Sculpted Cardiac Core + Geodesic Halo
  // -------------------------------------------------------------------------
  const neuralNodes: THREE.Vector3[] = [];
  for (let i = 0; i < 94; i++) {
    const u = rng();
    const v = rng();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const rad = Math.cbrt(rng()) * 0.155;
    const x = rad * Math.sin(phi) * Math.cos(theta) * 1.05;
    const y = 2.16 + rad * Math.cos(phi) * 0.92;
    const z = 0.005 + rad * Math.sin(phi) * Math.sin(theta) * 1.18;
    neuralNodes.push(new THREE.Vector3(x, y, z));
    pushPt(x, y, z, x, y - 2.16, z, lerp(0.13, 0.21, rng()), lerp(0.62, 0.88, rng()), 0.95, LAYER_TO_CODE.person, 2);
  }
  for (let i = 0; i < neuralNodes.length; i++) {
    let links = 0;
    for (let j = i + 1; j < neuralNodes.length && links < 3; j++) {
      if (neuralNodes[i].distanceTo(neuralNodes[j]) < 0.095) {
        pushSeg(
          neuralNodes[i].x, neuralNodes[i].y, neuralNodes[i].z,
          neuralNodes[j].x, neuralNodes[j].y, neuralNodes[j].z,
          0.26, 0.92, LAYER_TO_CODE.person
        );
        links++;
      }
    }
  }

  // Sculpted Cardiac Core inside left-center chest (tight geometric crystal, bounded brightness)
  const heartCenter = new THREE.Vector3(0.045, 1.06, 0.045);
  const ico = new THREE.IcosahedronGeometry(0.115, 1);
  const icoPos = ico.attributes.position;
  const seenHeart = new Set<string>();
  for (let i = 0; i < icoPos.count; i++) {
    const vx = icoPos.getX(i);
    const vy = icoPos.getY(i);
    const vz = icoPos.getZ(i);
    const key = `${vx.toFixed(3)},${vy.toFixed(3)},${vz.toFixed(3)}`;
    if (seenHeart.has(key)) continue;
    seenHeart.add(key);
    const px = vx * 0.92 + heartCenter.x;
    const py = vy * 1.15 + heartCenter.y;
    const pz = vz * 0.88 + heartCenter.z;
    pushPt(px, py, pz, vx, vy, vz, 0.155, 0.72, 0.96, LAYER_TO_CODE.person, 1);
  }
  const heartEdges = new THREE.EdgesGeometry(ico, 1);
  const heArr = heartEdges.attributes.position;
  for (let i = 0; i < heArr.count; i += 2) {
    pushSeg(
      heArr.getX(i) * 0.92 + heartCenter.x, heArr.getY(i) * 1.15 + heartCenter.y, heArr.getZ(i) * 0.88 + heartCenter.z,
      heArr.getX(i + 1) * 0.92 + heartCenter.x, heArr.getY(i + 1) * 1.15 + heartCenter.y, heArr.getZ(i + 1) * 0.88 + heartCenter.z,
      0.24, 0.95, LAYER_TO_CODE.person
    );
  }
  ico.dispose();
  heartEdges.dispose();

  // Inner heart jewel nucleus (tiny crisp central diamond, never over-bloomed)
  pushPt(heartCenter.x, heartCenter.y, heartCenter.z, 0, 0, 1, 0.24, 0.82, 1.0, LAYER_TO_CODE.person, 1);

  // Subtle Fibonacci Geodesic Contour Halo around the figure
  const haloPts: THREE.Vector3[] = [];
  const haloN = 220;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < haloN; i++) {
    const t = (i + 0.5) / haloN;
    const yNorm = 1 - 2 * t;
    const rRing = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
    const ang = i * goldenAngle;
    const x = Math.cos(ang) * rRing * 1.18;
    const y = yNorm * 2.66;
    const z = Math.sin(ang) * rRing * 1.02;
    haloPts.push(new THREE.Vector3(x, y, z));
    pushPt(x, y, z, x, y * 0.4, z, 0.095, 0.24, 0.72, LAYER_TO_CODE.person, 0);
  }
  for (let i = 0; i < haloPts.length; i++) {
    let cnt = 0;
    for (let j = i + 1; j < haloPts.length && cnt < 2; j++) {
      if (haloPts[i].distanceTo(haloPts[j]) < 0.62) {
        pushSeg(
          haloPts[i].x, haloPts[i].y, haloPts[i].z,
          haloPts[j].x, haloPts[j].y, haloPts[j].z,
          0.055, 0.70, LAYER_TO_CODE.person
        );
        cnt++;
      }
    }
  }

  // -------------------------------------------------------------------------
  // LAYER 1: SITUATION — 3-Axis Armillary Gimbal Rings + Ticks + 6 Orbiting Stars
  // -------------------------------------------------------------------------
  const ringConfigs = [
    { radius: 2.22, tiltX: 0.34, tiltZ: -0.26, rotYSpeed: 0.14, starAngles: [0.35, 3.49], anchors: [new THREE.Vector3(0.45, 1.38, 0), new THREE.Vector3(-0.38, 0.55, 0.1)] },
    { radius: 2.52, tiltX: -0.58, tiltZ: 0.42, rotYSpeed: -0.10, starAngles: [1.55, 4.69], anchors: [new THREE.Vector3(0, 2.08, 0.12), new THREE.Vector3(-0.22, -0.75, 0.05)] },
    { radius: 2.78, tiltX: 1.04, tiltZ: 0.18, rotYSpeed: 0.08, starAngles: [2.25, 5.39], anchors: [new THREE.Vector3(0.32, 0.98, 0.15), new THREE.Vector3(0.22, -1.35, 0)] },
  ];

  const situationRingData: BodyHologramData['situationRingData'] = [];
  const orbitLinks: OrbitStarLink[] = [];

  ringConfigs.forEach((rc, rIdx) => {
    const segs = 144;
    const tickCount = 72; // Every 5 degrees
    const totalSegs = segs + tickCount;
    const rPos = new Float32Array(totalSegs * 2 * 3);
    const rAlpha = new Float32Array(totalSegs * 2);
    const rMix = new Float32Array(totalSegs * 2);
    let ptr = 0;

    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2;
      const a1 = ((s + 1) / segs) * Math.PI * 2;
      rPos[ptr * 3] = Math.cos(a0) * rc.radius;
      rPos[ptr * 3 + 1] = 0;
      rPos[ptr * 3 + 2] = Math.sin(a0) * rc.radius;
      rAlpha[ptr] = 0.34;
      rMix[ptr] = 0.88;
      ptr++;

      rPos[ptr * 3] = Math.cos(a1) * rc.radius;
      rPos[ptr * 3 + 1] = 0;
      rPos[ptr * 3 + 2] = Math.sin(a1) * rc.radius;
      rAlpha[ptr] = 0.34;
      rMix[ptr] = 0.88;
      ptr++;
    }

    for (let k = 0; k < tickCount; k++) {
      const a = (k / tickCount) * Math.PI * 2;
      const major = k % 6 === 0;
      const rIn = rc.radius - (major ? 0.085 : 0.036);
      const rOut = rc.radius + (major ? 0.045 : 0.018);
      rPos[ptr * 3] = Math.cos(a) * rIn;
      rPos[ptr * 3 + 1] = 0;
      rPos[ptr * 3 + 2] = Math.sin(a) * rIn;
      rAlpha[ptr] = major ? 0.45 : 0.20;
      rMix[ptr] = 0.94;
      ptr++;

      rPos[ptr * 3] = Math.cos(a) * rOut;
      rPos[ptr * 3 + 1] = 0;
      rPos[ptr * 3 + 2] = Math.sin(a) * rOut;
      rAlpha[ptr] = major ? 0.45 : 0.20;
      rMix[ptr] = 0.94;
      ptr++;
    }

    const starNodes = rc.starAngles.map((ang, sIdx) => {
      const pos = new THREE.Vector3(Math.cos(ang) * rc.radius, 0, Math.sin(ang) * rc.radius);
      const anchor = rc.anchors[sIdx];
      orbitLinks.push({ starLocal: pos.clone(), bodyAnchor: anchor.clone(), ringGroupIndex: rIdx });
      return { pos, anchor };
    });

    situationRingData.push({
      tiltX: rc.tiltX,
      tiltZ: rc.tiltZ,
      rotYSpeed: rc.rotYSpeed,
      positions: rPos,
      alphas: rAlpha,
      colorMix: rMix,
      starNodes,
    });
  });

  // -------------------------------------------------------------------------
  // LAYER 2: STATE — 3D Harmonic Wave Field + Spinal Cord + Traveling Nerve Pulses
  // -------------------------------------------------------------------------
  const waveRibbons = [
    { yBase: 0.96, rBase: 0.92, amp: 0.16, freq: 3, phase: 0.0, count: 290 },
    { yBase: 0.78, rBase: 1.06, amp: 0.19, freq: 4, phase: 1.2, count: 310 },
    { yBase: 0.58, rBase: 0.98, amp: 0.15, freq: 3, phase: 2.5, count: 280 },
    { yBase: 1.14, rBase: 0.80, amp: 0.12, freq: 5, phase: 3.9, count: 240 },
  ];

  for (const rib of waveRibbons) {
    const linePts: THREE.Vector3[] = [];
    for (let i = 0; i < rib.count; i++) {
      const t = i / rib.count;
      const a = t * Math.PI * 2;
      const yWave = Math.sin(a * rib.freq + rib.phase) * rib.amp;
      const rWave = Math.cos(a * (rib.freq - 1) - rib.phase) * 0.075;
      const r = rib.rBase + rWave;
      const x = Math.cos(a) * r;
      const y = rib.yBase + yWave;
      const z = Math.sin(a) * r;
      if (i % 2 === 0) linePts.push(new THREE.Vector3(x, y, z));

      pushPt(
        x + (rng() - 0.5) * 0.025,
        y + (rng() - 0.5) * 0.022,
        z + (rng() - 0.5) * 0.025,
        Math.cos(a), 0.25, Math.sin(a),
        lerp(0.10, 0.15, rng()),
        lerp(0.38, 0.64, rng()),
        0.92,
        LAYER_TO_CODE.state,
        3
      );
    }
    linePts.push(linePts[0].clone());
    pushCurveFilament(linePts, 0.18, 0.90, LAYER_TO_CODE.state);
  }

  // Crisp anatomical spinal axis + vertebral nodes
  const spinePts: THREE.Vector3[] = [];
  for (let s = 0; s <= 28; s++) {
    const y = lerp(-0.08, 2.02, s / 28);
    const prof = sampleTorsoAtY(Math.min(y, 1.84));
    const zBack = y <= 1.84 ? prof.zCenter - prof.rzBack * 0.72 : -0.02;
    const v = new THREE.Vector3(0, y, zBack);
    spinePts.push(v);
    pushPt(v.x, v.y, v.z, 0, 0, -1, 0.145, 0.65, 0.96, LAYER_TO_CODE.state, 2);
  }
  pushCurveFilament(spinePts, 0.26, 0.95, LAYER_TO_CODE.state);

  // Traveling nerve pulse curves (spine + left/right brachial + left/right femoral)
  const impulseCurves: PulseTracer[] = [
    { curve: new THREE.CatmullRomCurve3(spinePts), offset: 0.0, speed: 0.24 },
    {
      curve: new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.24, -2.25, -0.03),
        new THREE.Vector3(-0.22, -1.22, 0.02),
        new THREE.Vector3(-0.21, -0.04, -0.01),
        new THREE.Vector3(0.0, 0.75, -0.14),
        new THREE.Vector3(0.0, 2.05, 0.0),
      ]),
      offset: 0.18,
      speed: 0.21,
    },
    {
      curve: new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.24, -2.25, -0.03),
        new THREE.Vector3(0.22, -1.22, 0.02),
        new THREE.Vector3(0.21, -0.04, -0.01),
        new THREE.Vector3(0.0, 0.75, -0.14),
        new THREE.Vector3(0.0, 2.05, 0.0),
      ]),
      offset: 0.56,
      speed: 0.21,
    },
    {
      curve: new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.80, 0.08, 0.05),
        new THREE.Vector3(-0.72, 0.70, -0.05),
        new THREE.Vector3(-0.49, 1.42, -0.02),
        new THREE.Vector3(0.0, 1.62, -0.08),
        new THREE.Vector3(0.0, 2.12, 0.0),
      ]),
      offset: 0.34,
      speed: 0.26,
    },
    {
      curve: new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.80, 0.08, 0.05),
        new THREE.Vector3(0.72, 0.70, -0.05),
        new THREE.Vector3(0.49, 1.42, -0.02),
        new THREE.Vector3(0.0, 1.62, -0.08),
        new THREE.Vector3(0.0, 2.12, 0.0),
      ]),
      offset: 0.74,
      speed: 0.26,
    },
  ];

  // -------------------------------------------------------------------------
  // LAYER 3: TIME — Chronological Astrolabe Pedestal + Undulating Particle Terrain Wave
  // -------------------------------------------------------------------------
  const pedestalY = -2.452;
  const astrolabeRadii = [0.74, 1.28, 1.98, 2.75];
  for (let idx = 0; idx < astrolabeRadii.length; idx++) {
    const rad = astrolabeRadii[idx];
    const segs = 128;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * rad, pedestalY, Math.sin(a) * rad));
    }
    pushCurveFilament(pts, idx === 2 ? 0.32 : 0.20, 0.85, LAYER_TO_CODE.time);

    if (idx >= 1) {
      const ticks = idx === 3 ? 72 : 36;
      for (let k = 0; k < ticks; k++) {
        const a = (k / ticks) * Math.PI * 2;
        const major = k % 6 === 0;
        const rIn = rad - (major ? 0.09 : 0.04);
        const rOut = rad + (major ? 0.05 : 0.02);
        pushSeg(
          Math.cos(a) * rIn, pedestalY, Math.sin(a) * rIn,
          Math.cos(a) * rOut, pedestalY, Math.sin(a) * rOut,
          major ? 0.38 : 0.16, 0.90, LAYER_TO_CODE.time
        );
      }
    }
  }

  // 12 subtle epoch nodes on the r = 2.36 orbit
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const x = Math.cos(a) * 2.36;
    const z = Math.sin(a) * 2.36;
    pushPt(x, pedestalY + 0.005, z, 0, 1, 0, 0.175, 0.72, 0.96, LAYER_TO_CODE.time, 2);
  }

  // Expansive undulating particle terrain wave (~3,600 fine obsidian dust grains)
  const waveCount = 3600;
  for (let i = 0; i < waveCount; i++) {
    const r = lerp(0.58, 5.45, Math.pow(rng(), 0.72));
    const a = rng() * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = -2.47 + (rng() - 0.5) * 0.025;
    const edgeFade = smoothstep(5.45, 2.25, r);
    const size = lerp(0.085, 0.145, rng());
    const alpha = lerp(0.18, 0.52, rng()) * edgeFade;
    pushPt(x, y, z, 0, 1, 0, size, alpha, lerp(0.15, 0.72, edgeFade), LAYER_TO_CODE.time, 4);
  }

  return {
    positions: new Float32Array(pPos),
    normals: new Float32Array(pNorm),
    sizes: new Float32Array(pSize),
    alphas: new Float32Array(pAlpha),
    phases: new Float32Array(pPhase),
    colorMix: new Float32Array(pMix),
    layerIds: new Float32Array(pLayer),
    kinds: new Float32Array(pKind),
    count: pPos.length / 3,

    edgePositions: new Float32Array(ePos),
    edgeAlphas: new Float32Array(eAlpha),
    edgeColorMix: new Float32Array(eMix),
    edgeLayerIds: new Float32Array(eLayer),
    edgeVertexCount: ePos.length / 3,

    impulseCurves,
    situationRingData,
    orbitLinks,
    timeSweepRadius: 2.75,
  };
}

// ---------------------------------------------------------------------------
// BodyView3D Public Class
// ---------------------------------------------------------------------------

export class BodyView3D {
  private readonly container: HTMLElement;
  private readonly onSelectLayer?: (layer: HumanLayerId) => void;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly renderTarget: THREE.WebGLRenderTarget;

  private readonly data: BodyHologramData;
  private readonly pointGeo: THREE.BufferGeometry;
  private readonly pointMat: THREE.ShaderMaterial;
  private readonly edgeGeo: THREE.BufferGeometry;
  private readonly edgeMat: THREE.ShaderMaterial;

  // Dynamic traveling nerve pulses (state layer)
  private readonly impulseGeo: THREE.BufferGeometry;
  private readonly impulsePosAttr: THREE.BufferAttribute;
  private readonly impulseMat: THREE.ShaderMaterial;
  private readonly impulseCount: number;

  // Dynamic armillary gimbal rings & orbiting star links (situation layer)
  private readonly situationRoot: THREE.Group;
  private readonly situationGroups: Array<{
    group: THREE.Group;
    rotYSpeed: number;
    lineGeo: THREE.BufferGeometry;
    lineMat: THREE.ShaderMaterial;
    starGeo: THREE.BufferGeometry;
    starMat: THREE.ShaderMaterial;
    starNodes: Array<{ pos: THREE.Vector3; anchor: THREE.Vector3 }>;
  }> = [];
  private readonly orbitLinkGeo: THREE.BufferGeometry;
  private readonly orbitLinkPosAttr: THREE.BufferAttribute;
  private readonly orbitLinkMat: THREE.ShaderMaterial;

  // Dynamic sweeping epoch indicator line (time layer)
  private readonly timeSweepLine: THREE.LineSegments;
  private readonly timeSweepGeo: THREE.BufferGeometry;
  private readonly timeSweepMat: THREE.ShaderMaterial;

  private activeLayer: HumanLayerId = 'state';
  private hoveredLayer: HumanLayerId | null = null;
  private readonly currentLayerWeights = new THREE.Vector4(0.25, 0.25, 1.0, 0.25);
  private readonly targetLayerWeights = new THREE.Vector4(0.25, 0.25, 1.0, 0.25);
  private currentBloomBias = 1.0;

  private paused = false;
  private disposed = false;
  private contextLost = false;
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private viewportW = 1;
  private viewportH = 1;
  private readonly reducedMotion: boolean;
  private resizeObserver: ResizeObserver | null = null;
  private unsubHud: (() => void) | null = null;
  private pointerDownX = 0;
  private pointerDownY = 0;

  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerLeaveBound: () => void;
  private readonly onContextLostBound: (e: Event) => void;
  private readonly onContextRestoredBound: () => void;

  private readonly tmpVec = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    initialLayer: HumanLayerId = 'state',
    onSelectLayer?: (layer: HumanLayerId) => void
  ) {
    this.container = container;
    this.activeLayer = initialLayer;
    this.onSelectLayer = onSelectLayer;
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const rect = container.getBoundingClientRect();
    this.viewportW = Math.max(1, Math.round(rect.width || 560));
    this.viewportH = Math.max(1, Math.round(rect.height || 520));
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    const cfg = getHudConfig();
    const theme = resolveThemePalette(cfg);
    this.currentBloomBias = theme.bloomBias;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(this.viewportW, this.viewportH);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.cursor = 'grab';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(theme.background);
    this.scene.fog = new THREE.FogExp2(theme.fog, 0.032);

    this.camera = new THREE.PerspectiveCamera(38, this.viewportW / this.viewportH, 0.1, 80);
    this.camera.position.set(1.45, 0.32, 9.2);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.enableZoom = false; // never hijack page scroll
    this.controls.minPolarAngle = Math.PI * 0.22;
    this.controls.maxPolarAngle = Math.PI * 0.76;
    this.controls.autoRotate = !this.reducedMotion;
    this.controls.autoRotateSpeed = 0.44;
    this.controls.target.set(0, -0.08, 0);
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

    // Strictly tuned HDR bloom: crisp crystalline silhouette, zero white blowout
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.viewportW, this.viewportH),
      0.42 * theme.bloomBias,
      0.35,
      0.88
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.data = buildHumanHologram();
    this.updateTargetLayerWeights();
    this.currentLayerWeights.copy(this.targetLayerWeights);

    // 1. Main volumetric hologram point cloud
    this.pointGeo = new THREE.BufferGeometry();
    this.pointGeo.setAttribute('position', new THREE.BufferAttribute(this.data.positions, 3));
    this.pointGeo.setAttribute('aNormal', new THREE.BufferAttribute(this.data.normals, 3));
    this.pointGeo.setAttribute('aSize', new THREE.BufferAttribute(this.data.sizes, 1));
    this.pointGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.data.alphas, 1));
    this.pointGeo.setAttribute('aPhase', new THREE.BufferAttribute(this.data.phases, 1));
    this.pointGeo.setAttribute('aColorMix', new THREE.BufferAttribute(this.data.colorMix, 1));
    this.pointGeo.setAttribute('aLayer', new THREE.BufferAttribute(this.data.layerIds, 1));
    this.pointGeo.setAttribute('aKind', new THREE.BufferAttribute(this.data.kinds, 1));

    this.pointMat = new THREE.ShaderMaterial({
      vertexShader: HOLOGRAM_POINT_VERTEX,
      fragmentShader: HOLOGRAM_POINT_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uMotionScale: { value: this.reducedMotion ? 0 : 1 },
        uLayerWeights: { value: this.currentLayerWeights },
        uColorCore: { value: new THREE.Vector3(...theme.core) },
        uColorPrimary: { value: new THREE.Vector3(...theme.primary) },
        uColorSecondary: { value: new THREE.Vector3(...theme.secondary) },
        uColorAccent: { value: new THREE.Vector3(...theme.accent) },
        uColorFrost: { value: new THREE.Vector3(...theme.frost) },
        uFogDensity: { value: 0.036 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.scene.add(new THREE.Points(this.pointGeo, this.pointMat));

    // 2. Longitudinal meridian filaments, neural axons, harmonic curves, astrolabe rings
    this.edgeGeo = new THREE.BufferGeometry();
    this.edgeGeo.setAttribute('position', new THREE.BufferAttribute(this.data.edgePositions, 3));
    this.edgeGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.data.edgeAlphas, 1));
    this.edgeGeo.setAttribute('aColorMix', new THREE.BufferAttribute(this.data.edgeColorMix, 1));
    this.edgeGeo.setAttribute('aLayer', new THREE.BufferAttribute(this.data.edgeLayerIds, 1));

    this.edgeMat = new THREE.ShaderMaterial({
      vertexShader: HOLOGRAM_LINE_VERTEX,
      fragmentShader: HOLOGRAM_LINE_FRAGMENT,
      uniforms: {
        uLayerWeights: { value: this.currentLayerWeights },
        uColorCore: { value: new THREE.Vector3(...theme.core) },
        uColorPrimary: { value: new THREE.Vector3(...theme.primary) },
        uColorSecondary: { value: new THREE.Vector3(...theme.secondary) },
        uColorAccent: { value: new THREE.Vector3(...theme.accent) },
        uFogDensity: { value: 0.032 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.scene.add(new THREE.LineSegments(this.edgeGeo, this.edgeMat));

    // 3. Traveling crisp nerve pulses along spine & peripheral nerves (state layer)
    const pulsesPerCurve = 3;
    this.impulseCount = this.data.impulseCurves.length * pulsesPerCurve;
    const impPos = new Float32Array(this.impulseCount * 3);
    const impNorm = new Float32Array(this.impulseCount * 3);
    const impSize = new Float32Array(this.impulseCount).fill(0.155);
    const impAlpha = new Float32Array(this.impulseCount).fill(0.88);
    const impPhase = new Float32Array(this.impulseCount);
    const impMix = new Float32Array(this.impulseCount).fill(0.98);
    const impLayer = new Float32Array(this.impulseCount).fill(LAYER_TO_CODE.state);
    const impKind = new Float32Array(this.impulseCount).fill(5.0);
    for (let i = 0; i < this.impulseCount; i++) {
      impNorm[i * 3 + 2] = 1;
      impPhase[i] = i / this.impulseCount;
    }
    this.impulseGeo = new THREE.BufferGeometry();
    this.impulsePosAttr = new THREE.BufferAttribute(impPos, 3);
    this.impulsePosAttr.setUsage(THREE.DynamicDrawUsage);
    this.impulseGeo.setAttribute('position', this.impulsePosAttr);
    this.impulseGeo.setAttribute('aNormal', new THREE.BufferAttribute(impNorm, 3));
    this.impulseGeo.setAttribute('aSize', new THREE.BufferAttribute(impSize, 1));
    this.impulseGeo.setAttribute('aAlpha', new THREE.BufferAttribute(impAlpha, 1));
    this.impulseGeo.setAttribute('aPhase', new THREE.BufferAttribute(impPhase, 1));
    this.impulseGeo.setAttribute('aColorMix', new THREE.BufferAttribute(impMix, 1));
    this.impulseGeo.setAttribute('aLayer', new THREE.BufferAttribute(impLayer, 1));
    this.impulseGeo.setAttribute('aKind', new THREE.BufferAttribute(impKind, 1));
    this.impulseMat = this.pointMat.clone();
    this.scene.add(new THREE.Points(this.impulseGeo, this.impulseMat));

    // 4. Situation 3-Axis Armillary Gimbal Rings + 6 Orbiting Context Star Nodes + Tangent Links
    this.situationRoot = new THREE.Group();
    this.scene.add(this.situationRoot);

    for (const rData of this.data.situationRingData) {
      const group = new THREE.Group();
      group.rotation.set(rData.tiltX, 0, rData.tiltZ);
      this.situationRoot.add(group);

      const lineGeo = new THREE.BufferGeometry();
      const vCount = rData.positions.length / 3;
      const layerArr = new Float32Array(vCount).fill(LAYER_TO_CODE.situation);
      lineGeo.setAttribute('position', new THREE.BufferAttribute(rData.positions, 3));
      lineGeo.setAttribute('aAlpha', new THREE.BufferAttribute(rData.alphas, 1));
      lineGeo.setAttribute('aColorMix', new THREE.BufferAttribute(rData.colorMix, 1));
      lineGeo.setAttribute('aLayer', new THREE.BufferAttribute(layerArr, 1));

      const lineMat = this.edgeMat.clone();
      group.add(new THREE.LineSegments(lineGeo, lineMat));

      const starGeo = new THREE.BufferGeometry();
      const sCount = rData.starNodes.length;
      const sPos = new Float32Array(sCount * 3);
      const sNorm = new Float32Array(sCount * 3);
      const sSize = new Float32Array(sCount).fill(0.23);
      const sAlpha = new Float32Array(sCount).fill(0.90);
      const sPhase = new Float32Array(sCount);
      const sMix = new Float32Array(sCount).fill(1.0);
      const sLayer = new Float32Array(sCount).fill(LAYER_TO_CODE.situation);
      const sKind = new Float32Array(sCount).fill(2.0);
      rData.starNodes.forEach((sn, idx) => {
        sPos[idx * 3] = sn.pos.x;
        sPos[idx * 3 + 1] = sn.pos.y;
        sPos[idx * 3 + 2] = sn.pos.z;
        sNorm[idx * 3 + 1] = 1;
        sPhase[idx] = idx * 0.45;
      });
      starGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      starGeo.setAttribute('aNormal', new THREE.BufferAttribute(sNorm, 3));
      starGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
      starGeo.setAttribute('aAlpha', new THREE.BufferAttribute(sAlpha, 1));
      starGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1));
      starGeo.setAttribute('aColorMix', new THREE.BufferAttribute(sMix, 1));
      starGeo.setAttribute('aLayer', new THREE.BufferAttribute(sLayer, 1));
      starGeo.setAttribute('aKind', new THREE.BufferAttribute(sKind, 1));
      const starMat = this.pointMat.clone();
      group.add(new THREE.Points(starGeo, starMat));

      this.situationGroups.push({
        group,
        rotYSpeed: rData.rotYSpeed,
        lineGeo,
        lineMat,
        starGeo,
        starMat,
        starNodes: rData.starNodes,
      });
    }

    // Whisper-thin tangent links connecting orbiting stars to body anchors
    const linkCount = this.data.orbitLinks.length;
    const linkPos = new Float32Array(linkCount * 2 * 3);
    const linkAlpha = new Float32Array(linkCount * 2).fill(0.11);
    const linkMix = new Float32Array(linkCount * 2).fill(0.92);
    const linkLayer = new Float32Array(linkCount * 2).fill(LAYER_TO_CODE.situation);
    this.orbitLinkGeo = new THREE.BufferGeometry();
    this.orbitLinkPosAttr = new THREE.BufferAttribute(linkPos, 3);
    this.orbitLinkPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.orbitLinkGeo.setAttribute('position', this.orbitLinkPosAttr);
    this.orbitLinkGeo.setAttribute('aAlpha', new THREE.BufferAttribute(linkAlpha, 1));
    this.orbitLinkGeo.setAttribute('aColorMix', new THREE.BufferAttribute(linkMix, 1));
    this.orbitLinkGeo.setAttribute('aLayer', new THREE.BufferAttribute(linkLayer, 1));
    this.orbitLinkMat = this.edgeMat.clone();
    this.scene.add(new THREE.LineSegments(this.orbitLinkGeo, this.orbitLinkMat));

    // 5. Time layer sweeping radial epoch indicator line at pedestal (y = -2.45)
    this.timeSweepGeo = new THREE.BufferGeometry();
    const sweepPos = new Float32Array([0, -2.448, 0, this.data.timeSweepRadius, -2.448, 0]);
    this.timeSweepGeo.setAttribute('position', new THREE.BufferAttribute(sweepPos, 3));
    this.timeSweepGeo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array([0.14, 0.56]), 1));
    this.timeSweepGeo.setAttribute('aColorMix', new THREE.BufferAttribute(new Float32Array([0.9, 1.0]), 1));
    this.timeSweepGeo.setAttribute('aLayer', new THREE.BufferAttribute(new Float32Array([LAYER_TO_CODE.time, LAYER_TO_CODE.time]), 1));
    this.timeSweepMat = this.edgeMat.clone();
    this.timeSweepLine = new THREE.LineSegments(this.timeSweepGeo, this.timeSweepMat);
    this.scene.add(this.timeSweepLine);

    this.applyTheme(cfg);
    for (const sg of this.situationGroups) {
      sg.group.updateMatrixWorld();
    }
    this.updateOrbitLinks();

    this.unsubHud = subscribeHudConfig((nextCfg) => {
      this.applyTheme(nextCfg);
    });

    this.onPointerDownBound = (e) => {
      this.pointerDownX = e.clientX;
      this.pointerDownY = e.clientY;
      this.renderer.domElement.style.cursor = 'grabbing';
    };
    this.onPointerUpBound = (e) => {
      this.renderer.domElement.style.cursor = 'grab';
      const moved = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
      if (moved > 6) return;
      const picked = this.pickLayerFromPointer(e);
      if (picked) {
        this.setActiveLayer(picked);
        this.onSelectLayer?.(picked);
      }
    };
    this.onPointerMoveBound = (e) => {
      const picked = this.pickLayerFromPointer(e);
      if (picked !== this.hoveredLayer) {
        this.hoveredLayer = picked;
        this.renderer.domElement.style.cursor = picked ? 'pointer' : 'grab';
        this.updateTargetLayerWeights();
      }
    };
    this.onPointerLeaveBound = () => {
      if (this.hoveredLayer !== null) {
        this.hoveredLayer = null;
        this.renderer.domElement.style.cursor = 'grab';
        this.updateTargetLayerWeights();
      }
    };
    this.onContextLostBound = (e) => {
      e.preventDefault();
      this.contextLost = true;
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
    };

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDownBound);
    dom.addEventListener('pointerup', this.onPointerUpBound);
    dom.addEventListener('pointermove', this.onPointerMoveBound);
    dom.addEventListener('pointerleave', this.onPointerLeaveBound);
    dom.addEventListener('webglcontextlost', this.onContextLostBound);
    dom.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }

    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private pickLayerFromPointer(e: PointerEvent): HumanLayerId | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ry = (e.clientY - rect.top) / Math.max(1, rect.height);
    if (ry > 0.76) return 'time';
    if (rx < 0.22 || rx > 0.78) return 'situation';
    if (ry < 0.28) return 'person';
    if (ry < 0.56) return 'state';
    return 'situation';
  }

  public setActiveLayer(layer: HumanLayerId): void {
    this.activeLayer = layer;
    this.updateTargetLayerWeights();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  private updateTargetLayerWeights(): void {
    const focus = this.hoveredLayer || this.activeLayer;
    const dim = 0.24;
    this.targetLayerWeights.set(
      focus === 'person' ? 1.0 : dim,
      focus === 'situation' ? 1.0 : dim,
      focus === 'state' ? 1.0 : dim,
      focus === 'time' ? 1.0 : dim
    );
  }

  private applyTheme(cfg: StudioHudConfig): void {
    const theme = resolveThemePalette(cfg);
    this.currentBloomBias = theme.bloomBias;
    (this.scene.background as THREE.Color).setHex(theme.background);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(theme.fog);
    }

    const syncPointTheme = (mat: THREE.ShaderMaterial) => {
      mat.uniforms.uColorCore.value.set(...theme.core);
      mat.uniforms.uColorPrimary.value.set(...theme.primary);
      mat.uniforms.uColorSecondary.value.set(...theme.secondary);
      mat.uniforms.uColorAccent.value.set(...theme.accent);
      mat.uniforms.uColorFrost.value.set(...theme.frost);
    };
    const syncLineTheme = (mat: THREE.ShaderMaterial) => {
      mat.uniforms.uColorCore.value.set(...theme.core);
      mat.uniforms.uColorPrimary.value.set(...theme.primary);
      mat.uniforms.uColorSecondary.value.set(...theme.secondary);
      mat.uniforms.uColorAccent.value.set(...theme.accent);
    };

    syncPointTheme(this.pointMat);
    syncPointTheme(this.impulseMat);
    syncLineTheme(this.edgeMat);
    syncLineTheme(this.orbitLinkMat);
    syncLineTheme(this.timeSweepMat);
    for (const sg of this.situationGroups) {
      syncLineTheme(sg.lineMat);
      syncPointTheme(sg.starMat);
    }

    this.bloomPass.strength = 0.42 * this.currentBloomBias;
  }

  private updateOrbitLinks(): void {
    const arr = this.orbitLinkPosAttr.array as Float32Array;
    let ptr = 0;
    for (const link of this.data.orbitLinks) {
      const grp = this.situationGroups[link.ringGroupIndex]?.group;
      if (!grp) continue;
      this.tmpVec.copy(link.starLocal).applyMatrix4(grp.matrixWorld);
      arr[ptr++] = this.tmpVec.x;
      arr[ptr++] = this.tmpVec.y;
      arr[ptr++] = this.tmpVec.z;
      arr[ptr++] = link.bodyAnchor.x;
      arr[ptr++] = link.bodyAnchor.y;
      arr[ptr++] = link.bodyAnchor.z;
    }
    this.orbitLinkPosAttr.needsUpdate = true;
  }

  public getParticipantCount(): number {
    return this.data.count;
  }

  public getLayerLabel(layer: HumanLayerId): string {
    return CODE_TO_LAYER[LAYER_TO_CODE[layer]];
  }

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
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);

    this.pointMat.uniforms.uPixelRatio.value = pixelRatio;
    this.impulseMat.uniforms.uPixelRatio.value = pixelRatio;
    for (const sg of this.situationGroups) {
      sg.starMat.uniforms.uPixelRatio.value = pixelRatio;
    }
  }

  private readonly loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
    if (this.contextLost) return;

    const rawDt = Math.max(0.001, Math.min(0.05, (now - this.lastTs) / 1000));
    this.lastTs = now;
    const dt = this.paused || this.reducedMotion ? rawDt * 0.05 : rawDt;
    if (!this.paused) this.elapsed += dt;

    // Smoothly interpolate layer weights (zero-jitter hover/selection transition)
    const blend = 1 - Math.exp(-rawDt * 7.5);
    this.currentLayerWeights.lerp(this.targetLayerWeights, blend);

    this.controls.autoRotate = !this.paused && !this.reducedMotion;
    this.controls.update();

    // Update traveling nerve pulses along spine & limbs (state layer)
    const impArr = this.impulsePosAttr.array as Float32Array;
    let outIdx = 0;
    for (const tr of this.data.impulseCurves) {
      for (let k = 0; k < 3; k++) {
        const t = (this.elapsed * tr.speed + tr.offset + k / 3) % 1.0;
        tr.curve.getPoint(t, this.tmpVec);
        impArr[outIdx * 3] = this.tmpVec.x;
        impArr[outIdx * 3 + 1] = this.tmpVec.y;
        impArr[outIdx * 3 + 2] = this.tmpVec.z;
        outIdx++;
      }
    }
    this.impulsePosAttr.needsUpdate = true;

    // Precess armillary gimbal rings & update tangent links
    for (const sg of this.situationGroups) {
      if (!this.paused && !this.reducedMotion) {
        sg.group.rotation.y += dt * sg.rotYSpeed;
      }
      sg.group.updateMatrixWorld();
      sg.starMat.uniforms.uTime.value = this.elapsed;
      sg.starMat.uniforms.uLayerWeights.value.copy(this.currentLayerWeights);
      sg.lineMat.uniforms.uLayerWeights.value.copy(this.currentLayerWeights);
    }
    this.updateOrbitLinks();

    // Sweep chronological radial epoch indicator line
    if (!this.paused && !this.reducedMotion) {
      this.timeSweepLine.rotation.y = this.elapsed * 0.16;
    }
    this.timeSweepMat.uniforms.uLayerWeights.value.copy(this.currentLayerWeights);

    // Sync time & layer weights to main point & line shaders
    this.pointMat.uniforms.uTime.value = this.elapsed;
    this.pointMat.uniforms.uLayerWeights.value.copy(this.currentLayerWeights);
    this.impulseMat.uniforms.uTime.value = this.elapsed;
    this.impulseMat.uniforms.uLayerWeights.value.copy(this.currentLayerWeights);
    this.edgeMat.uniforms.uLayerWeights.value.copy(this.currentLayerWeights);
    this.orbitLinkMat.uniforms.uLayerWeights.value.copy(this.currentLayerWeights);

    this.composer.render();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.unsubHud?.();
    this.resizeObserver?.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDownBound);
    dom.removeEventListener('pointerup', this.onPointerUpBound);
    dom.removeEventListener('pointermove', this.onPointerMoveBound);
    dom.removeEventListener('pointerleave', this.onPointerLeaveBound);
    dom.removeEventListener('webglcontextlost', this.onContextLostBound);
    dom.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.controls.dispose();

    this.pointGeo.dispose();
    this.pointMat.dispose();
    this.edgeGeo.dispose();
    this.edgeMat.dispose();
    this.impulseGeo.dispose();
    this.impulseMat.dispose();
    this.orbitLinkGeo.dispose();
    this.orbitLinkMat.dispose();
    this.timeSweepGeo.dispose();
    this.timeSweepMat.dispose();

    for (const sg of this.situationGroups) {
      sg.lineGeo.dispose();
      sg.lineMat.dispose();
      sg.starGeo.dispose();
      sg.starMat.dispose();
    }

    this.bloomPass.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
    this.renderer.dispose();

    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
