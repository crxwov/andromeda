import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  BEAM_FRAGMENT_SHADER,
  BEAM_VERTEX_SHADER,
  COMET_FRAGMENT_SHADER,
  COMET_VERTEX_SHADER,
  CORE_HALO_FRAGMENT_SHADER,
  CORE_HALO_VERTEX_SHADER,
  EDGE_FRAGMENT_SHADER,
  EDGE_VERTEX_SHADER,
  PARTICLE_FRAGMENT_SHADER,
  PARTICLE_VERTEX_SHADER,
  RIPPLE_FRAGMENT_SHADER,
  RIPPLE_VERTEX_SHADER,
} from './Shaders';
import {
  MorphSystem,
  PARTICLE_COUNT,
  cubicBezierEase,
} from './MorphSystem';
import {
  DEFAULT_HUD_CONFIG,
  resolveThemePalette,
  type ExternalHubLabel,
  type HeroSceneIndex,
  type HubNodeMeta,
  type StudioHudConfig,
} from './types';

export interface CoreEngineCallbacks {
  onFpsSample?: (fps: number) => void;
  onFocusChange?: (node: HubNodeMeta | null) => void;
  onHoverChange?: (node: HubNodeMeta | null) => void;
  onContextLostChange?: (lost: boolean) => void;
}

const SCENE_CAM_PRESETS: Record<HeroSceneIndex, { pos: [number, number, number]; target: [number, number, number] }> = {
  0: { pos: [0, 7.2, 31.5], target: [0, -0.4, 0] },
  1: { pos: [0, 3.6, 28.5], target: [0, 0, 0] },
  2: { pos: [0, 12.2, 29.0], target: [0, -0.25, 0] },
  3: { pos: [0, 2.2, 34.5], target: [0, -0.35, 0] },
};

const MAX_BEAM_LINES = 8;
const BEAM_SEGS = 8;
const MAX_BEAM_VERTS = MAX_BEAM_LINES * BEAM_SEGS * 2;

export class CoreEngine {
  private readonly container: HTMLElement;
  private readonly labelLayer: HTMLElement | null;
  private readonly callbacks: CoreEngineCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly renderTarget: THREE.WebGLRenderTarget;
  private readonly fog: THREE.FogExp2;

  private readonly morph: MorphSystem;

  // GPU Objects
  private readonly particleGeo: THREE.BufferGeometry;
  private readonly particleMat: THREE.ShaderMaterial;
  private readonly particlePoints: THREE.Points;

  private readonly posAttr: THREE.BufferAttribute;
  private readonly velAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly typeAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly mixAttr: THREE.BufferAttribute;
  private readonly growthAttr: THREE.BufferAttribute;
  private readonly pulseAttr: THREE.BufferAttribute;

  private readonly edgeGroups: Record<HeroSceneIndex, THREE.LineSegments>;
  private readonly edgeMats: Record<HeroSceneIndex, THREE.ShaderMaterial>;
  private readonly treeEdgePosAttr: THREE.BufferAttribute;

  private readonly cometLineGeo: THREE.BufferGeometry;
  private readonly cometLineMat: THREE.ShaderMaterial;
  private readonly cometLineMesh: THREE.LineSegments;
  private readonly cometHeadGeo: THREE.BufferGeometry;
  private readonly cometHeadMat: THREE.ShaderMaterial;
  private readonly cometHeadMesh: THREE.Points;

  private readonly beamGeo: THREE.BufferGeometry;
  private readonly beamMat: THREE.ShaderMaterial;
  private readonly beamLines: THREE.LineSegments;
  private readonly beamPosArr = new Float32Array(MAX_BEAM_VERTS * 3);
  private readonly beamTArr = new Float32Array(MAX_BEAM_VERTS);
  private readonly beamStrengthArr = new Float32Array(MAX_BEAM_VERTS);

  private readonly coreHaloMat: THREE.ShaderMaterial;
  private readonly coreHaloMesh: THREE.Mesh;
  private readonly rippleMat: THREE.ShaderMaterial;
  private readonly rippleMesh: THREE.Mesh;

  // DOM 3D->2D label pool (zero React re-renders)
  private readonly labelPool: HTMLDivElement[] = [];
  private readonly projVec = new THREE.Vector3();
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();

  // State
  private config: StudioHudConfig = { ...DEFAULT_HUD_CONFIG };
  private paused = false;
  private disposed = false;
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private scrollParallax = 0;
  private growthCap = 1.5; // 1.5 = full glory (public hero); 0.08..1.0 = progressive seed growth in UniverseView
  private smoothedGrowth = 1.5;
  private labelsEnabled = true;
  private calmMode = false;
  private readonly reducedMotion: boolean;
  private contextLost = false;

  // Interaction & Camera fly-to
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(-99, -99);
  private pointerScreenX = -9999;
  private pointerScreenY = -9999;
  private pointerInside = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private hoveredHub: HubNodeMeta | null = null;
  private focusedHub: HubNodeMeta | null = null;
  private externalLabels: ExternalHubLabel[] | null = null;

  private flyActive = false;
  private flyT = 0;
  private flyDuration = 1.05;
  private readonly flyFromPos = new THREE.Vector3();
  private readonly flyToPos = new THREE.Vector3();
  private readonly flyFromTarget = new THREE.Vector3();
  private readonly flyToTarget = new THREE.Vector3();
  private userDragging = false;
  private resizeObserver: ResizeObserver | null = null;
  private viewportW = 1;
  private viewportH = 1;
  private enableWheelZoomPassThrough = true;

  // Bound event listeners
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerLeaveBound: () => void;
  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onWheelCaptureBound: (e: WheelEvent) => void;
  private readonly onContextLostBound: (e: Event) => void;
  private readonly onContextRestoredBound: () => void;
  private readonly onControlStartBound: () => void;
  private readonly onControlEndBound: () => void;

  constructor(
    container: HTMLElement,
    labelLayer: HTMLElement | null,
    initialScene: HeroSceneIndex,
    initialConfig: StudioHudConfig,
    callbacks: CoreEngineCallbacks = {},
    options?: { allowWheelPassThrough?: boolean }
  ) {
    this.container = container;
    this.labelLayer = labelLayer;
    this.callbacks = callbacks;
    this.config = { ...initialConfig };
    this.enableWheelZoomPassThrough = options?.allowWheelPassThrough ?? true;
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const rect = container.getBoundingClientRect();
    this.viewportW = Math.max(1, Math.round(rect.width || window.innerWidth || 1280));
    this.viewportH = Math.max(1, Math.round(rect.height || window.innerHeight || 720));

    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const theme = resolveThemePalette(this.config);

    // 1. Renderer (ACESFilmic + high-perf obsidian pipeline)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(this.viewportW, this.viewportH);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'pan-y';
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Fog & Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(theme.background);
    this.fog = new THREE.FogExp2(theme.fog, 0.0115);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(46, this.viewportW / this.viewportH, 0.1, 260);
    const preset = SCENE_CAM_PRESETS[initialScene];
    this.camera.position.set(preset.pos[0], preset.pos[1], preset.pos[2]);

    // 3. OrbitControls (smooth damping + zoom limits + auto-drift)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.enablePan = false;
    this.controls.enableRotate = true;
    this.controls.enableZoom = true;
    this.controls.minDistance = 8.5;
    this.controls.maxDistance = 56;
    this.controls.zoomSpeed = 0.72;
    this.controls.rotateSpeed = 0.65;
    this.controls.target.set(preset.target[0], preset.target[1], preset.target[2]);
    this.controls.autoRotate = this.config.autoSpin && !this.reducedMotion;
    this.controls.autoRotateSpeed = 0.42;
    this.controls.update();

    // 4. HDR EffectComposer -> RenderPass -> UnrealBloomPass -> OutputPass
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
      this.config.glow * 0.72 * theme.bloomBias,
      0.48,
      0.85
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // 5. MorphSystem (9,600 particles across all 4 scenes)
    this.morph = new MorphSystem(202612);
    if (initialScene !== 0) {
      this.morph.setScene(initialScene);
      this.morph.morphProgress = 0.99;
      this.morph.step(0, 0.05, this.config.orbitSpeed, this.config.spread, this.config.showComets);
      this.morph.morphProgress = 1;
      this.morph.isMorphing = false;
      this.morph.activeScene = initialScene;
      this.morph.growthProgress = 1.5;
      this.morph.isRegrowing = false;
    }

    // 6. Particle Points Cloud (custom GLSL + DOF + velocity streaks)
    this.particleGeo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.morph.livePos, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.velAttr = new THREE.BufferAttribute(this.morph.liveVel, 3);
    this.velAttr.setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.morph.liveSize, 1);
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.typeAttr = new THREE.BufferAttribute(this.morph.liveType, 1);
    this.typeAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.morph.liveAlpha, 1);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.mixAttr = new THREE.BufferAttribute(this.morph.liveColorMix, 1);
    this.mixAttr.setUsage(THREE.DynamicDrawUsage);
    this.growthAttr = new THREE.BufferAttribute(this.morph.liveGrowth, 1);
    this.growthAttr.setUsage(THREE.DynamicDrawUsage);
    this.pulseAttr = new THREE.BufferAttribute(this.morph.livePulse, 1);
    this.pulseAttr.setUsage(THREE.DynamicDrawUsage);

    const idxArr = new Float32Array(PARTICLE_COUNT);
    for (let i = 0; i < PARTICLE_COUNT; i++) idxArr[i] = i;

    this.particleGeo.setAttribute('position', this.posAttr);
    this.particleGeo.setAttribute('aVelocity', this.velAttr);
    this.particleGeo.setAttribute('aSize', this.sizeAttr);
    this.particleGeo.setAttribute('aPhase', new THREE.BufferAttribute(this.morph.phases, 1));
    this.particleGeo.setAttribute('aType', this.typeAttr);
    this.particleGeo.setAttribute('aAlpha', this.alphaAttr);
    this.particleGeo.setAttribute('aColorMix', this.mixAttr);
    this.particleGeo.setAttribute('aGrowth', this.growthAttr);
    this.particleGeo.setAttribute('aPulse', this.pulseAttr);
    this.particleGeo.setAttribute('aIndex', new THREE.BufferAttribute(idxArr, 1));
    this.particleGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 60);

    this.particleMat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uFocalDist: { value: 29.0 },
        uAperture: { value: 0.032 },
        uNodeSize: { value: this.config.nodeSize },
        uStreakAmount: { value: 0.0 },
        uGrowth: { value: 1.5 },
        uPulseWave: { value: 0.0 },
        uMorphBurst: { value: 0.0 },
        uHoveredIdx: { value: -1 },
        uFocusedIdx: { value: -1 },
        uColorCore: { value: new THREE.Vector3(...theme.core) },
        uColorPrimary: { value: new THREE.Vector3(...theme.primary) },
        uColorSecondary: { value: new THREE.Vector3(...theme.secondary) },
        uColorAccent: { value: new THREE.Vector3(...theme.accent) },
        uColorFrost: { value: new THREE.Vector3(...theme.frost) },
        uFogColor: { value: new THREE.Vector3(0.01, 0.01, 0.01) },
        uFogDensity: { value: 0.0115 },
        uGlow: { value: this.config.glow },
        uDimFactor: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.particlePoints = new THREE.Points(this.particleGeo, this.particleMat);
    this.particlePoints.frustumCulled = false;
    this.scene.add(this.particlePoints);

    // 7. Edge / Guide / Branch LineSegments (one per scene, crossfaded cleanly)
    const makeEdge = (sceneIdx: HeroSceneIndex) => {
      const data = this.morph.edges[sceneIdx];
      const geo = new THREE.BufferGeometry();
      const pArr = new Float32Array(data.positions);
      const pAttr = new THREE.BufferAttribute(pArr, 3);
      if (sceneIdx === 3) pAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', pAttr);
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(data.alphas, 1));
      geo.setAttribute('aGrowth', new THREE.BufferAttribute(data.growths, 1));
      geo.setAttribute('aColorMix', new THREE.BufferAttribute(data.colorMix, 1));
      const mat = new THREE.ShaderMaterial({
        vertexShader: EDGE_VERTEX_SHADER,
        fragmentShader: EDGE_FRAGMENT_SHADER,
        uniforms: {
          uGrowth: { value: 1.5 },
          uPulseWave: { value: 0 },
          uTime: { value: 0 },
          uColorPrimary: { value: new THREE.Vector3(...theme.primary) },
          uColorSecondary: { value: new THREE.Vector3(...theme.secondary) },
          uColorAccent: { value: new THREE.Vector3(...theme.accent) },
          uColorCore: { value: new THREE.Vector3(...theme.core) },
          uFogDensity: { value: 0.012 },
          uOpacity: { value: sceneIdx === initialScene ? 1.0 : 0.0 },
          uDimFactor: { value: 1.0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const lines = new THREE.LineSegments(geo, mat);
      lines.frustumCulled = false;
      this.scene.add(lines);
      return { lines, mat, pAttr };
    };

    const e0 = makeEdge(0);
    const e1 = makeEdge(1);
    const e2 = makeEdge(2);
    const e3 = makeEdge(3);
    this.edgeGroups = { 0: e0.lines, 1: e1.lines, 2: e2.lines, 3: e3.lines };
    this.edgeMats = { 0: e0.mat, 1: e1.mat, 2: e2.mat, 3: e3.mat };
    this.treeEdgePosAttr = e3.pAttr;

    // 8. Comet trails & incandescent comet heads
    this.cometLineGeo = new THREE.BufferGeometry();
    this.cometLineGeo.setAttribute('position', new THREE.BufferAttribute(this.morph.cometPositions, 3));
    this.cometLineGeo.setAttribute('aTrail', new THREE.BufferAttribute(this.morph.cometTrailAttr, 1));
    this.cometLineGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.morph.cometAlphaAttr, 1));
    this.cometLineGeo.setDrawRange(0, 0);
    this.cometLineMat = new THREE.ShaderMaterial({
      vertexShader: COMET_VERTEX_SHADER,
      fragmentShader: COMET_FRAGMENT_SHADER,
      uniforms: {
        uColorCore: { value: new THREE.Vector3(...theme.core) },
        uColorAccent: { value: new THREE.Vector3(...theme.accent) },
        uFogDensity: { value: 0.011 },
        uOpacity: { value: 0.95 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.cometLineMesh = new THREE.LineSegments(this.cometLineGeo, this.cometLineMat);
    this.cometLineMesh.frustumCulled = false;
    this.scene.add(this.cometLineMesh);

    const headSizes = new Float32Array(this.morph.maxCometHeads);
    const headPhases = new Float32Array(this.morph.maxCometHeads);
    const headTypes = new Float32Array(this.morph.maxCometHeads);
    const headMix = new Float32Array(this.morph.maxCometHeads);
    const headGrowth = new Float32Array(this.morph.maxCometHeads);
    const headPulse = new Float32Array(this.morph.maxCometHeads);
    const headIdx = new Float32Array(this.morph.maxCometHeads);
    headIdx.fill(-10);
    const headVel = new Float32Array(this.morph.maxCometHeads * 3);
    headSizes.fill(1.05);
    headTypes.fill(3.0);
    headMix.fill(1.0);
    headGrowth.fill(0.0);

    this.cometHeadGeo = new THREE.BufferGeometry();
    this.cometHeadGeo.setAttribute('position', new THREE.BufferAttribute(this.morph.cometHeadPositions, 3));
    this.cometHeadGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.morph.cometHeadAlphas, 1));
    this.cometHeadGeo.setAttribute('aSize', new THREE.BufferAttribute(headSizes, 1));
    this.cometHeadGeo.setAttribute('aPhase', new THREE.BufferAttribute(headPhases, 1));
    this.cometHeadGeo.setAttribute('aType', new THREE.BufferAttribute(headTypes, 1));
    this.cometHeadGeo.setAttribute('aColorMix', new THREE.BufferAttribute(headMix, 1));
    this.cometHeadGeo.setAttribute('aGrowth', new THREE.BufferAttribute(headGrowth, 1));
    this.cometHeadGeo.setAttribute('aPulse', new THREE.BufferAttribute(headPulse, 1));
    this.cometHeadGeo.setAttribute('aIndex', new THREE.BufferAttribute(headIdx, 1));
    this.cometHeadGeo.setAttribute('aVelocity', new THREE.BufferAttribute(headVel, 3));
    this.cometHeadGeo.setDrawRange(0, 0);

    this.cometHeadMat = this.particleMat.clone();
    this.cometHeadMesh = new THREE.Points(this.cometHeadGeo, this.cometHeadMat);
    this.cometHeadMesh.frustumCulled = false;
    this.scene.add(this.cometHeadMesh);

    // 9. Hover/Focus Laser Beams (LineSegments to core & neighbor hubs)
    this.beamGeo = new THREE.BufferGeometry();
    this.beamGeo.setAttribute('position', new THREE.BufferAttribute(this.beamPosArr, 3));
    this.beamGeo.setAttribute('aT', new THREE.BufferAttribute(this.beamTArr, 1));
    this.beamGeo.setAttribute('aStrength', new THREE.BufferAttribute(this.beamStrengthArr, 1));
    this.beamGeo.setDrawRange(0, 0);
    this.beamMat = new THREE.ShaderMaterial({
      vertexShader: BEAM_VERTEX_SHADER,
      fragmentShader: BEAM_FRAGMENT_SHADER,
      uniforms: {
        uColorBeam: { value: new THREE.Vector3(...theme.beam) },
        uTime: { value: 0 },
        uBeamIntensity: { value: this.config.lightBeams },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.beamLines = new THREE.LineSegments(this.beamGeo, this.beamMat);
    this.beamLines.frustumCulled = false;
    this.scene.add(this.beamLines);

    // 10. Volumetric Core Halo billboard (faces camera cleanly)
    const haloGeo = new THREE.PlaneGeometry(13.5, 13.5);
    this.coreHaloMat = new THREE.ShaderMaterial({
      vertexShader: CORE_HALO_VERTEX_SHADER,
      fragmentShader: CORE_HALO_FRAGMENT_SHADER,
      uniforms: {
        uColorCore: { value: new THREE.Vector3(...theme.core) },
        uColorPrimary: { value: new THREE.Vector3(...theme.primary) },
        uTime: { value: 0 },
        uOpacity: { value: 0.72 },
        uGlow: { value: this.config.glow },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.coreHaloMesh = new THREE.Mesh(haloGeo, this.coreHaloMat);
    this.scene.add(this.coreHaloMesh);

    // 11. World Tree Ground Ripples plane
    const rippleGeo = new THREE.PlaneGeometry(28, 28);
    rippleGeo.rotateX(-Math.PI / 2);
    this.rippleMat = new THREE.ShaderMaterial({
      vertexShader: RIPPLE_VERTEX_SHADER,
      fragmentShader: RIPPLE_FRAGMENT_SHADER,
      uniforms: {
        uColorPrimary: { value: new THREE.Vector3(...theme.primary) },
        uColorAccent: { value: new THREE.Vector3(...theme.accent) },
        uTime: { value: 0 },
        uOpacity: { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.rippleMesh = new THREE.Mesh(rippleGeo, this.rippleMat);
    this.rippleMesh.position.set(0, -8.62, 0);
    this.scene.add(this.rippleMesh);

    // 12. DOM label pool (max 18 nodes per scene)
    if (this.labelLayer) {
      for (let i = 0; i < 18; i++) {
        const el = document.createElement('div');
        el.className = 'obs-3d-node-label';
        el.style.opacity = '0';
        this.labelLayer.appendChild(el);
        this.labelPool.push(el);
      }
    }

    // 13. Events & ResizeObserver
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerLeaveBound = this.handlePointerLeave.bind(this);
    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerUpBound = this.handlePointerUp.bind(this);
    this.onWheelCaptureBound = this.handleWheelCapture.bind(this);
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.callbacks.onContextLostChange?.(true);
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.callbacks.onContextLostChange?.(false);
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
    dom.addEventListener('wheel', this.onWheelCaptureBound, { capture: true, passive: false });
    dom.addEventListener('webglcontextlost', this.onContextLostBound);
    dom.addEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.controls.addEventListener('start', this.onControlStartBound);
    this.controls.addEventListener('end', this.onControlEndBound);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }

    this.applyConfig(this.config);
    this.lastTs = performance.now();
    this.renderFrame(this.lastTs);
    this.rafId = requestAnimationFrame(this.loop);
  }

  public setScene(next: HeroSceneIndex): void {
    if (next === this.morph.targetScene) return;
    this.morph.setScene(next);
    this.hoveredHub = null;
    this.focusedHub = null;
    this.callbacks.onHoverChange?.(null);
    this.callbacks.onFocusChange?.(null);
    this.particleMat.uniforms.uHoveredIdx.value = -1;
    this.particleMat.uniforms.uFocusedIdx.value = -1;

    // Gentle camera fly-to scene framing if not dragging
    const preset = SCENE_CAM_PRESETS[next];
    this.startFlyTo(
      new THREE.Vector3(preset.pos[0], preset.pos[1], preset.pos[2]),
      new THREE.Vector3(preset.target[0], preset.target[1], preset.target[2]),
      1.25
    );
  }

  public triggerRegrow(): void {
    this.morph.triggerRegrow();
    const preset = SCENE_CAM_PRESETS[3];
    this.startFlyTo(
      new THREE.Vector3(preset.pos[0], preset.pos[1], preset.pos[2]),
      new THREE.Vector3(preset.target[0], preset.target[1], preset.target[2]),
      1.15
    );
  }

  public resetView(): void {
    this.focusedHub = null;
    this.callbacks.onFocusChange?.(null);
    this.particleMat.uniforms.uFocusedIdx.value = -1;
    const preset = SCENE_CAM_PRESETS[this.morph.targetScene];
    this.startFlyTo(
      new THREE.Vector3(preset.pos[0], preset.pos[1], preset.pos[2]),
      new THREE.Vector3(preset.target[0], preset.target[1], preset.target[2]),
      0.95
    );
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setScrollParallax(progress: number): void {
    this.scrollParallax = Math.max(0, Math.min(1, progress));
  }

  public setGrowthCap(cap: number): void {
    this.growthCap = Math.max(0.06, Math.min(1.5, cap));
  }

  public setLabelsEnabled(enabled: boolean): void {
    this.labelsEnabled = enabled;
    if (!enabled && this.labelPool.length > 0) {
      for (const el of this.labelPool) el.style.opacity = '0';
    }
  }

  public setCalmMode(calm: boolean): void {
    this.calmMode = calm;
    if (calm) {
      this.hoveredHub = null;
      this.focusedHub = null;
      this.particleMat.uniforms.uHoveredIdx.value = -1;
      this.beamGeo.setDrawRange(0, 0);
      this.renderer.domElement.style.cursor = 'grab';
    }
    this.applyConfig(this.config);
  }

  public setExternalHubLabels(items: ExternalHubLabel[] | null): void {
    this.externalLabels = items && items.length > 0 ? items : null;
  }

  private resolveHubDisplay(hub: HubNodeMeta, index: number): { code: string; label: string; externalId?: string } {
    if (this.externalLabels && this.externalLabels.length > 0) {
      const ext = this.externalLabels[index % this.externalLabels.length];
      if (ext) {
        return {
          code: ext.code,
          label: ext.label.length > 18 ? `${ext.label.slice(0, 17)}…` : ext.label,
          externalId: ext.id,
        };
      }
    }
    return { code: hub.code, label: hub.label };
  }

  public applyConfig(cfg: StudioHudConfig): void {
    this.config = { ...cfg };
    const theme = resolveThemePalette(cfg);
    const densityNorm = THREE.MathUtils.clamp((cfg.density - 0.4) / 1.1, 0, 1);
    const drawCount = Math.round(PARTICLE_COUNT * (0.28 + densityNorm * 0.72));
    this.particleGeo.setDrawRange(0, drawCount);
    const densitySizeBoost = 0.85 + densityNorm * 0.3;

    (this.scene.background as THREE.Color).setHex(theme.background);
    this.fog.color.setHex(theme.fog);

    this.particleMat.uniforms.uColorCore.value.set(...theme.core);
    this.particleMat.uniforms.uColorPrimary.value.set(...theme.primary);
    this.particleMat.uniforms.uColorSecondary.value.set(...theme.secondary);
    this.particleMat.uniforms.uColorAccent.value.set(...theme.accent);
    this.particleMat.uniforms.uColorFrost.value.set(...theme.frost);
    this.particleMat.uniforms.uGlow.value = this.calmMode ? cfg.glow * 0.42 : cfg.glow;
    this.particleMat.uniforms.uNodeSize.value = cfg.nodeSize * densitySizeBoost * (this.calmMode ? 0.72 : 1.0);

    // Sync comet head shader colors & glow
    this.cometHeadMat.uniforms.uColorCore.value.set(...theme.core);
    this.cometHeadMat.uniforms.uColorPrimary.value.set(...theme.primary);
    this.cometHeadMat.uniforms.uColorAccent.value.set(...theme.accent);
    this.cometHeadMat.uniforms.uGlow.value = cfg.glow * 1.15;
    this.cometHeadMat.uniforms.uNodeSize.value = cfg.nodeSize * 1.05 * densitySizeBoost;

    this.cometLineMat.uniforms.uColorCore.value.set(...theme.core);
    this.cometLineMat.uniforms.uColorAccent.value.set(...theme.accent);

    this.beamMat.uniforms.uColorBeam.value.set(...theme.beam);
    this.beamMat.uniforms.uBeamIntensity.value = cfg.lightBeams;

    this.coreHaloMat.uniforms.uColorCore.value.set(...theme.core);
    this.coreHaloMat.uniforms.uColorPrimary.value.set(...theme.primary);
    this.coreHaloMat.uniforms.uGlow.value = cfg.glow;

    this.rippleMat.uniforms.uColorPrimary.value.set(...theme.primary);
    this.rippleMat.uniforms.uColorAccent.value.set(...theme.accent);

    for (const s of [0, 1, 2, 3] as HeroSceneIndex[]) {
      const em = this.edgeMats[s];
      em.uniforms.uColorPrimary.value.set(...theme.primary);
      em.uniforms.uColorSecondary.value.set(...theme.secondary);
      em.uniforms.uColorAccent.value.set(...theme.accent);
      em.uniforms.uColorCore.value.set(...theme.core);
    }

    // Optical bloom calibration (crisp jewel cores on deep #030303 obsidian; soft non-glare in calmMode)
    if (this.calmMode) {
      this.bloomPass.strength = Math.min(0.28, cfg.glow * 0.22 * theme.bloomBias);
      this.bloomPass.radius = 0.32;
      this.bloomPass.threshold = 0.94;
    } else {
      this.bloomPass.strength = cfg.glow * 0.68 * theme.bloomBias;
      this.bloomPass.radius = 0.46;
      this.bloomPass.threshold = 0.86;
    }

    this.controls.autoRotate = cfg.autoSpin && !this.reducedMotion && !this.paused;
    this.controls.autoRotateSpeed = 0.42 * Math.max(0.25, cfg.orbitSpeed);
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

  private handleWheelCapture(e: WheelEvent): void {
    // In calmMode (Universe workspace), plain mouse wheel ALWAYS scrolls the page; Ctrl+Wheel zooms
    if (this.calmMode && !e.ctrlKey && !e.metaKey) {
      e.stopPropagation();
      return;
    }
    if (!this.enableWheelZoomPassThrough) return;
    // If page is already scrolled past hero, let page scroll freely
    if (window.scrollY > 90) {
      e.stopPropagation();
      return;
    }
    const dist = this.camera.position.distanceTo(this.controls.target);
    const scrollingDown = e.deltaY > 0;
    const scrollingUp = e.deltaY < 0;
    // At max zoom out and scrolling down -> release wheel to scroll page smoothly!
    if (scrollingDown && dist >= this.controls.maxDistance - 1.2) {
      e.stopPropagation();
      return;
    }
    // At min zoom in and scrolling up -> keep calm instead of trapping
    if (scrollingUp && dist <= this.controls.minDistance + 0.6) {
      return;
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerScreenX = e.clientX - rect.left;
    this.pointerScreenY = e.clientY - rect.top;
    this.pointerNdc.x = (this.pointerScreenX / Math.max(1, rect.width)) * 2 - 1;
    this.pointerNdc.y = -(this.pointerScreenY / Math.max(1, rect.height)) * 2 + 1;
    this.pointerInside = true;
  }

  private handlePointerLeave(): void {
    this.pointerInside = false;
    this.hoveredHub = null;
    this.particleMat.uniforms.uHoveredIdx.value = -1;
    this.renderer.domElement.style.cursor = 'grab';
    this.callbacks.onHoverChange?.(null);
  }

  private handlePointerDown(e: PointerEvent): void {
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.renderer.domElement.style.cursor = 'grabbing';
  }

  private handlePointerUp(e: PointerEvent): void {
    this.renderer.domElement.style.cursor = this.hoveredHub ? 'pointer' : 'grab';
    const moved = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
    if (moved > 6) return;

    this.handlePointerMove(e);
    const hit = this.pickHubNode();
    if (hit) {
      const hubIdx = this.morph.hubs[this.morph.targetScene].indexOf(hit);
      const disp = this.resolveHubDisplay(hit, Math.max(0, hubIdx));
      const enriched: HubNodeMeta = {
        ...hit,
        code: disp.code,
        label: disp.label,
        externalId: disp.externalId,
      };
      this.focusedHub = enriched;
      this.particleMat.uniforms.uFocusedIdx.value = hit.particleIndex;
      this.callbacks.onFocusChange?.(enriched);

      const i3 = hit.particleIndex * 3;
      const target = new THREE.Vector3(
        this.morph.livePos[i3],
        this.morph.livePos[i3 + 1],
        this.morph.livePos[i3 + 2]
      );
      const dir = this.camera.position.clone().sub(target).normalize();
      if (dir.lengthSq() < 0.01) dir.set(0, 0.25, 1).normalize();
      const camPos = target.clone().addScaledVector(dir, hit.tier === 'core' ? 14.5 : 10.5);
      this.startFlyTo(camPos, target, 0.95);
    }
  }

  private pickHubNode(): HubNodeMeta | null {
    if (this.calmMode || !this.pointerInside) return null;
    const hubs = this.morph.hubs[this.morph.targetScene];
    if (!hubs || hubs.length === 0) return null;

    // Raycaster sync (formal ray check)
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    let best: HubNodeMeta | null = null;
    let bestScore = 30; // forgiving 30px hit radius on glowing hubs
    for (let i = 0; i < hubs.length; i++) {
      const h = hubs[i];
      if (this.smoothedGrowth < 1.0 && this.morph.liveGrowth[h.particleIndex] > this.smoothedGrowth - 0.04) {
        continue;
      }
      const i3 = h.particleIndex * 3;
      this.projVec.set(
        this.morph.livePos[i3],
        this.morph.livePos[i3 + 1],
        this.morph.livePos[i3 + 2]
      );
      this.projVec.project(this.camera);
      if (this.projVec.z < -1 || this.projVec.z > 1) continue;
      const sx = (this.projVec.x * 0.5 + 0.5) * this.viewportW;
      const sy = (-this.projVec.y * 0.5 + 0.5) * this.viewportH;
      const d = Math.hypot(sx - this.pointerScreenX, sy - this.pointerScreenY);
      if (d < bestScore) {
        bestScore = d;
        best = h;
      }
    }
    return best;
  }

  private updateLaserBeams(hub: HubNodeMeta | null): void {
    if (this.calmMode || !hub || this.config.lightBeams <= 0.01) {
      this.beamGeo.setDrawRange(0, 0);
      return;
    }

    const hubs = this.morph.hubs[this.morph.targetScene];
    const h3 = hub.particleIndex * 3;
    this.tmpVecA.set(
      this.morph.livePos[h3],
      this.morph.livePos[h3 + 1],
      this.morph.livePos[h3 + 2]
    );

    const targets: Array<{ pos: THREE.Vector3; strength: number }> = [];
    // Primary laser beam directly to (0,0,0) luminous core
    if (this.tmpVecA.lengthSq() > 0.25) {
      targets.push({ pos: new THREE.Vector3(0, 0, 0), strength: 1.0 });
    }
    // Beams to connected hub nodes
    for (const nIdx of hub.neighbors) {
      if (targets.length >= MAX_BEAM_LINES) break;
      const nh = hubs[nIdx];
      if (!nh || nh.particleIndex === hub.particleIndex) continue;
      const n3 = nh.particleIndex * 3;
      targets.push({
        pos: new THREE.Vector3(
          this.morph.livePos[n3],
          this.morph.livePos[n3 + 1],
          this.morph.livePos[n3 + 2]
        ),
        strength: 0.72,
      });
    }

    let v = 0;
    for (const tgt of targets) {
      this.tmpVecB.copy(tgt.pos);
      for (let s = 0; s < BEAM_SEGS; s++) {
        const t0 = s / BEAM_SEGS;
        const t1 = (s + 1) / BEAM_SEGS;
        this.beamPosArr[v * 3] = this.tmpVecA.x + (this.tmpVecB.x - this.tmpVecA.x) * t0;
        this.beamPosArr[v * 3 + 1] = this.tmpVecA.y + (this.tmpVecB.y - this.tmpVecA.y) * t0;
        this.beamPosArr[v * 3 + 2] = this.tmpVecA.z + (this.tmpVecB.z - this.tmpVecA.z) * t0;
        this.beamTArr[v] = t0;
        this.beamStrengthArr[v] = tgt.strength;
        v++;

        this.beamPosArr[v * 3] = this.tmpVecA.x + (this.tmpVecB.x - this.tmpVecA.x) * t1;
        this.beamPosArr[v * 3 + 1] = this.tmpVecA.y + (this.tmpVecB.y - this.tmpVecA.y) * t1;
        this.beamPosArr[v * 3 + 2] = this.tmpVecA.z + (this.tmpVecB.z - this.tmpVecA.z) * t1;
        this.beamTArr[v] = t1;
        this.beamStrengthArr[v] = tgt.strength;
        v++;
      }
    }

    (this.beamGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.beamGeo.attributes.aT as THREE.BufferAttribute).needsUpdate = true;
    (this.beamGeo.attributes.aStrength as THREE.BufferAttribute).needsUpdate = true;
    this.beamGeo.setDrawRange(0, v);
  }

  private updateDomLabels(): void {
    if (!this.labelLayer || this.labelPool.length === 0) return;
    if (!this.labelsEnabled || !this.config.showLabels || this.scrollParallax > 0.72) {
      for (const el of this.labelPool) el.style.opacity = '0';
      return;
    }

    const hubs = this.morph.hubs[this.morph.targetScene];
    const scrollFade = Math.max(0, 1 - this.scrollParallax * 1.4);
    const isNarrow = this.viewportW < 720;
    const maxVisible = isNarrow ? 3 : 7;
    const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
    let visibleCount = 0;

    // Safe viewport margins avoiding top nav, right inspector, and lower-third wordmark
    const minY = isNarrow ? 120 : 108;
    const maxY = this.viewportH - (isNarrow ? 260 : 215);
    const minX = 68;
    const maxX = isNarrow ? this.viewportW - 68 : this.viewportW - 290;

    // Pass 1: active hovered/focused node first so it always takes priority
    // Pass 2: remaining non-core hubs with strict 2D bounding-box anti-overlap
    const order: number[] = [];
    for (let i = 0; i < hubs.length; i++) {
      const h = hubs[i];
      if ((this.hoveredHub && h.id === this.hoveredHub.id) || (this.focusedHub && h.id === this.focusedHub.id)) {
        order.push(i);
      }
    }
    for (let i = 0; i < hubs.length; i++) {
      if (!order.includes(i)) order.push(i);
    }

    for (const el of this.labelPool) el.style.opacity = '0';

    for (let slot = 0; slot < order.length && visibleCount < maxVisible; slot++) {
      const i = order[slot];
      const hub = hubs[i];
      const el = this.labelPool[visibleCount];
      if (!hub || !el) continue;

      const isActive =
        (this.hoveredHub && this.hoveredHub.id === hub.id) ||
        (this.focusedHub && this.focusedHub.id === hub.id);

      // Keep the luminous core uncluttered unless explicitly hovered/focused
      if (hub.tier === 'core' && !isActive) continue;

      const i3 = hub.particleIndex * 3;
      this.projVec.set(
        this.morph.livePos[i3],
        this.morph.livePos[i3 + 1],
        this.morph.livePos[i3 + 2]
      );
      this.projVec.project(this.camera);

      if (this.projVec.z < -1 || this.projVec.z > 1) continue;

      const sx = (this.projVec.x * 0.5 + 0.5) * this.viewportW;
      const sy = (-this.projVec.y * 0.5 + 0.5) * this.viewportH;
      if (!isActive && (sx < minX || sx > maxX || sy < minY || sy > maxY)) continue;

      // Avoid core center zone on non-active labels
      if (!isActive && Math.hypot(sx - this.viewportW * 0.5, sy - this.viewportH * 0.45) < (isNarrow ? 96 : 120)) {
        continue;
      }

      const bw = 128;
      const bh = 22;
      let overlaps = false;
      for (const r of placed) {
        if (Math.abs(sx - r.x) < (bw + r.w) * 0.5 && Math.abs(sy - r.y) < (bh + r.h) * 0.5) {
          overlaps = true;
          break;
        }
      }
      if (overlaps && !isActive) continue;
      placed.push({ x: sx, y: sy, w: bw, h: bh });

      const depthFactor = THREE.MathUtils.clamp(1.14 - (this.projVec.z * 0.5 + 0.5) * 0.65, 0.35, 1.0);
      const scale = isActive ? 1.06 : 0.78 + depthFactor * 0.2;
      const baseOp = isActive ? 1.0 : hub.tier === 'primary' ? 0.54 : 0.36;
      const opacity = baseOp * depthFactor * scrollFade;

      const disp = this.resolveHubDisplay(hub, i);
      // UI-01: hide synthetic debug callouts (ORB_01 · AXIS I, etc.) unless bound to a real user node
      if (!disp.externalId) {
        el.style.opacity = '0';
        continue;
      }
      const cacheKey = `${disp.code}|${disp.label}`;
      if (el.dataset.code !== cacheKey) {
        el.dataset.code = cacheKey;
        el.textContent = `${disp.code} · ${disp.label}`;
      }
      el.classList.toggle('is-active', Boolean(isActive));
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -145%) scale(${scale.toFixed(3)})`;
      el.style.opacity = opacity.toFixed(3);
      visibleCount++;
    }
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
    this.particleMat.uniforms.uPixelRatio.value = pixelRatio;
    this.cometHeadMat.uniforms.uPixelRatio.value = pixelRatio;
  }

  private readonly loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
    this.renderFrame(now);
  };

  private renderFrame(now: number): void {
    if (this.contextLost) return;
    const rawDt = Math.max(0.001, Math.min(0.05, (now - this.lastTs) / 1000));
    this.lastTs = now;

    // FPS counter
    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.45) {
      const fps = Math.max(1, Math.min(144, Math.round(this.fpsFrames / this.fpsAccum)));
      this.callbacks.onFpsSample?.(fps);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    const dt = this.paused || this.reducedMotion ? rawDt * 0.08 : rawDt;
    if (!this.paused) {
      this.elapsed += dt;
    }

    // 1. Camera fly-to easing
    if (this.flyActive) {
      this.flyT = Math.min(1, this.flyT + rawDt / this.flyDuration);
      const ease = cubicBezierEase(this.flyT);
      this.camera.position.lerpVectors(this.flyFromPos, this.flyToPos, ease);
      this.controls.target.lerpVectors(this.flyFromTarget, this.flyToTarget, ease);
      if (this.flyT >= 1) this.flyActive = false;
    }

    this.controls.autoRotate =
      this.config.autoSpin && !this.paused && !this.reducedMotion && !this.flyActive && !this.userDragging;
    this.controls.update();

    // 2. Step MorphSystem & upload attributes
    const { morphBurst, streakAmount } = this.morph.step(
      this.elapsed,
      dt,
      this.config.orbitSpeed,
      this.config.spread,
      this.config.showComets
    );

    this.posAttr.needsUpdate = true;
    this.velAttr.needsUpdate = true;
    this.pulseAttr.needsUpdate = true;
    if (this.morph.isMorphing || morphBurst > 0.001) {
      this.sizeAttr.needsUpdate = true;
      this.typeAttr.needsUpdate = true;
      this.alphaAttr.needsUpdate = true;
      this.mixAttr.needsUpdate = true;
      this.growthAttr.needsUpdate = true;
    }

    // 3. Dynamic tree branch sway
    if (this.morph.targetScene === 3 || this.morph.activeScene === 3) {
      this.morph.updateTreeBranchSway(
        this.elapsed,
        this.config.spread,
        this.treeEdgePosAttr.array as Float32Array
      );
      this.treeEdgePosAttr.needsUpdate = true;
    }

    // 4. Crossfade edge layers & ground ripples smoothly
    const targetScene = this.morph.targetScene;
    const desiredGrowth =
      targetScene === 3
        ? Math.min(this.morph.growthProgress, this.growthCap)
        : this.growthCap;
    this.smoothedGrowth += (desiredGrowth - this.smoothedGrowth) * Math.min(1, rawDt * 2.2);
    const activeGrowth = this.smoothedGrowth;

    const pulseWave = (this.elapsed * 0.34) % 1.35 - 0.15;
    const scrollDim = Math.max(0.28, 1 - this.scrollParallax * 0.65);

    for (const s of [0, 1, 2, 3] as HeroSceneIndex[]) {
      const mat = this.edgeMats[s];
      const goal = s === targetScene
        ? (s === 0 ? this.config.rings : s === 1 ? this.config.links : s === 2 ? this.config.rings * 0.85 : this.config.links * 1.15)
        : 0.0;
      const cur = mat.uniforms.uOpacity.value as number;
      const nextOp = cur + (goal - cur) * Math.min(1, rawDt * 4.5);
      mat.uniforms.uOpacity.value = nextOp;
      mat.uniforms.uTime.value = this.elapsed;
      mat.uniforms.uGrowth.value = s === targetScene ? activeGrowth : 1.5;
      mat.uniforms.uPulseWave.value = pulseWave;
      mat.uniforms.uDimFactor.value = scrollDim;
      this.edgeGroups[s].visible = nextOp > 0.005;
      if (s === 0 || s === 1 || s === 2) {
        const sp = s === 1 ? 0.72 + 0.28 * this.config.spread : this.config.spread;
        this.edgeGroups[s].scale.setScalar(sp);
      }
      if (s === 0) {
        this.edgeGroups[s].rotation.y = this.elapsed * 0.018 * this.config.orbitSpeed;
      }
    }

    // Core halo & ground ripples (bright jewel core on public hero, calm non-glare inside workspace)
    const haloBase = targetScene === 0 ? 0.62 : targetScene === 1 ? 0.36 : targetScene === 2 ? 0.32 : 0.0;
    const haloGoal = this.calmMode ? haloBase * 0.16 : haloBase;
    this.coreHaloMat.uniforms.uOpacity.value += (haloGoal - this.coreHaloMat.uniforms.uOpacity.value) * Math.min(1, rawDt * 3.5);
    this.coreHaloMat.uniforms.uTime.value = this.elapsed;
    this.coreHaloMesh.quaternion.copy(this.camera.quaternion);
    this.coreHaloMesh.visible = this.coreHaloMat.uniforms.uOpacity.value > 0.01;
    if (targetScene === 2) {
      this.coreHaloMesh.position.set(0, -1.75, 0);
      this.coreHaloMesh.scale.setScalar(0.88);
    } else {
      this.coreHaloMesh.position.set(0, 0, 0);
      this.coreHaloMesh.scale.setScalar(1.0);
    }

    const rippleGoal = targetScene === 3 ? (this.calmMode ? 0.45 : 0.85) : 0.0;
    this.rippleMat.uniforms.uOpacity.value += (rippleGoal - this.rippleMat.uniforms.uOpacity.value) * Math.min(1, rawDt * 3.5);
    this.rippleMat.uniforms.uTime.value = this.elapsed;
    this.rippleMesh.visible = this.rippleMat.uniforms.uOpacity.value > 0.01;
    this.rippleMesh.scale.setScalar(0.85 + 0.15 * this.config.spread);

    // 5. Update comets (only appear on public hero once universe grows past seed core)
    const showComets = !this.calmMode && this.config.showComets && this.morph.activeCometVertexCount > 0 && activeGrowth > 0.25;
    this.cometLineMesh.visible = showComets;
    this.cometHeadMesh.visible = showComets;
    if (showComets) {
      (this.cometLineGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.cometLineGeo.attributes.aTrail as THREE.BufferAttribute).needsUpdate = true;
      (this.cometLineGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
      this.cometLineGeo.setDrawRange(0, this.morph.activeCometVertexCount);
      this.cometLineMat.uniforms.uOpacity.value = 0.95 * scrollDim;

      (this.cometHeadGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.cometHeadGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
      this.cometHeadGeo.setDrawRange(0, this.morph.activeCometHeadCount);
      this.cometHeadMat.uniforms.uTime.value = this.elapsed;
      this.cometHeadMat.uniforms.uFocalDist.value = this.camera.position.distanceTo(this.controls.target);
      this.cometHeadMat.uniforms.uDimFactor.value = scrollDim;
    }

    // 6. Particle shader uniforms
    const focalDist = this.camera.position.distanceTo(this.controls.target);
    this.particleMat.uniforms.uTime.value = this.elapsed;
    this.particleMat.uniforms.uFocalDist.value = focalDist;
    this.particleMat.uniforms.uStreakAmount.value = streakAmount;
    this.particleMat.uniforms.uGrowth.value = activeGrowth;
    this.particleMat.uniforms.uPulseWave.value = pulseWave;
    this.particleMat.uniforms.uMorphBurst.value = morphBurst;
    this.particleMat.uniforms.uDimFactor.value = scrollDim;

    // 7. Interactive hover raycasting & laser beams
    if (this.pointerInside && !this.userDragging) {
      const hit = this.pickHubNode();
      if ((hit?.id ?? null) !== (this.hoveredHub?.id ?? null)) {
        this.hoveredHub = hit;
        this.particleMat.uniforms.uHoveredIdx.value = hit ? hit.particleIndex : -1;
        this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
        this.callbacks.onHoverChange?.(hit);
      }
    }
    const activeBeamHub = this.hoveredHub || this.focusedHub;
    this.beamMat.uniforms.uTime.value = this.elapsed;
    this.updateLaserBeams(activeBeamHub);

    // 8. Parallax slight vertical pitch when scrolling down
    if (this.scrollParallax > 0.001) {
      this.scene.position.y = this.scrollParallax * 3.8;
    } else {
      this.scene.position.y = 0;
    }

    // 9. Render via HDR EffectComposer -> UnrealBloomPass -> OutputPass
    this.composer.render();

    // 10. Direct 3D->2D DOM label projection (zero React re-renders)
    this.updateDomLabels();
  }

  public getStats(): { particles: number; scene: HeroSceneIndex; morphing: boolean } {
    return {
      particles: PARTICLE_COUNT,
      scene: this.morph.targetScene,
      morphing: this.morph.isMorphing,
    };
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMoveBound);
    dom.removeEventListener('pointerleave', this.onPointerLeaveBound);
    dom.removeEventListener('pointerdown', this.onPointerDownBound);
    dom.removeEventListener('pointerup', this.onPointerUpBound);
    dom.removeEventListener('wheel', this.onWheelCaptureBound, { capture: true });
    dom.removeEventListener('webglcontextlost', this.onContextLostBound);
    dom.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.controls.removeEventListener('start', this.onControlStartBound);
    this.controls.removeEventListener('end', this.onControlEndBound);
    this.controls.dispose();

    this.particleGeo.dispose();
    this.particleMat.dispose();
    for (const s of [0, 1, 2, 3] as HeroSceneIndex[]) {
      this.edgeGroups[s].geometry.dispose();
      this.edgeMats[s].dispose();
    }
    this.cometLineGeo.dispose();
    this.cometLineMat.dispose();
    this.cometHeadGeo.dispose();
    this.cometHeadMat.dispose();
    this.beamGeo.dispose();
    this.beamMat.dispose();
    this.coreHaloMesh.geometry.dispose();
    this.coreHaloMat.dispose();
    this.rippleMesh.geometry.dispose();
    this.rippleMat.dispose();
    this.bloomPass.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
    this.renderer.dispose();

    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
    for (const el of this.labelPool) {
      el.remove();
    }
    this.labelPool.length = 0;
  }
}
