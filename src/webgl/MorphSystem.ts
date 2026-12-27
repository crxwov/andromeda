import * as THREE from 'three';
import type { HeroSceneIndex, HubNodeMeta } from './types';

export const PARTICLE_COUNT = 9600;
export const WEB_COMET_COUNT = 34;
export const WEB_COMET_TRAIL = 16;
export const GALAXY_COMET_COUNT = 16;
export const GALAXY_COMET_TRAIL = 24;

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

// Smooth cubic-bezier(0.16, 1, 0.3, 1) solver (Newton-Raphson)
export function cubicBezierEase(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  // Control points P1(0.16, 1.0), P2(0.3, 1.0)
  const p1x = 0.16;
  const p2x = 0.3;
  let t = x;
  for (let i = 0; i < 6; i++) {
    const mt = 1 - t;
    const cx = 3 * mt * mt * t * p1x + 3 * mt * t * t * p2x + t * t * t - x;
    const dx = 3 * mt * mt * p1x + 6 * mt * t * (p2x - p1x) + 3 * t * t * (1 - p2x);
    if (Math.abs(dx) < 1e-6) break;
    t = Math.max(0, Math.min(1, t - cx / dx));
  }
  const mt = 1 - t;
  return 3 * mt * mt * t * 1.0 + 3 * mt * t * t * 1.0 + t * t * t;
}

// Divergence-free-inspired 3D curl displacement for morph transitions
export function sampleCurlNoise(
  x: number,
  y: number,
  z: number,
  t: number,
  out: [number, number, number]
): void {
  const s = 0.22;
  const nx = x * s + t * 0.45;
  const ny = y * s - t * 0.38;
  const nz = z * s + t * 0.31;
  out[0] = Math.sin(ny * 1.9 + nz * 1.3) - Math.cos(nz * 1.7 - nx * 1.1);
  out[1] = Math.sin(nz * 2.1 + nx * 1.4) - Math.cos(nx * 1.6 - ny * 1.2);
  out[2] = Math.sin(nx * 1.8 + ny * 1.5) - Math.cos(ny * 1.9 - nz * 1.3);
}

interface RingParticleMeta {
  radius: number;
  angle: number;
  speed: number;
  tiltX: number;
  tiltZ: number;
  yJitter: number;
  precess: number;
  isStarfield: boolean;
  isCore: boolean;
  coreX: number;
  coreY: number;
  coreZ: number;
}

interface VortexParticleMeta {
  radius: number;
  angle: number;
  arm: number;
  yOffset: number;
  isJet: boolean;
  isCore: boolean;
  speedFactor: number;
}

interface TreeParticleMeta {
  bx: number;
  by: number;
  bz: number;
  kind: 'trunk' | 'root' | 'canopy' | 'pollen';
  swayWeight: number;
  phase: number;
  fallSpeed: number;
  fallRadius: number;
}

interface EdgeBufferData {
  positions: Float32Array;
  alphas: Float32Array;
  growths: Float32Array;
  colorMix: Float32Array;
  vertexCount: number;
  swayWeights?: Float32Array;
  basePositions?: Float32Array;
}

interface WebNode {
  x: number;
  y: number;
  z: number;
  shell: number;
  neighbors: number[];
  particleIndex: number;
  pulse: number;
}

interface WebComet {
  from: number;
  to: number;
  prev: number;
  t: number;
  speed: number;
  history: Float32Array; // WEB_COMET_TRAIL * 3
  alpha: number;
}

interface GalaxyComet {
  radius: number;
  ecc: number;
  tiltX: number;
  tiltZ: number;
  angle: number;
  speed: number;
  alpha: number;
  trailSpan: number;
}

const HUB_LABELS: Record<HeroSceneIndex, Array<{ code: string; label: string }>> = {
  0: [
    { code: 'CORE_00', label: 'CORE' },
    { code: 'ORB_01', label: 'AXIS I' },
    { code: 'ORB_02', label: 'MERIDIAN' },
    { code: 'ORB_03', label: 'ECLIPTIC' },
    { code: 'ORB_04', label: 'EPOCH' },
    { code: 'ORB_05', label: 'RESONANCE' },
    { code: 'ORB_06', label: 'APHELION' },
    { code: 'ORB_07', label: 'VECTOR' },
    { code: 'ORB_08', label: 'HORIZON' },
    { code: 'ORB_09', label: 'CLUSTER A' },
    { code: 'ORB_10', label: 'CLUSTER B' },
    { code: 'ORB_11', label: 'ZENITH' },
    { code: 'ORB_12', label: 'NADIR' },
    { code: 'ORB_13', label: 'FLUX' },
    { code: 'ORB_14', label: 'PERIHELION' },
    { code: 'ORB_15', label: 'ORBIT IX' },
    { code: 'ORB_16', label: 'DRIFT' },
    { code: 'ORB_17', label: 'PHASE' },
  ],
  1: [
    { code: 'SYN_00', label: 'NUCLEUS' },
    { code: 'SYN_01', label: 'SYNAPSE' },
    { code: 'SYN_02', label: 'BRIDGE' },
    { code: 'SYN_03', label: 'LATTICE' },
    { code: 'SYN_04', label: 'NEXUS' },
    { code: 'SYN_05', label: 'PULSE' },
    { code: 'SYN_06', label: 'VERTEX A' },
    { code: 'SYN_07', label: 'VERTEX B' },
    { code: 'SYN_08', label: 'TRACE' },
    { code: 'SYN_09', label: 'ECHO' },
    { code: 'SYN_10', label: 'NODE IV' },
    { code: 'SYN_11', label: 'ARC' },
    { code: 'SYN_12', label: 'TENSOR' },
    { code: 'SYN_13', label: 'SIGNAL' },
    { code: 'SYN_14', label: 'MATRIX' },
    { code: 'SYN_15', label: 'RELAY' },
    { code: 'SYN_16', label: 'FIELD' },
    { code: 'SYN_17', label: 'LINK' },
  ],
  2: [
    { code: 'VTX_00', label: 'SINGULARITY' },
    { code: 'VTX_01', label: 'SPIRAL I' },
    { code: 'VTX_02', label: 'SPIRAL II' },
    { code: 'VTX_03', label: 'EVENT RIM' },
    { code: 'VTX_04', label: 'SHEAR' },
    { code: 'VTX_05', label: 'CURRENT' },
    { code: 'VTX_06', label: 'THROAT' },
    { code: 'VTX_07', label: 'ARM ALPHA' },
    { code: 'VTX_08', label: 'ARM BETA' },
    { code: 'VTX_09', label: 'ACCRETION' },
    { code: 'VTX_10', label: 'JET N' },
    { code: 'VTX_11', label: 'JET S' },
    { code: 'VTX_12', label: 'FLOW' },
    { code: 'VTX_13', label: 'WAKE' },
    { code: 'VTX_14', label: 'TORQUE' },
    { code: 'VTX_15', label: 'GRADIENT' },
  ],
  3: [
    { code: 'TR_00', label: 'HEARTWOOD' },
    { code: 'TR_01', label: 'CROWN' },
    { code: 'TR_02', label: 'ROOTS' },
    { code: 'TR_03', label: 'CANOPY E' },
    { code: 'TR_04', label: 'CANOPY W' },
    { code: 'TR_05', label: 'LIMB I' },
    { code: 'TR_06', label: 'LIMB II' },
    { code: 'TR_07', label: 'LIMB III' },
    { code: 'TR_08', label: 'FROST' },
    { code: 'TR_09', label: 'SPORE' },
    { code: 'TR_10', label: 'SAP FLOW' },
    { code: 'TR_11', label: 'RIPPLE' },
    { code: 'TR_12', label: 'APEX' },
    { code: 'TR_13', label: 'BOUGH' },
    { code: 'TR_14', label: 'TWIG' },
    { code: 'TR_15', label: 'BLOOM' },
  ],
};

function rotateEulerXZ(
  x: number,
  y: number,
  z: number,
  tiltX: number,
  tiltZ: number,
  out: [number, number, number]
): void {
  const cx = Math.cos(tiltX);
  const sx = Math.sin(tiltX);
  const y1 = y * cx - z * sx;
  const z1 = y * sx + z * cx;
  const cz = Math.cos(tiltZ);
  const sz = Math.sin(tiltZ);
  out[0] = x * cz - y1 * sz;
  out[1] = x * sz + y1 * cz;
  out[2] = z1;
}

export class MorphSystem {
  // Static target arrays per scene (4 x PARTICLE_COUNT)
  public readonly basePos: Float32Array[] = [];
  public readonly baseSizes: Float32Array[] = [];
  public readonly baseTypes: Float32Array[] = [];
  public readonly baseAlphas: Float32Array[] = [];
  public readonly baseColorMix: Float32Array[] = [];
  public readonly baseGrowth: Float32Array[] = [];
  public readonly phases: Float32Array;

  // Live GPU-bound attributes
  public readonly livePos = new Float32Array(PARTICLE_COUNT * 3);
  public readonly liveVel = new Float32Array(PARTICLE_COUNT * 3);
  public readonly liveSize = new Float32Array(PARTICLE_COUNT);
  public readonly liveType = new Float32Array(PARTICLE_COUNT);
  public readonly liveAlpha = new Float32Array(PARTICLE_COUNT);
  public readonly liveColorMix = new Float32Array(PARTICLE_COUNT);
  public readonly liveGrowth = new Float32Array(PARTICLE_COUNT);
  public readonly livePulse = new Float32Array(PARTICLE_COUNT);

  // Morph transition buffers
  private readonly fromPos = new Float32Array(PARTICLE_COUNT * 3);
  private readonly fromSize = new Float32Array(PARTICLE_COUNT);
  private readonly fromAlpha = new Float32Array(PARTICLE_COUNT);
  private readonly fromColorMix = new Float32Array(PARTICLE_COUNT);
  private readonly fromGrowth = new Float32Array(PARTICLE_COUNT);
  private readonly scratchTarget = new Float32Array(PARTICLE_COUNT * 3);

  public activeScene: HeroSceneIndex = 0;
  public targetScene: HeroSceneIndex = 0;
  public morphProgress = 1;
  public morphDuration = 0.92;
  public isMorphing = false;
  public growthProgress = 1.5;
  public isRegrowing = false;

  // Scene-specific simulation data
  private readonly ringMeta: RingParticleMeta[] = [];
  private readonly vortexMeta: VortexParticleMeta[] = [];
  private readonly treeMeta: TreeParticleMeta[] = [];
  public readonly webNodes: WebNode[] = [];
  private readonly webComets: WebComet[] = [];
  private readonly galaxyComets: GalaxyComet[] = [];
  public readonly hubs: Record<HeroSceneIndex, HubNodeMeta[]> = {
    0: [],
    1: [],
    2: [],
    3: [],
  };

  // Edge line buffers per scene (ring guides / kNN web / vortex streams / tree branches)
  public readonly edges: Record<HeroSceneIndex, EdgeBufferData>;

  // Comet trail live buffers (reused for Scene 0 + Scene 1 comets)
  public readonly maxCometVertices = Math.max(
    WEB_COMET_COUNT * (WEB_COMET_TRAIL - 1) * 2,
    GALAXY_COMET_COUNT * (GALAXY_COMET_TRAIL - 1) * 2
  );
  public readonly cometPositions = new Float32Array(this.maxCometVertices * 3);
  public readonly cometTrailAttr = new Float32Array(this.maxCometVertices);
  public readonly cometAlphaAttr = new Float32Array(this.maxCometVertices);
  public activeCometVertexCount = 0;

  // Comet bright heads (points)
  public readonly maxCometHeads = Math.max(WEB_COMET_COUNT, GALAXY_COMET_COUNT);
  public readonly cometHeadPositions = new Float32Array(this.maxCometHeads * 3);
  public readonly cometHeadAlphas = new Float32Array(this.maxCometHeads);
  public activeCometHeadCount = 0;

  // Scratch vector tuple to avoid GC churn per frame
  private readonly tmp: [number, number, number] = [0, 0, 0];
  private readonly curlTmp: [number, number, number] = [0, 0, 0];

  constructor(seed = 202612) {
    const rng = mulberry32(seed);
    this.phases = new Float32Array(PARTICLE_COUNT);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      this.phases[i] = rng();
    }

    for (let s = 0; s < 4; s++) {
      this.basePos.push(new Float32Array(PARTICLE_COUNT * 3));
      this.baseSizes.push(new Float32Array(PARTICLE_COUNT));
      this.baseTypes.push(new Float32Array(PARTICLE_COUNT));
      this.baseAlphas.push(new Float32Array(PARTICLE_COUNT));
      this.baseColorMix.push(new Float32Array(PARTICLE_COUNT));
      this.baseGrowth.push(new Float32Array(PARTICLE_COUNT));
    }

    const ringEdges = this.buildSceneAndromeda(rng);
    const webEdges = this.buildSceneWeb(rng);
    const vortexEdges = this.buildSceneVortex(rng);
    const treeEdges = this.buildSceneTree(rng);

    this.edges = {
      0: ringEdges,
      1: webEdges,
      2: vortexEdges,
      3: treeEdges,
    };

    // Initialize live buffers to Scene 0 immediately
    this.copySceneToLive(0);
    this.step(0, 0.016, 1.0, 1.0, true);
  }

  /* ------------------------------------------------------------------------ */
  /* SCENE 0: ANDROMEDA — Galaxy Vault (Fibonacci Core + 9 Clustered Rings)   */
  /* ------------------------------------------------------------------------ */
  private buildSceneAndromeda(rng: () => number): EdgeBufferData {
    const pos = this.basePos[0];
    const sz = this.baseSizes[0];
    const tp = this.baseTypes[0];
    const al = this.baseAlphas[0];
    const cm = this.baseColorMix[0];
    const gr = this.baseGrowth[0];

    const coreCount = 1200;
    const coronaCount = 520;
    const ringTotal = 6680;
    const golden = Math.PI * (3 - Math.sqrt(5));

    // 1. Central Fibonacci Sphere & incandescent core
    for (let i = 0; i < coreCount; i++) {
      const y = 1 - (i / (coreCount - 1)) * 2;
      const rUnit = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      const shell = i < 240 ? Math.pow(rng(), 0.72) * 1.45 : 1.9 + rng() * 0.95;
      const x = Math.cos(theta) * rUnit * shell;
      const py = y * shell;
      const z = Math.sin(theta) * rUnit * shell;
      pos[i * 3] = x;
      pos[i * 3 + 1] = py;
      pos[i * 3 + 2] = z;

      const innerHot = i < 240;
      sz[i] = innerHot ? 0.55 + rng() * 0.75 : 0.24 + rng() * 0.34;
      tp[i] = 3; // core
      al[i] = innerHot ? 0.85 + rng() * 0.15 : 0.45 + rng() * 0.45;
      cm[i] = innerHot ? 1.0 : 0.65 + rng() * 0.35;
      gr[i] = shell / 4.2;

      this.ringMeta.push({
        radius: shell,
        angle: theta,
        speed: innerHot ? 0.22 : 0.14,
        tiltX: 0,
        tiltZ: 0,
        yJitter: 0,
        precess: 0,
        isStarfield: false,
        isCore: true,
        coreX: x,
        coreY: py,
        coreZ: z,
      });
    }

    // 2. Pulsating inner corona shell
    for (let k = 0; k < coronaCount; k++) {
      const i = coreCount + k;
      const u = rng() * 2 - 1;
      const th = rng() * Math.PI * 2;
      const rr = Math.sqrt(Math.max(0, 1 - u * u));
      const rad = 3.05 + Math.pow(rng(), 1.4) * 1.65;
      const x = Math.cos(th) * rr * rad;
      const y = u * rad;
      const z = Math.sin(th) * rr * rad;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      sz[i] = 0.16 + rng() * 0.28;
      tp[i] = 3;
      al[i] = 0.2 + rng() * 0.34;
      cm[i] = 0.3 + rng() * 0.5;
      gr[i] = 0.45;
      this.ringMeta.push({
        radius: rad,
        angle: th,
        speed: -0.09,
        tiltX: 0.22,
        tiltZ: -0.14,
        yJitter: 0,
        precess: 0,
        isStarfield: false,
        isCore: true,
        coreX: x,
        coreY: y,
        coreZ: z,
      });
    }

    // 3. 9 tilted concentric 3D orbital rings with star clusters & varying angular velocities
    const ringDefs = [
      { r: 4.8,  tiltX: 0.28,  tiltZ: 0.14,  speed: 0.30,  weight: 0.10, width: 0.42, clusters: 3, precess: 0.03 },
      { r: 6.2,  tiltX: -0.44, tiltZ: 0.36,  speed: -0.24, weight: 0.12, width: 0.52, clusters: 4, precess: -0.025 },
      { r: 7.7,  tiltX: 0.62,  tiltZ: -0.22, speed: 0.19,  weight: 0.13, width: 0.62, clusters: 3, precess: 0.02 },
      { r: 9.3,  tiltX: -0.18, tiltZ: -0.58, speed: 0.155, weight: 0.13, width: 0.72, clusters: 5, precess: -0.018 },
      { r: 10.9, tiltX: 0.42,  tiltZ: 0.48,  speed: -0.13, weight: 0.12, width: 0.85, clusters: 4, precess: 0.016 },
      { r: 12.6, tiltX: -0.68, tiltZ: -0.16, speed: 0.105, weight: 0.11, width: 0.92, clusters: 3, precess: -0.012 },
      { r: 14.3, tiltX: 0.16,  tiltZ: -0.42, speed: 0.088, weight: 0.11, width: 0.95, clusters: 4, precess: 0.01 },
      { r: 16.0, tiltX: -0.34, tiltZ: 0.64,  speed: -0.072, weight: 0.09, width: 1.05, clusters: 3, precess: -0.008 },
      { r: 17.8, tiltX: 0.52,  tiltZ: -0.32, speed: 0.058, weight: 0.09, width: 1.15, clusters: 5, precess: 0.007 },
    ];

    const ringEdgeList: number[] = [];
    const ringEdgeAlphas: number[] = [];
    const ringEdgeGrowth: number[] = [];
    const ringEdgeMix: number[] = [];

    let cursor = coreCount + coronaCount;
    for (let rIdx = 0; rIdx < ringDefs.length; rIdx++) {
      const def = ringDefs[rIdx];
      const count = rIdx === ringDefs.length - 1
        ? coreCount + coronaCount + ringTotal - cursor
        : Math.round(ringTotal * def.weight);

      // Guide orbital ring filament segments
      const segs = 96;
      const guideAlpha = 0.24 - rIdx * 0.014;
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * Math.PI * 2;
        const a1 = ((s + 1) / segs) * Math.PI * 2;
        rotateEulerXZ(Math.cos(a0) * def.r, 0, Math.sin(a0) * def.r, def.tiltX, def.tiltZ, this.tmp);
        ringEdgeList.push(this.tmp[0], this.tmp[1], this.tmp[2]);
        rotateEulerXZ(Math.cos(a1) * def.r, 0, Math.sin(a1) * def.r, def.tiltX, def.tiltZ, this.tmp);
        ringEdgeList.push(this.tmp[0], this.tmp[1], this.tmp[2]);

        const mod0 = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(a0 * def.clusters + rIdx * 1.4), 2);
        const mod1 = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(a1 * def.clusters + rIdx * 1.4), 2);
        ringEdgeAlphas.push(guideAlpha * mod0, guideAlpha * mod1);
        ringEdgeGrowth.push(rIdx / ringDefs.length, rIdx / ringDefs.length);
        ringEdgeMix.push(0.55 + 0.4 * (1 - rIdx / ringDefs.length), 0.55 + 0.4 * (1 - rIdx / ringDefs.length));
      }

      for (let j = 0; j < count && cursor < PARTICLE_COUNT; j++, cursor++) {
        // Non-uniform star clustering along orbit via rejection/warping
        let theta = rng() * Math.PI * 2;
        const clusterBias = Math.sin(theta * def.clusters + rIdx * 1.9);
        if (clusterBias < -0.25 && rng() < 0.58) {
          theta += (rng() - 0.5) * 0.9 + Math.PI / def.clusters;
        }
        const radJitter = (rng() - 0.5) * 2 * def.width * (rng() < 0.68 ? 0.45 : 1.0);
        const radius = def.r + radJitter;
        const yJitter = (rng() - 0.5) * (0.18 + rIdx * 0.045);

        rotateEulerXZ(Math.cos(theta) * radius, yJitter, Math.sin(theta) * radius, def.tiltX, def.tiltZ, this.tmp);
        pos[cursor * 3] = this.tmp[0];
        pos[cursor * 3 + 1] = this.tmp[1];
        pos[cursor * 3 + 2] = this.tmp[2];

        const isHeroStar = rng() < 0.045;
        const isMid = !isHeroStar && rng() < 0.28;
        sz[cursor] = isHeroStar ? 0.68 + rng() * 0.58 : isMid ? 0.26 + rng() * 0.24 : 0.11 + rng() * 0.16;
        tp[cursor] = isHeroStar ? 2 : isMid ? 1 : 0;
        al[cursor] = isHeroStar ? 0.95 : isMid ? 0.52 + rng() * 0.34 : 0.22 + rng() * 0.38;
        cm[cursor] = isHeroStar ? 1.0 : 0.3 + rng() * 0.65;
        gr[cursor] = (radius - 4.0) / 15.0;

        this.ringMeta.push({
          radius,
          angle: theta,
          speed: def.speed * (0.9 + rng() * 0.22),
          tiltX: def.tiltX,
          tiltZ: def.tiltZ,
          yJitter,
          precess: def.precess,
          isStarfield: false,
          isCore: false,
          coreX: 0,
          coreY: 0,
          coreZ: 0,
        });
      }
    }

    // 4. Deep-space starfield shell
    for (let i = cursor; i < PARTICLE_COUNT; i++) {
      const u = rng() * 2 - 1;
      const th = rng() * Math.PI * 2;
      const rr = Math.sqrt(Math.max(0, 1 - u * u));
      const rad = 20 + rng() * 26;
      pos[i * 3] = Math.cos(th) * rr * rad;
      pos[i * 3 + 1] = u * rad * 0.78;
      pos[i * 3 + 2] = Math.sin(th) * rr * rad;
      sz[i] = 0.09 + rng() * 0.18;
      tp[i] = 0;
      al[i] = 0.12 + rng() * 0.28;
      cm[i] = rng() * 0.45;
      gr[i] = 0.95;

      this.ringMeta.push({
        radius: rad,
        angle: th,
        speed: 0.008 + rng() * 0.012,
        tiltX: 0,
        tiltZ: 0,
        yJitter: pos[i * 3 + 1],
        precess: 0,
        isStarfield: true,
        isCore: false,
        coreX: 0,
        coreY: 0,
        coreZ: 0,
      });
    }

    // 5. Outer orbital sweeping comets
    for (let c = 0; c < GALAXY_COMET_COUNT; c++) {
      const def = ringDefs[(c + 2) % ringDefs.length];
      this.galaxyComets.push({
        radius: def.r + 0.65 + rng() * 2.1,
        ecc: 0.9 + rng() * 0.18,
        tiltX: def.tiltX + (rng() - 0.5) * 0.25,
        tiltZ: def.tiltZ + (rng() - 0.5) * 0.25,
        angle: rng() * Math.PI * 2,
        speed: (0.48 + rng() * 0.52) * (c % 2 === 0 ? 1 : -1),
        alpha: 0.72 + rng() * 0.28,
        trailSpan: 0.42 + rng() * 0.34,
      });
    }

    // 6. Pick interactive hubs for Scene 0
    const hubMeta: HubNodeMeta[] = [];
    const labels = HUB_LABELS[0];
    // Core hub
    hubMeta.push({
      id: 'and-0',
      code: labels[0].code,
      label: labels[0].label,
      particleIndex: 0,
      scene: 0,
      neighbors: [1, 2, 3, 4, 5],
      tier: 'core',
    });
    const stride = Math.floor(ringTotal / (labels.length - 1));
    for (let h = 1; h < labels.length; h++) {
      const pIdx = coreCount + coronaCount + ((h - 1) * stride + 17) % ringTotal;
      tp[pIdx] = 2;
      sz[pIdx] = Math.max(sz[pIdx], 0.98);
      al[pIdx] = 1.0;
      const n1 = h === 1 ? labels.length - 1 : h - 1;
      const n2 = h === labels.length - 1 ? 1 : h + 1;
      const n3 = ((h + 4) % (labels.length - 1)) + 1;
      hubMeta.push({
        id: `and-${h}`,
        code: labels[h].code,
        label: labels[h].label,
        particleIndex: pIdx,
        scene: 0,
        neighbors: [0, n1, n2, n3],
        tier: h < 9 ? 'primary' : 'outer',
      });
    }
    this.hubs[0] = hubMeta;

    return {
      positions: new Float32Array(ringEdgeList),
      alphas: new Float32Array(ringEdgeAlphas),
      growths: new Float32Array(ringEdgeGrowth),
      colorMix: new Float32Array(ringEdgeMix),
      vertexCount: ringEdgeList.length / 3,
    };
  }

  /* ------------------------------------------------------------------------ */
  /* SCENE 1: ПАУТИНА — Geodesic Constellation Core + 30 Edge Comets          */
  /* ------------------------------------------------------------------------ */
  private buildSceneWeb(rng: () => number): EdgeBufferData {
    const pos = this.basePos[1];
    const sz = this.baseSizes[1];
    const tp = this.baseTypes[1];
    const al = this.baseAlphas[1];
    const cm = this.baseColorMix[1];
    const gr = this.baseGrowth[1];

    const coreCount = 680;
    const golden = Math.PI * (3 - Math.sqrt(5));

    // 1. Glowing central white core
    for (let i = 0; i < coreCount; i++) {
      const y = 1 - (i / (coreCount - 1)) * 2;
      const rr = Math.sqrt(Math.max(0, 1 - y * y));
      const th = golden * i;
      const rad = Math.pow(rng(), 0.72) * 2.15;
      pos[i * 3] = Math.cos(th) * rr * rad;
      pos[i * 3 + 1] = y * rad;
      pos[i * 3 + 2] = Math.sin(th) * rr * rad;
      sz[i] = i < 180 ? 0.58 + rng() * 0.62 : 0.2 + rng() * 0.28;
      tp[i] = 3;
      al[i] = i < 180 ? 0.85 + rng() * 0.15 : 0.4 + rng() * 0.42;
      cm[i] = 0.8 + rng() * 0.2;
      gr[i] = rad / 14;
    }

    // 2. Multi-shell 3D geodesic neural nodes (380 structural nodes)
    const shells = [
      { count: 96, r: 5.3, jitter: 0.75 },
      { count: 140, r: 9.0, jitter: 1.15 },
      { count: 144, r: 12.8, jitter: 1.45 },
    ];
    let pCursor = coreCount;
    for (let sIdx = 0; sIdx < shells.length; sIdx++) {
      const sh = shells[sIdx];
      for (let k = 0; k < sh.count; k++) {
        const y = 1 - (k / Math.max(1, sh.count - 1)) * 2;
        const rr = Math.sqrt(Math.max(0, 1 - y * y));
        const th = golden * k + sIdx * 1.1;
        const rad = sh.r + (rng() - 0.5) * sh.jitter;
        const x = Math.cos(th) * rr * rad;
        const py = y * rad * (sIdx === 2 ? 0.92 : 0.97);
        const z = Math.sin(th) * rr * rad;

        pos[pCursor * 3] = x;
        pos[pCursor * 3 + 1] = py;
        pos[pCursor * 3 + 2] = z;
        sz[pCursor] = sIdx === 0 ? 0.52 + rng() * 0.34 : 0.36 + rng() * 0.28;
        tp[pCursor] = sIdx === 0 || rng() < 0.22 ? 2 : 1;
        al[pCursor] = 0.76 + rng() * 0.24;
        cm[pCursor] = 0.72 + (1 - sIdx * 0.22) * 0.28;
        gr[pCursor] = rad / 14;

        this.webNodes.push({
          x,
          y: py,
          z,
          shell: sIdx,
          neighbors: [],
          particleIndex: pCursor,
          pulse: 0,
        });
        pCursor++;
      }
    }

    // 3. k-nearest neighbors graph (k=4..5) deduplicated for razor-fine edges
    const edgeSet = new Set<string>();
    const edgePairs: Array<[number, number, number]> = [];
    for (let i = 0; i < this.webNodes.length; i++) {
      const a = this.webNodes[i];
      const dists: Array<{ j: number; d2: number }> = [];
      for (let j = 0; j < this.webNodes.length; j++) {
        if (i === j) continue;
        const b = this.webNodes[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dz = a.z - b.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 85) dists.push({ j, d2 });
      }
      dists.sort((u, v) => u.d2 - v.d2);
      const kMax = a.shell === 0 ? 5 : 4;
      for (let m = 0; m < Math.min(kMax, dists.length); m++) {
        const j = dists[m].j;
        const key = i < j ? `${i}:${j}` : `${j}:${i}`;
        if (edgeSet.has(key)) continue;
        edgeSet.add(key);
        a.neighbors.push(j);
        this.webNodes[j].neighbors.push(i);
        edgePairs.push([i, j, Math.sqrt(dists[m].d2)]);
      }
    }

    // Also tie inner shell hubs loosely into the central core
    const edgePos: number[] = [];
    const edgeAlpha: number[] = [];
    const edgeGrowth: number[] = [];
    const edgeMix: number[] = [];

    for (const [i, j, d] of edgePairs) {
      const a = this.webNodes[i];
      const b = this.webNodes[j];
      const distFade = Math.max(0.18, 1 - d / 10.5);
      edgePos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      edgeAlpha.push(0.26 * distFade + (a.shell === 0 ? 0.14 : 0), 0.22 * distFade + (b.shell === 0 ? 0.14 : 0));
      edgeGrowth.push(a.shell / 3, b.shell / 3);
      edgeMix.push(a.shell === 0 ? 0.95 : 0.45, b.shell === 0 ? 0.95 : 0.45);
    }

    for (let i = 0; i < 42; i++) {
      const n = this.webNodes[i * 2];
      if (!n) break;
      edgePos.push(0, 0, 0, n.x, n.y, n.z);
      edgeAlpha.push(0.32, 0.08);
      edgeGrowth.push(0, 0.35);
      edgeMix.push(1.0, 0.55);
    }

    // 4. Fill remaining particles along dendritic web filaments + ambient cosmic dust
    const edgeCount = edgePairs.length;
    for (let i = pCursor; i < PARTICLE_COUNT; i++) {
      if (edgeCount > 0 && rng() < 0.72) {
        const [aIdx, bIdx] = edgePairs[Math.floor(rng() * edgeCount)];
        const a = this.webNodes[aIdx];
        const b = this.webNodes[bIdx];
        const u = rng();
        const spread = 0.08 + rng() * 0.22;
        pos[i * 3] = a.x + (b.x - a.x) * u + (rng() - 0.5) * spread;
        pos[i * 3 + 1] = a.y + (b.y - a.y) * u + (rng() - 0.5) * spread;
        pos[i * 3 + 2] = a.z + (b.z - a.z) * u + (rng() - 0.5) * spread;
        sz[i] = 0.1 + rng() * 0.17;
        tp[i] = rng() < 0.2 ? 1 : 0;
        al[i] = 0.2 + rng() * 0.35;
        cm[i] = 0.35 + rng() * 0.55;
        gr[i] = 0.25 + u * 0.55;
      } else {
        const u = rng() * 2 - 1;
        const th = rng() * Math.PI * 2;
        const rr = Math.sqrt(Math.max(0, 1 - u * u));
        const rad = 14 + rng() * 24;
        pos[i * 3] = Math.cos(th) * rr * rad;
        pos[i * 3 + 1] = u * rad;
        pos[i * 3 + 2] = Math.sin(th) * rr * rad;
        sz[i] = 0.09 + rng() * 0.15;
        tp[i] = 0;
        al[i] = 0.1 + rng() * 0.22;
        cm[i] = rng() * 0.4;
        gr[i] = 0.92;
      }
    }

    // 5. Spawn 30 autonomous comets strictly traveling along k-NN graph edges
    for (let c = 0; c < WEB_COMET_COUNT; c++) {
      const startNode = Math.floor(rng() * this.webNodes.length);
      const nbs = this.webNodes[startNode].neighbors;
      const nextNode = nbs.length > 0 ? nbs[Math.floor(rng() * nbs.length)] : (startNode + 1) % this.webNodes.length;
      const history = new Float32Array(WEB_COMET_TRAIL * 3);
      const sn = this.webNodes[startNode];
      for (let s = 0; s < WEB_COMET_TRAIL; s++) {
        history[s * 3] = sn.x;
        history[s * 3 + 1] = sn.y;
        history[s * 3 + 2] = sn.z;
      }
      this.webComets.push({
        from: startNode,
        to: nextNode,
        prev: startNode,
        t: rng(),
        speed: 0.72 + rng() * 0.95,
        history,
        alpha: 0.8 + rng() * 0.2,
      });
    }

    // 6. Pick interactive hubs for Scene 1
    const labels = HUB_LABELS[1];
    const hubMeta: HubNodeMeta[] = [
      {
        id: 'web-0',
        code: labels[0].code,
        label: labels[0].label,
        particleIndex: 0,
        scene: 1,
        neighbors: [1, 2, 3, 4, 5],
        tier: 'core',
      },
    ];
    for (let h = 1; h < labels.length; h++) {
      const wIdx = Math.floor(((h - 1) / (labels.length - 1)) * this.webNodes.length);
      const wn = this.webNodes[wIdx];
      tp[wn.particleIndex] = 2;
      sz[wn.particleIndex] = 1.05;
      al[wn.particleIndex] = 1.0;
      const n1 = h === 1 ? labels.length - 1 : h - 1;
      const n2 = h === labels.length - 1 ? 1 : h + 1;
      const n3 = ((h + 5) % (labels.length - 1)) + 1;
      hubMeta.push({
        id: `web-${h}`,
        code: labels[h].code,
        label: labels[h].label,
        particleIndex: wn.particleIndex,
        scene: 1,
        neighbors: [0, n1, n2, n3],
        tier: wn.shell === 0 ? 'primary' : 'outer',
      });
    }
    this.hubs[1] = hubMeta;

    return {
      positions: new Float32Array(edgePos),
      alphas: new Float32Array(edgeAlpha),
      growths: new Float32Array(edgeGrowth),
      colorMix: new Float32Array(edgeMix),
      vertexCount: edgePos.length / 3,
    };
  }

  /* ------------------------------------------------------------------------ */
  /* SCENE 2: ВИХРЬ — 3D Logarithmic Galactic Spiral Funnel                   */
  /* ------------------------------------------------------------------------ */
  private buildSceneVortex(rng: () => number): EdgeBufferData {
    const pos = this.basePos[2];
    const sz = this.baseSizes[2];
    const tp = this.baseTypes[2];
    const al = this.baseAlphas[2];
    const cm = this.baseColorMix[2];
    const gr = this.baseGrowth[2];

    const armCount = 6;
    const coreCount = 540;
    const jetCount = 460;
    const throatY = -1.75;
    const vortexY = (r: number) => 2.4 - 4.8 * Math.exp(-r * 0.24) + (r - 8.0) * 0.12;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      if (i < coreCount) {
        const u = rng() * 2 - 1;
        const th = rng() * Math.PI * 2;
        const rr = Math.sqrt(Math.max(0, 1 - u * u));
        const rad = 0.2 + Math.pow(rng(), 0.92) * 1.65;
        const py = throatY + u * rad * 0.56;
        pos[i * 3] = Math.cos(th) * rr * rad;
        pos[i * 3 + 1] = py;
        pos[i * 3 + 2] = Math.sin(th) * rr * rad;
        sz[i] = 0.42 + rng() * 0.48;
        tp[i] = 3;
        al[i] = 0.72 + rng() * 0.28;
        cm[i] = 0.95;
        gr[i] = 0.08;
        this.vortexMeta.push({
          radius: rad,
          angle: th,
          arm: 0,
          yOffset: py,
          isJet: false,
          isCore: true,
          speedFactor: 1.4,
        });
      } else if (i < coreCount + jetCount) {
        // Vertical relativistic energy mist rising & plunging from throat
        const sign = rng() < 0.5 ? 1 : -1;
        const h = Math.pow(rng(), 1.35) * 10.5;
        const coneR = 0.22 + h * 0.13 + rng() * 0.36;
        const th = rng() * Math.PI * 2;
        const py = throatY + sign * h;
        pos[i * 3] = Math.cos(th) * coneR;
        pos[i * 3 + 1] = py;
        pos[i * 3 + 2] = Math.sin(th) * coneR;
        sz[i] = 0.13 + rng() * 0.22;
        tp[i] = 4;
        al[i] = Math.max(0.06, (1 - h / 11.2) * (0.24 + rng() * 0.26));
        cm[i] = 0.65 + rng() * 0.35;
        gr[i] = 0.15 + h / 13;
        this.vortexMeta.push({
          radius: coneR,
          angle: th,
          arm: sign > 0 ? 1 : -1,
          yOffset: py,
          isJet: true,
          isCore: false,
          speedFactor: 0.9 + rng() * 0.5,
        });
      } else {
        // Logarithmic spiral funnel disk tightly wrapped around throatY
        const arm = i % armCount;
        const u = Math.pow(rng(), 0.72); // denser toward accretion throat
        const r = 1.2 + u * 18.0;
        const armBase = (arm / armCount) * Math.PI * 2;
        const spiralTwist = Math.log(r + 0.55) * 2.65;
        const spread = (rng() - 0.5) * (0.34 + u * 1.1);
        const angle = armBase + spiralTwist + spread;
        // Funnel depression locked to exact same curve as stream filaments
        const funnelY = vortexY(r) + (rng() - 0.5) * (0.32 + u * 1.25);
        pos[i * 3] = Math.cos(angle) * r;
        pos[i * 3 + 1] = funnelY;
        pos[i * 3 + 2] = Math.sin(angle) * r;

        const isAccretion = r < 3.4;
        const isBright = rng() < 0.085 || isAccretion;
        sz[i] = isBright ? 0.34 + rng() * 0.36 : 0.14 + rng() * 0.22;
        tp[i] = isBright ? 1 : 0;
        al[i] = Math.max(0.14, (1 - u * 0.48) * (0.42 + rng() * 0.52));
        cm[i] = Math.max(0.15, 1 - u * 0.76);
        gr[i] = u;

        this.vortexMeta.push({
          radius: r,
          angle,
          arm,
          yOffset: funnelY,
          isJet: false,
          isCore: false,
          speedFactor: 0.88 + rng() * 0.24,
        });
      }
    }

    // Streamline filaments spiraling down into the exact funnel throat
    const edgePos: number[] = [];
    const edgeAlpha: number[] = [];
    const edgeGrowth: number[] = [];
    const edgeMix: number[] = [];
    const streamCount = 26;
    const segs = 52;
    for (let s = 0; s < streamCount; s++) {
      const startA = (s / streamCount) * Math.PI * 2;
      for (let k = 0; k < segs; k++) {
        const u0 = k / segs;
        const u1 = (k + 1) / segs;
        const r0 = 1.35 + u0 * 17.2;
        const r1 = 1.35 + u1 * 17.2;
        const a0 = startA + Math.log(r0 + 0.55) * 2.65;
        const a1 = startA + Math.log(r1 + 0.55) * 2.65;
        const y0 = vortexY(r0);
        const y1 = vortexY(r1);
        edgePos.push(Math.cos(a0) * r0, y0, Math.sin(a0) * r0, Math.cos(a1) * r1, y1, Math.sin(a1) * r1);
        edgeAlpha.push(0.26 * (1 - u0 * 0.7), 0.26 * (1 - u1 * 0.7));
        edgeGrowth.push(u0, u1);
        edgeMix.push(1 - u0 * 0.65, 1 - u1 * 0.65);
      }
    }

    const labels = HUB_LABELS[2];
    const hubMeta: HubNodeMeta[] = [
      {
        id: 'vtx-0',
        code: labels[0].code,
        label: labels[0].label,
        particleIndex: 0,
        scene: 2,
        neighbors: [1, 2, 3, 4, 5],
        tier: 'core',
      },
    ];
    for (let h = 1; h < labels.length; h++) {
      const pIdx = coreCount + jetCount + Math.floor(((h - 1) / (labels.length - 1)) * (PARTICLE_COUNT - coreCount - jetCount) * 0.85);
      tp[pIdx] = 2;
      sz[pIdx] = 0.96;
      al[pIdx] = 1.0;
      const n1 = h === 1 ? labels.length - 1 : h - 1;
      const n2 = h === labels.length - 1 ? 1 : h + 1;
      hubMeta.push({
        id: `vtx-${h}`,
        code: labels[h].code,
        label: labels[h].label,
        particleIndex: pIdx,
        scene: 2,
        neighbors: [0, n1, n2],
        tier: h < 8 ? 'primary' : 'outer',
      });
    }
    this.hubs[2] = hubMeta;

    return {
      positions: new Float32Array(edgePos),
      alphas: new Float32Array(edgeAlpha),
      growths: new Float32Array(edgeGrowth),
      colorMix: new Float32Array(edgeMix),
      vertexCount: edgePos.length / 3,
    };
  }

  /* ------------------------------------------------------------------------ */
  /* SCENE 3: ДЕРЕВО — Procedural 8-level Recursive 3D World Tree             */
  /* ------------------------------------------------------------------------ */
  private buildSceneTree(rng: () => number): EdgeBufferData {
    const pos = this.basePos[3];
    const sz = this.baseSizes[3];
    const tp = this.baseTypes[3];
    const al = this.baseAlphas[3];
    const cm = this.baseColorMix[3];
    const gr = this.baseGrowth[3];

    const groundY = -8.6;
    const edgePos: number[] = [];
    const edgeAlpha: number[] = [];
    const edgeGrowth: number[] = [];
    const edgeMix: number[] = [];
    const edgeSway: number[] = [];

    const branchTips: Array<{ x: number; y: number; z: number; depth: number; g: number }> = [];
    const trunkSamples: Array<{ x: number; y: number; z: number; g: number }> = [];

    const pushCurveSegments = (
      curve: THREE.CatmullRomCurve3,
      segs: number,
      alpha0: number,
      alpha1: number,
      g0: number,
      g1: number,
      mix0: number,
      mix1: number,
      recordTrunk = false
    ) => {
      const pts = curve.getPoints(segs);
      for (let i = 0; i < segs; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const u0 = i / segs;
        const u1 = (i + 1) / segs;
        edgePos.push(a.x, a.y, a.z, b.x, b.y, b.z);
        edgeAlpha.push(alpha0 + (alpha1 - alpha0) * u0, alpha0 + (alpha1 - alpha0) * u1);
        edgeGrowth.push(g0 + (g1 - g0) * u0, g0 + (g1 - g0) * u1);
        edgeMix.push(mix0 + (mix1 - mix0) * u0, mix0 + (mix1 - mix0) * u1);
        const s0 = Math.max(0, (a.y - groundY - 2.0) / 17.5);
        const s1 = Math.max(0, (b.y - groundY - 2.0) / 17.5);
        edgeSway.push(s0 * s0, s1 * s1);
        if (recordTrunk) {
          trunkSamples.push({ x: a.x, y: a.y, z: a.z, g: g0 + (g1 - g0) * u0 });
        }
      }
    };

    // Organic braided central trunk streams converging smoothly into primary bough forks
    const trunkHeight = 6.2;
    const braidCount = 9;
    const crownAnchor = new THREE.Vector3(0, groundY + trunkHeight, 0);
    for (let b = 0; b < braidCount; b++) {
      const ang0 = (b / braidCount) * Math.PI * 2;
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 6; s++) {
        const u = s / 6;
        // Smooth flared base tapering organically toward waist then subtly fanning into crown
        const flare = Math.pow(1 - u, 2.3) * 1.15 + 0.16 + Math.pow(u, 3.0) * 0.42;
        const swirl = ang0 + u * 1.95 + Math.sin(u * 3.0 + b * 0.8) * 0.15;
        pts.push(new THREE.Vector3(
          Math.cos(swirl) * flare + Math.sin(u * 2.2) * 0.14,
          groundY + u * trunkHeight,
          Math.sin(swirl) * flare + Math.cos(u * 2.0) * 0.12
        ));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      pushCurveSegments(curve, 18, 0.88, 0.82, 0.0, 0.26, 1.0, 0.9, true);
    }

    // Organic root tendrils flaring along ground ripple plane
    const rootCount = 14;
    for (let r = 0; r < rootCount; r++) {
      const ang = (r / rootCount) * Math.PI * 2 + (rng() - 0.5) * 0.18;
      const len = 3.4 + rng() * 4.8;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ang) * 0.48, groundY + 1.55, Math.sin(ang) * 0.48),
        new THREE.Vector3(Math.cos(ang + 0.14) * len * 0.36, groundY + 0.38, Math.sin(ang + 0.14) * len * 0.36),
        new THREE.Vector3(Math.cos(ang - 0.1) * len * 0.72, groundY + 0.06, Math.sin(ang - 0.1) * len * 0.72),
        new THREE.Vector3(Math.cos(ang + 0.08) * len, groundY + 0.02, Math.sin(ang + 0.08) * len),
      ]);
      pushCurveSegments(curve, 10, 0.72, 0.14, 0.02, 0.24, 0.88, 0.4, true);
    }

    // Recursive branching (exact depth = 8 levels: 0..7) starting directly from 5 braided trunk boughs!
    const MAX_DEPTH = 8;
    const growBranch = (
      origin: THREE.Vector3,
      dir: THREE.Vector3,
      length: number,
      depth: number,
      gStart: number
    ) => {
      const gStep = (1 - 0.22) / MAX_DEPTH;
      const gEnd = Math.min(1.0, gStart + gStep);

      const bendAxis = new THREE.Vector3(rng() - 0.5, rng() * 0.28, rng() - 0.5).normalize();
      const mid1 = origin.clone()
        .addScaledVector(dir, length * 0.36)
        .addScaledVector(bendAxis, length * 0.15);
      const mid2 = origin.clone()
        .addScaledVector(dir, length * 0.72)
        .addScaledVector(new THREE.Vector3(-bendAxis.z, 0.08, bendAxis.x), length * 0.11);
      const end = origin.clone().addScaledVector(dir, length);
      end.y = Math.max(groundY + 2.2, Math.min(9.4, end.y));

      const curve = new THREE.CatmullRomCurve3([origin, mid1, mid2, end]);
      const segs = depth <= 2 ? 7 : depth <= 5 ? 4 : 3;
      const a0 = Math.max(0.18, 0.84 - depth * 0.082);
      const a1 = Math.max(0.12, a0 - 0.075);
      pushCurveSegments(
        curve,
        segs,
        a0,
        a1,
        gStart,
        gEnd,
        Math.max(0.32, 0.98 - depth * 0.068),
        Math.max(0.24, 0.92 - depth * 0.078),
        depth <= 2
      );

      if (depth >= 4) {
        branchTips.push({ x: end.x, y: end.y, z: end.z, depth, g: gEnd });
      }
      if (depth >= MAX_DEPTH - 1) return;

      let kids = 2;
      if (depth === 0) kids = 3;
      else if (depth === 1) kids = 2;
      else if (depth >= 5) kids = rng() < 0.72 ? 2 : 1;

      for (let k = 0; k < kids; k++) {
        const yaw = ((k / kids) * Math.PI * 2) + rng() * 1.1 + depth * 0.65;
        const spread = depth <= 1 ? 0.68 + rng() * 0.28 : 0.44 + rng() * 0.36;
        const childDir = dir.clone();
        childDir.x += Math.cos(yaw) * spread;
        childDir.z += Math.sin(yaw) * spread;
        childDir.y += (depth < 3 ? 0.16 : 0.1) + rng() * 0.18;
        childDir.normalize();
        const childLen = length * (0.72 + rng() * 0.13);
        growBranch(end, childDir, childLen, depth + 1, gEnd);
      }
    };

    // Launch 5 lush primary boughs fanning cleanly from inside the braided trunk top (symmetrical Majestic Oak!)
    const primaryBoughs = 5;
    for (let b = 0; b < primaryBoughs; b++) {
      const yaw = (b / primaryBoughs) * Math.PI * 2 + 0.28;
      const startY = b === 0 ? crownAnchor.y : crownAnchor.y - 0.55 - (b % 2) * 0.45;
      const origin = new THREE.Vector3(Math.cos(yaw) * 0.28, startY, Math.sin(yaw) * 0.28);
      const tilt = b === 0 ? 0.18 : 0.58 + (b % 2) * 0.2;
      const dir = new THREE.Vector3(
        Math.cos(yaw) * tilt,
        0.92 - tilt * 0.22,
        Math.sin(yaw) * tilt
      ).normalize();
      growBranch(origin, dir, b === 0 ? 2.95 : 2.85 + rng() * 0.45, 0, 0.2);
    }

    // Allocate particles across trunk flow, ground ripples, frosted canopy & falling pollen
    const trunkFlowCount = 1620;
    const rootRingCount = 640;
    const pollenCount = 860;
    const canopyCount = PARTICLE_COUNT - trunkFlowCount - rootRingCount - pollenCount;

    let cursor = 0;
    // Trunk flowing light stream particles
    for (let i = 0; i < trunkFlowCount; i++, cursor++) {
      const sample = trunkSamples[Math.floor(rng() * Math.max(1, trunkSamples.length))] || { x: 0, y: groundY + 3, z: 0, g: 0.15 };
      const j = 0.28 + rng() * 0.52;
      const x = sample.x + (rng() - 0.5) * j;
      const y = sample.y + (rng() - 0.5) * 0.45;
      const z = sample.z + (rng() - 0.5) * j;
      pos[cursor * 3] = x;
      pos[cursor * 3 + 1] = y;
      pos[cursor * 3 + 2] = z;
      sz[cursor] = rng() < 0.18 ? 0.42 + rng() * 0.34 : 0.15 + rng() * 0.22;
      tp[cursor] = rng() < 0.2 ? 3 : 1;
      al[cursor] = 0.42 + rng() * 0.48;
      cm[cursor] = 0.72 + rng() * 0.28;
      gr[cursor] = Math.min(0.42, sample.g);
      this.treeMeta.push({
        bx: x,
        by: y,
        bz: z,
        kind: 'trunk',
        swayWeight: Math.max(0, (y - groundY - 2) / 16) ** 2,
        phase: rng() * Math.PI * 2,
        fallSpeed: 0,
        fallRadius: 0,
      });
    }

    // Concentric ground ripple glow particles
    for (let i = 0; i < rootRingCount; i++, cursor++) {
      const ang = rng() * Math.PI * 2;
      const rChoice = [2.6, 5.2, 7.8, 10.6][i % 4];
      const rad = rChoice + (rng() - 0.5) * 0.85;
      const x = Math.cos(ang) * rad;
      const y = groundY + 0.04 + rng() * 0.12;
      const z = Math.sin(ang) * rad;
      pos[cursor * 3] = x;
      pos[cursor * 3 + 1] = y;
      pos[cursor * 3 + 2] = z;
      sz[cursor] = 0.14 + rng() * 0.22;
      tp[cursor] = 4;
      al[cursor] = 0.24 + (1 - rad / 12.2) * 0.4;
      cm[cursor] = 0.45 + rng() * 0.45;
      gr[cursor] = rad / 13.0;
      this.treeMeta.push({
        bx: x,
        by: y,
        bz: z,
        kind: 'root',
        swayWeight: 0,
        phase: rng() * Math.PI * 2,
        fallSpeed: 0,
        fallRadius: rad,
      });
    }

    // Frosted crystalline canopy clustered tightly around recursive branch tips
    for (let i = 0; i < canopyCount; i++, cursor++) {
      const tip = branchTips[Math.floor(rng() * Math.max(1, branchTips.length))] || { x: 0, y: 4, z: 0, depth: 7, g: 0.9 };
      const u = rng() * 2 - 1;
      const th = rng() * Math.PI * 2;
      const rr = Math.sqrt(Math.max(0, 1 - u * u));
      const clusterR = Math.pow(rng(), 0.72) * (tip.depth >= 6 ? 2.15 : 1.55);
      const x = tip.x + Math.cos(th) * rr * clusterR;
      const y = tip.y + u * clusterR * 0.68;
      const z = tip.z + Math.sin(th) * rr * clusterR;
      pos[cursor * 3] = x;
      pos[cursor * 3 + 1] = y;
      pos[cursor * 3 + 2] = z;

      const isSparkle = rng() < 0.085;
      sz[cursor] = isSparkle ? 0.56 + rng() * 0.42 : 0.18 + rng() * 0.28;
      tp[cursor] = isSparkle ? 2 : 4;
      al[cursor] = isSparkle ? 0.92 : 0.42 + rng() * 0.46;
      cm[cursor] = 0.4 + rng() * 0.6;
      gr[cursor] = Math.max(0.28, Math.min(1.0, tip.g + (rng() - 0.5) * 0.08));

      const swayW = Math.max(0.05, (y - groundY - 2) / 18);
      this.treeMeta.push({
        bx: x,
        by: y,
        bz: z,
        kind: 'canopy',
        swayWeight: swayW * swayW,
        phase: rng() * Math.PI * 2,
        fallSpeed: 0,
        fallRadius: 0,
      });
    }

    // Drifting falling luminous pollen & frost motes
    for (let i = 0; i < pollenCount && cursor < PARTICLE_COUNT; i++, cursor++) {
      const tip = branchTips[Math.floor(rng() * Math.max(1, branchTips.length))] || { x: 0, y: 6, z: 0, depth: 7, g: 0.95 };
      const y = groundY + rng() * (tip.y - groundY + 1.0);
      const x = tip.x * (0.4 + rng() * 0.85) + (rng() - 0.5) * 2.5;
      const z = tip.z * (0.4 + rng() * 0.85) + (rng() - 0.5) * 2.5;
      pos[cursor * 3] = x;
      pos[cursor * 3 + 1] = y;
      pos[cursor * 3 + 2] = z;
      sz[cursor] = 0.16 + rng() * 0.24;
      tp[cursor] = 4;
      al[cursor] = 0.28 + rng() * 0.48;
      cm[cursor] = 0.85 + rng() * 0.15;
      gr[cursor] = 0.55 + rng() * 0.45;
      this.treeMeta.push({
        bx: x,
        by: tip.y + 0.5,
        bz: z,
        kind: 'pollen',
        swayWeight: 1.0,
        phase: rng() * Math.PI * 2,
        fallSpeed: 0.55 + rng() * 1.15,
        fallRadius: 0.4 + rng() * 1.2,
      });
    }

    // Interactive hub nodes for Tree
    const labels = HUB_LABELS[3];
    const hubMeta: HubNodeMeta[] = [
      {
        id: 'tree-0',
        code: labels[0].code,
        label: labels[0].label,
        particleIndex: 120,
        scene: 3,
        neighbors: [1, 2, 3, 4, 5],
        tier: 'core',
      },
    ];
    for (let h = 1; h < labels.length; h++) {
      let pIdx: number;
      if (h === 2) {
        pIdx = trunkFlowCount + 24;
      } else {
        pIdx = trunkFlowCount + rootRingCount + Math.floor(((h - 1) / labels.length) * canopyCount * 0.9);
      }
      tp[pIdx] = 2;
      sz[pIdx] = 0.98;
      al[pIdx] = 1.0;
      const n1 = h === 1 ? labels.length - 1 : h - 1;
      const n2 = h === labels.length - 1 ? 1 : h + 1;
      hubMeta.push({
        id: `tree-${h}`,
        code: labels[h].code,
        label: labels[h].label,
        particleIndex: pIdx,
        scene: 3,
        neighbors: [0, n1, n2],
        tier: h < 7 ? 'primary' : 'outer',
      });
    }
    this.hubs[3] = hubMeta;

    return {
      positions: new Float32Array(edgePos),
      alphas: new Float32Array(edgeAlpha),
      growths: new Float32Array(edgeGrowth),
      colorMix: new Float32Array(edgeMix),
      vertexCount: edgePos.length / 3,
      swayWeights: new Float32Array(edgeSway),
      basePositions: new Float32Array(edgePos),
    };
  }

  private copySceneToLive(scene: HeroSceneIndex): void {
    this.livePos.set(this.basePos[scene]);
    this.liveSize.set(this.baseSizes[scene]);
    this.liveType.set(this.baseTypes[scene]);
    this.liveAlpha.set(this.baseAlphas[scene]);
    this.liveColorMix.set(this.baseColorMix[scene]);
    this.liveGrowth.set(this.baseGrowth[scene]);
    this.liveVel.fill(0);
    this.livePulse.fill(0);
  }

  public setScene(next: HeroSceneIndex): void {
    if (next === this.targetScene && !this.isMorphing) return;
    this.fromPos.set(this.livePos);
    this.fromSize.set(this.liveSize);
    this.fromAlpha.set(this.liveAlpha);
    this.fromColorMix.set(this.liveColorMix);
    this.fromGrowth.set(this.liveGrowth);
    this.liveType.set(this.baseTypes[next]);
    this.activeScene = this.targetScene;
    this.targetScene = next;
    this.morphProgress = 0;
    this.isMorphing = true;

    // Keep tree fully visible during normal slide switches so users never see an empty stump.
    // The animated bottom-to-top growth wave plays on explicit REGROW button clicks.
    this.growthProgress = 1.5;
    this.isRegrowing = false;
  }

  public triggerRegrow(): void {
    if (this.targetScene !== 3) {
      this.setScene(3);
      return;
    }
    this.growthProgress = 0;
    this.isRegrowing = true;
  }

  /**
   * Advances simulation for active scene, morphing + curl noise, comets, and node impulses.
   * Returns morphBurst [0..1] for shader flair.
   */
  public step(
    time: number,
    dt: number,
    orbitSpeed: number,
    spread: number,
    showComets: boolean
  ): { morphBurst: number; streakAmount: number } {
    const safeDt = Math.min(dt, 0.05);
    let morphBurst = 0;

    // 1. Regrow wave for World Tree (snappy 1.5s cinematic reveal when triggered)
    if (this.isRegrowing) {
      this.growthProgress += safeDt * 0.78;
      if (this.growthProgress >= 1.22) {
        this.growthProgress = 1.5;
        this.isRegrowing = false;
      }
    }

    // 2. Compute live dynamic target positions for targetScene
    const tgt = this.isMorphing ? this.scratchTarget : this.livePos;
    this.computeDynamicScenePositions(this.targetScene, time, safeDt, orbitSpeed, spread, tgt);

    // 3. Apply morph easing + 3D curl noise swirl during scene transitions
    if (this.isMorphing) {
      this.morphProgress = Math.min(1, this.morphProgress + safeDt / this.morphDuration);
      const eased = cubicBezierEase(this.morphProgress);
      const swirlAmp = Math.sin(this.morphProgress * Math.PI) * 2.1;
      morphBurst = Math.sin(this.morphProgress * Math.PI);

      const tSz = this.baseSizes[this.targetScene];
      const tAl = this.baseAlphas[this.targetScene];
      const tCm = this.baseColorMix[this.targetScene];
      const tGr = this.baseGrowth[this.targetScene];

      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        const fx = this.fromPos[i3];
        const fy = this.fromPos[i3 + 1];
        const fz = this.fromPos[i3 + 2];
        const tx = tgt[i3];
        const ty = tgt[i3 + 1];
        const tz = tgt[i3 + 2];

        const bx = fx + (tx - fx) * eased;
        const by = fy + (ty - fy) * eased;
        const bz = fz + (tz - fz) * eased;

        sampleCurlNoise(bx, by, bz, time + this.phases[i] * 2.0, this.curlTmp);
        const coreDamp = Math.min(1.0, Math.sqrt(bx * bx + bz * bz) / 4.5);
        const nx = bx + this.curlTmp[0] * swirlAmp * coreDamp;
        const ny = by + this.curlTmp[1] * swirlAmp * coreDamp;
        const nz = bz + this.curlTmp[2] * swirlAmp * coreDamp;

        this.liveVel[i3] = (nx - this.livePos[i3]) * 9.0;
        this.liveVel[i3 + 1] = (ny - this.livePos[i3 + 1]) * 9.0;
        this.liveVel[i3 + 2] = (nz - this.livePos[i3 + 2]) * 9.0;

        this.livePos[i3] = nx;
        this.livePos[i3 + 1] = ny;
        this.livePos[i3 + 2] = nz;

        this.liveSize[i] = this.fromSize[i] + (tSz[i] - this.fromSize[i]) * eased;
        this.liveAlpha[i] = this.fromAlpha[i] + (tAl[i] - this.fromAlpha[i]) * eased;
        this.liveColorMix[i] = this.fromColorMix[i] + (tCm[i] - this.fromColorMix[i]) * eased;
        this.liveGrowth[i] = this.fromGrowth[i] + (tGr[i] - this.fromGrowth[i]) * eased;
      }

      if (this.morphProgress >= 1) {
        this.isMorphing = false;
        this.activeScene = this.targetScene;
        this.liveSize.set(tSz);
        this.liveAlpha.set(tAl);
        this.liveColorMix.set(tCm);
        this.liveGrowth.set(tGr);
      }
    }

    // 4. Decay node impulse pulses & update comets
    for (let i = 0; i < this.webNodes.length; i++) {
      const wn = this.webNodes[i];
      if (wn.pulse > 0.001) {
        wn.pulse = Math.max(0, wn.pulse - safeDt * 1.9);
      }
      if (this.targetScene === 1) {
        this.livePulse[wn.particleIndex] = wn.pulse;
      } else {
        this.livePulse[wn.particleIndex] *= 0.9;
      }
    }

    this.activeCometVertexCount = 0;
    this.activeCometHeadCount = 0;
    if (showComets) {
      if (this.targetScene === 0) {
        this.updateGalaxyComets(safeDt, orbitSpeed, spread);
      } else if (this.targetScene === 1) {
        this.updateWebComets(safeDt, orbitSpeed, spread);
      }
    }

    const streakAmount = this.targetScene === 2 ? 1.15 : this.isMorphing ? 0.65 * morphBurst : 0.0;
    return { morphBurst, streakAmount };
  }

  private computeDynamicScenePositions(
    scene: HeroSceneIndex,
    time: number,
    dt: number,
    orbitSpeed: number,
    spread: number,
    out: Float32Array
  ): void {
    if (scene === 0) {
      const precessTime = time * 0.28 * orbitSpeed;
      const coreRot = time * 0.14 * orbitSpeed;
      const cc = Math.cos(coreRot);
      const sc = Math.sin(coreRot);
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const m = this.ringMeta[i];
        const i3 = i * 3;
        if (m.isCore) {
          const breathe = 1.0 + 0.03 * Math.sin(time * 1.8 + this.phases[i] * 6.28);
          const rx = m.coreX * cc - m.coreZ * sc;
          const rz = m.coreX * sc + m.coreZ * cc;
          out[i3] = rx * breathe;
          out[i3 + 1] = m.coreY * breathe;
          out[i3 + 2] = rz * breathe;
          if (!this.isMorphing) {
            this.liveVel[i3] = 0;
            this.liveVel[i3 + 1] = 0;
            this.liveVel[i3 + 2] = 0;
          }
        } else if (m.isStarfield) {
          const a = m.angle + time * m.speed * orbitSpeed;
          out[i3] = Math.cos(a) * m.radius;
          out[i3 + 1] = m.yJitter;
          out[i3 + 2] = Math.sin(a) * m.radius;
          if (!this.isMorphing) {
            this.liveVel[i3] = 0;
            this.liveVel[i3 + 1] = 0;
            this.liveVel[i3 + 2] = 0;
          }
        } else {
          const r = m.radius * spread;
          const a = m.angle + time * m.speed * orbitSpeed;
          const tx = m.tiltX + Math.sin(precessTime * m.precess * 12) * 0.06;
          const tz = m.tiltZ + Math.cos(precessTime * m.precess * 10) * 0.06;
          rotateEulerXZ(Math.cos(a) * r, m.yJitter, Math.sin(a) * r, tx, tz, this.tmp);
          out[i3] = this.tmp[0];
          out[i3 + 1] = this.tmp[1];
          out[i3 + 2] = this.tmp[2];
          if (!this.isMorphing) {
            this.liveVel[i3] = 0;
            this.liveVel[i3 + 1] = 0;
            this.liveVel[i3 + 2] = 0;
          }
        }
      }
      return;
    }

    if (scene === 1) {
      const bp = this.basePos[1];
      const breathe = 1.0 + 0.015 * Math.sin(time * 1.15);
      const scale = (0.72 + 0.28 * spread) * breathe;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        out[i3] = bp[i3] * scale;
        out[i3 + 1] = bp[i3 + 1] * scale;
        out[i3 + 2] = bp[i3 + 2] * scale;
        if (!this.isMorphing) {
          this.liveVel[i3] = 0;
          this.liveVel[i3 + 1] = 0;
          this.liveVel[i3 + 2] = 0;
        }
      }
      return;
    }

    if (scene === 2) {
      // Logarithmic spiral vortex: v ~ 1/r acceleration + velocity vectors for streaks!
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const m = this.vortexMeta[i];
        const i3 = i * 3;
        if (m.isCore) {
          const a = m.angle + time * 1.15 * orbitSpeed;
          const r = m.radius;
          out[i3] = Math.cos(a) * r;
          out[i3 + 1] = m.yOffset + Math.sin(time * 2.2 + this.phases[i] * 6.28) * 0.16;
          out[i3 + 2] = Math.sin(a) * r;
          if (!this.isMorphing) {
            this.liveVel[i3] = -Math.sin(a) * r * 1.4;
            this.liveVel[i3 + 1] = 0;
            this.liveVel[i3 + 2] = Math.cos(a) * r * 1.4;
          }
        } else if (m.isJet) {
          const a = m.angle + time * 0.85 * orbitSpeed;
          const r = m.radius * (0.85 + 0.15 * spread);
          out[i3] = Math.cos(a) * r;
          out[i3 + 1] = m.yOffset + Math.sin(time * 0.9 + this.phases[i] * 6.28) * 0.35;
          out[i3 + 2] = Math.sin(a) * r;
          if (!this.isMorphing) {
            this.liveVel[i3] = 0;
            this.liveVel[i3 + 1] = m.arm * 2.4 * orbitSpeed;
            this.liveVel[i3 + 2] = 0;
          }
        } else {
          const r = m.radius * spread;
          // Real accelerated angular velocity toward center
          const omega = (1.65 * m.speedFactor * orbitSpeed) / Math.pow(m.radius + 0.9, 1.08);
          const a = m.angle + time * omega;
          const x = Math.cos(a) * r;
          const z = Math.sin(a) * r;
          const y = m.yOffset + Math.sin(a * 2.0 - time * 1.4) * (0.28 + m.radius * 0.015);
          out[i3] = x;
          out[i3 + 1] = y;
          out[i3 + 2] = z;
          if (!this.isMorphing) {
            const tangential = Math.min(8.5, omega * r * 2.2);
            this.liveVel[i3] = -Math.sin(a) * tangential;
            this.liveVel[i3 + 1] = 0.08 * Math.cos(a * 2.0);
            this.liveVel[i3 + 2] = Math.cos(a) * tangential;
          }
        }
      }
      return;
    }

    // Scene 3: World Tree (breeze sway + falling pollen + subtle root shimmer)
    const groundY = -8.6;
    const breeze = Math.sin(time * 0.75) * 0.42 + Math.sin(time * 1.32) * 0.18;
    const breezeZ = Math.cos(time * 0.62) * 0.32;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const m = this.treeMeta[i];
      const i3 = i * 3;
      if (m.kind === 'pollen') {
        const span = Math.max(8, m.by - groundY);
        const yRaw = m.by - ((time * m.fallSpeed + m.phase * span) % span);
        const swirl = time * 0.65 + m.phase;
        out[i3] = m.bx * spread + Math.sin(swirl) * m.fallRadius;
        out[i3 + 1] = yRaw;
        out[i3 + 2] = m.bz * spread + Math.cos(swirl * 0.8) * m.fallRadius;
      } else if (m.kind === 'root') {
        out[i3] = m.bx * spread;
        out[i3 + 1] = m.by + Math.sin(time * 1.8 - m.fallRadius * 0.85) * 0.06;
        out[i3 + 2] = m.bz * spread;
      } else if (m.kind === 'trunk') {
        const rise = Math.sin(time * 2.2 + m.phase) * 0.04;
        out[i3] = m.bx * (0.85 + 0.15 * spread) + breeze * m.swayWeight * 0.35;
        out[i3 + 1] = m.by + rise;
        out[i3 + 2] = m.bz * (0.85 + 0.15 * spread) + breezeZ * m.swayWeight * 0.35;
      } else {
        const local = Math.sin(time * 1.25 + m.phase) * 0.14;
        out[i3] = m.bx * spread + (breeze + local) * m.swayWeight;
        out[i3 + 1] = m.by + Math.sin(time * 0.95 + m.phase * 1.5) * 0.09 * m.swayWeight;
        out[i3 + 2] = m.bz * spread + (breezeZ + local * 0.7) * m.swayWeight;
      }
      if (!this.isMorphing) {
        this.liveVel[i3] = 0;
        this.liveVel[i3 + 1] = dt > 0 && m.kind === 'trunk' ? 0.55 : 0;
        this.liveVel[i3 + 2] = 0;
      }
    }
  }

  public updateTreeBranchSway(time: number, spread: number, outPos: Float32Array): void {
    const data = this.edges[3];
    if (!data.basePositions || !data.swayWeights) return;
    const base = data.basePositions;
    const sw = data.swayWeights;
    const breeze = Math.sin(time * 0.75) * 0.42 + Math.sin(time * 1.32) * 0.18;
    const breezeZ = Math.cos(time * 0.62) * 0.32;
    for (let i = 0; i < data.vertexCount; i++) {
      const i3 = i * 3;
      const w = sw[i];
      const sp = 0.85 + 0.15 * spread + (spread - 1.0) * Math.min(1, w * 2.0);
      outPos[i3] = base[i3] * sp + breeze * w;
      outPos[i3 + 1] = base[i3 + 1];
      outPos[i3 + 2] = base[i3 + 2] * sp + breezeZ * w;
    }
  }

  private updateGalaxyComets(dt: number, orbitSpeed: number, spread: number): void {
    let vOut = 0;
    let hOut = 0;
    for (let c = 0; c < this.galaxyComets.length; c++) {
      const cm = this.galaxyComets[c];
      cm.angle += dt * cm.speed * Math.max(0.2, orbitSpeed);
      const r = cm.radius * spread;
      const dir = cm.speed >= 0 ? 1 : -1;

      // Head point
      rotateEulerXZ(Math.cos(cm.angle) * r * cm.ecc, 0, Math.sin(cm.angle) * r, cm.tiltX, cm.tiltZ, this.tmp);
      this.cometHeadPositions[hOut * 3] = this.tmp[0];
      this.cometHeadPositions[hOut * 3 + 1] = this.tmp[1];
      this.cometHeadPositions[hOut * 3 + 2] = this.tmp[2];
      this.cometHeadAlphas[hOut] = cm.alpha;
      hOut++;

      // Arc trail segments
      for (let s = 0; s < GALAXY_COMET_TRAIL - 1; s++) {
        const f0 = s / (GALAXY_COMET_TRAIL - 1);
        const f1 = (s + 1) / (GALAXY_COMET_TRAIL - 1);
        const a0 = cm.angle - dir * f0 * cm.trailSpan;
        const a1 = cm.angle - dir * f1 * cm.trailSpan;

        rotateEulerXZ(Math.cos(a0) * r * cm.ecc, 0, Math.sin(a0) * r, cm.tiltX, cm.tiltZ, this.tmp);
        this.cometPositions[vOut * 3] = this.tmp[0];
        this.cometPositions[vOut * 3 + 1] = this.tmp[1];
        this.cometPositions[vOut * 3 + 2] = this.tmp[2];
        this.cometTrailAttr[vOut] = 1 - f0;
        this.cometAlphaAttr[vOut] = cm.alpha;
        vOut++;

        rotateEulerXZ(Math.cos(a1) * r * cm.ecc, 0, Math.sin(a1) * r, cm.tiltX, cm.tiltZ, this.tmp);
        this.cometPositions[vOut * 3] = this.tmp[0];
        this.cometPositions[vOut * 3 + 1] = this.tmp[1];
        this.cometPositions[vOut * 3 + 2] = this.tmp[2];
        this.cometTrailAttr[vOut] = 1 - f1;
        this.cometAlphaAttr[vOut] = cm.alpha;
        vOut++;
      }
    }
    this.activeCometVertexCount = vOut;
    this.activeCometHeadCount = hOut;
  }

  private updateWebComets(dt: number, orbitSpeed: number, spread: number): void {
    const scale = 0.72 + 0.28 * spread;
    let vOut = 0;
    let hOut = 0;

    for (let c = 0; c < this.webComets.length; c++) {
      const wc = this.webComets[c];
      wc.t += dt * wc.speed * Math.max(0.2, orbitSpeed);

      if (wc.t >= 1) {
        wc.t = 0;
        const arrived = this.webNodes[wc.to];
        if (arrived) {
          arrived.pulse = 1.0; // Node flash!
          const candidates = arrived.neighbors.filter((n) => n !== wc.prev);
          const pickList = candidates.length > 0 ? candidates : arrived.neighbors;
          wc.prev = wc.from;
          wc.from = wc.to;
          wc.to = pickList.length > 0
            ? pickList[Math.floor(Math.random() * pickList.length)]
            : (wc.from + 1) % this.webNodes.length;
        }
      }

      const na = this.webNodes[wc.from];
      const nb = this.webNodes[wc.to];
      if (!na || !nb) continue;

      const hx = (na.x + (nb.x - na.x) * wc.t) * scale;
      const hy = (na.y + (nb.y - na.y) * wc.t) * scale;
      const hz = (na.z + (nb.z - na.z) * wc.t) * scale;

      // Shift trail history back by 1 step
      for (let s = WEB_COMET_TRAIL - 1; s > 0; s--) {
        wc.history[s * 3] = wc.history[(s - 1) * 3];
        wc.history[s * 3 + 1] = wc.history[(s - 1) * 3 + 1];
        wc.history[s * 3 + 2] = wc.history[(s - 1) * 3 + 2];
      }
      wc.history[0] = hx;
      wc.history[1] = hy;
      wc.history[2] = hz;

      // Head point
      this.cometHeadPositions[hOut * 3] = hx;
      this.cometHeadPositions[hOut * 3 + 1] = hy;
      this.cometHeadPositions[hOut * 3 + 2] = hz;
      this.cometHeadAlphas[hOut] = wc.alpha;
      hOut++;

      // 15-segment fading edge trail
      for (let s = 0; s < WEB_COMET_TRAIL - 1; s++) {
        const f0 = s / (WEB_COMET_TRAIL - 1);
        const f1 = (s + 1) / (WEB_COMET_TRAIL - 1);
        this.cometPositions[vOut * 3] = wc.history[s * 3];
        this.cometPositions[vOut * 3 + 1] = wc.history[s * 3 + 1];
        this.cometPositions[vOut * 3 + 2] = wc.history[s * 3 + 2];
        this.cometTrailAttr[vOut] = 1 - f0;
        this.cometAlphaAttr[vOut] = wc.alpha;
        vOut++;

        this.cometPositions[vOut * 3] = wc.history[(s + 1) * 3];
        this.cometPositions[vOut * 3 + 1] = wc.history[(s + 1) * 3 + 1];
        this.cometPositions[vOut * 3 + 2] = wc.history[(s + 1) * 3 + 2];
        this.cometTrailAttr[vOut] = 1 - f1;
        this.cometAlphaAttr[vOut] = wc.alpha;
        vOut++;
      }
    }

    this.activeCometVertexCount = vOut;
    this.activeCometHeadCount = hOut;
  }
}
