import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  CONSTELLATION_CENTER,
  CONSTELLATION_NODES,
  HERO_STAR_ID,
  INITIAL_CONSTELLATION_LINKS,
  QUALITY_SPECS,
  createSeededRng,
  generateDistantGalaxies,
  kelvinToLinearRgb,
  sampleSpectralTemperature,
} from './catalog';
import {
  CORONA_BILLBOARD_FRAG,
  CORONA_BILLBOARD_VERT,
  CORONA_SHELL_FRAG,
  CORONA_SHELL_VERT,
  HERO_STAR_FRAG,
  HERO_STAR_VERT,
  NEBULA_FRAG,
  NEBULA_VERT,
  SKY_DOME_FRAG,
  SKY_DOME_VERT,
  SPECTRAL_STAR_FRAG,
  SPECTRAL_STAR_VERT,
} from './shaders';
import type {
  ConstellationLinkData,
  EngineTelemetry,
  QualityProfile,
  QualitySpec,
  ScalePreset,
  StarNodeData,
} from './types';

interface CameraFlight {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  elapsed: number;
  duration: number;
}

export interface EngineCallbacks {
  onTelemetry: (t: EngineTelemetry) => void;
  onSelectNode: (node: StarNodeData | null, screenPos?: { x: number; y: number }) => void;
  onHoverNode: (node: StarNodeData | null, screenPos?: { x: number; y: number }) => void;
  onLinksChanged: (links: ConstellationLinkData[]) => void;
}

export class UniverseEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private hdrEnabled = false;

  private quality: QualityProfile;
  private spec: QualitySpec;
  private motionPaused = false;
  private currentScale: ScalePreset = 'universe';
  private simTime = 0;
  private lastTs = 0;
  private rafId = 0;
  private resizeRafId = 0;
  private fpsSamples: number[] = [];
  private lastTelemetryTs = 0;
  private totalStarsRendered = 0;

  // Dynamic groups rebuilt on quality change
  private skyDomeMesh: THREE.Mesh | null = null;
  private dynamicGroup = new THREE.Group();
  private heroGalaxyGroup = new THREE.Group();
  private distantGalaxiesGroup = new THREE.Group();
  private nebulaGroup = new THREE.Group();
  private constellationGroup = new THREE.Group();
  private linkLinesGroup = new THREE.Group();
  private heroStarGroup = new THREE.Group();
  private selectionRing: THREE.Mesh;

  // Animated shader uniforms registry
  private timeUniforms: Array<THREE.IUniform<number>> = [];
  private starMaterialRefs: THREE.ShaderMaterial[] = [];
  private galaxyStarMat: THREE.ShaderMaterial | null = null;
  private constellationStarMat: THREE.ShaderMaterial | null = null;
  private coreGlowMat: THREE.ShaderMaterial | null = null;
  private billboardObjects: Array<{ obj: THREE.Object3D; maxDistFade?: boolean }> = [];

  // Interactive constellation data (in-memory only, zero DB writes!)
  private nodes: StarNodeData[] = [...CONSTELLATION_NODES];
  private links: ConstellationLinkData[] = [...INITIAL_CONSTELLATION_LINKS];
  private nodeHitMeshes: THREE.Mesh[] = [];
  private heroStarMat!: THREE.ShaderMaterial;
  private coronaShellMat!: THREE.ShaderMaterial;
  private coronaBillboardMat!: THREE.ShaderMaterial;
  private coronaBillboardMesh!: THREE.Mesh;
  private focusedStarId: string = HERO_STAR_ID;
  private selectedNodeId: string | null = null;
  private linkMode = false;
  private pendingLinkSourceId: string | null = null;

  // Orbit + pan + damped fly-to camera state
  private target = new THREE.Vector3(0, 0, 0);
  private spherical = new THREE.Spherical(680, Math.PI * 0.34, 0.58);
  private desiredSpherical = new THREE.Spherical(680, Math.PI * 0.34, 0.58);
  private desiredTarget = new THREE.Vector3(0, 0, 0);
  private flight: CameraFlight | null = null;

  // Pointer & pinch tracking
  private pointers = new Map<number, { x: number; y: number; btn: number }>();
  private pointerDownPos: { x: number; y: number; ts: number } | null = null;
  private lastPinchDist: number | null = null;
  private lastTapTs = 0;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private ro: ResizeObserver;
  private disposed = false;

  constructor(container: HTMLElement, initialQuality: QualityProfile, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.quality = initialQuality;
    this.spec = QUALITY_SPECS[initialQuality];
    this.motionPaused = this.spec.freezeMotion;

    // WebGL2 Renderer with physically restrained ACES Filmic tone mapping
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.90;
    this.renderer.setClearColor(0x030508, 1);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.spec.maxPixelRatio));
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.2, 6000);
    this.syncCameraFromSpherical();

    // Selection reticle ring (delicate optical circle, zero game UI)
    const ringGeo = new THREE.RingGeometry(1.18, 1.24, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xaad4ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.selectionRing = new THREE.Mesh(ringGeo, ringMat);
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);

    this.scene.add(this.dynamicGroup);
    this.dynamicGroup.add(this.distantGalaxiesGroup);
    this.dynamicGroup.add(this.nebulaGroup);
    this.dynamicGroup.add(this.heroGalaxyGroup);
    this.dynamicGroup.add(this.linkLinesGroup);
    this.dynamicGroup.add(this.constellationGroup);
    this.dynamicGroup.add(this.heroStarGroup);

    this.setupComposer(w, h);
    this.buildSkyDome();
    this.rebuildWorld();
    this.buildHeroStarSystem(this.nodes.find((n) => n.id === HERO_STAR_ID) || this.nodes[0]);

    this.bindEvents();
    this.ro = new ResizeObserver(() => {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = requestAnimationFrame(() => this.handleResize());
    });
    this.ro.observe(container);

    // Start in crisp panoramic Universe View
    this.goToScale('universe', true);
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame((ts) => this.tick(ts));
  }

  private setupComposer(w: number, h: number): void {
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bloomPass = null;
    }
    this.hdrEnabled = false;
    if (!this.spec.bloomEnabled) return;

    const isWebGL2 = this.renderer.capabilities.isWebGL2;
    const hasFloat = isWebGL2 && Boolean(this.renderer.extensions.get('EXT_color_buffer_float'));
    const rtType = hasFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.hdrEnabled = hasFloat;

    const pr = Math.min(window.devicePixelRatio || 1, this.spec.maxPixelRatio);
    const rt = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(w * pr)), Math.max(1, Math.floor(h * pr)), {
      type: rtType,
      samples: isWebGL2 && this.spec.id === 'ULTRA' ? 2 : 0,
    });

    const composer = new EffectComposer(this.renderer, rt);
    composer.addPass(new RenderPass(this.scene, this.camera));

    const bloom = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      this.spec.bloomStrength,
      this.spec.bloomRadius,
      this.spec.bloomThreshold
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    this.composer = composer;
    this.bloomPass = bloom;
  }

  private disposeGroup(group: THREE.Group): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.LineSegments) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m?.dispose();
      }
    });
    group.clear();
  }

  private buildSkyDome(): void {
    if (this.skyDomeMesh) {
      this.skyDomeMesh.geometry.dispose();
      (this.skyDomeMesh.material as THREE.Material).dispose();
      this.scene.remove(this.skyDomeMesh);
    }
    const geo = new THREE.SphereGeometry(2600, 48, 32);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SKY_DOME_VERT,
      fragmentShader: SKY_DOME_FRAG,
      uniforms: { uIntensity: { value: 1.0 } },
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.skyDomeMesh = new THREE.Mesh(geo, mat);
    this.scene.add(this.skyDomeMesh);
  }

  private rebuildWorld(): void {
    this.timeUniforms = [];
    this.starMaterialRefs = [];
    this.billboardObjects = [];
    this.nodeHitMeshes = [];

    this.disposeGroup(this.heroGalaxyGroup);
    this.disposeGroup(this.distantGalaxiesGroup);
    this.disposeGroup(this.nebulaGroup);
    this.disposeGroup(this.constellationGroup);
    this.disposeGroup(this.linkLinesGroup);

    let starTally = 0;
    starTally += this.buildBackgroundStars();
    starTally += this.buildHeroSpiralGalaxy();
    starTally += this.buildDistantGalaxies();
    this.buildVolumetricNebulae();
    this.buildConstellationSector();
    this.rebuildConstellationLinks();
    starTally += this.nodes.length;

    // Keep hero star uniforms registered
    if (this.heroStarMat) this.timeUniforms.push(this.heroStarMat.uniforms.uTime);
    if (this.coronaShellMat) this.timeUniforms.push(this.coronaShellMat.uniforms.uTime);
    if (this.coronaBillboardMat) this.timeUniforms.push(this.coronaBillboardMat.uniforms.uTime);

    this.totalStarsRendered = starTally;
  }

  private makeStarShaderMaterial(opts: {
    fadeNear: number;
    fadeFar: number;
    scaleMult: number;
    additive?: boolean;
  }): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
      vertexShader: SPECTRAL_STAR_VERT,
      fragmentShader: SPECTRAL_STAR_FRAG,
      uniforms: {
        uTime: { value: this.simTime },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, this.spec.maxPixelRatio) },
        uFadeNear: { value: opts.fadeNear },
        uFadeFar: { value: opts.fadeFar },
        uScaleMult: { value: opts.scaleMult },
        uMotionPaused: { value: this.motionPaused ? 1.0 : 0.0 },
        uBrightnessMult: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: opts.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    this.timeUniforms.push(mat.uniforms.uTime);
    this.starMaterialRefs.push(mat);
    return mat;
  }

  private buildBackgroundStars(): number {
    const count = this.spec.backgroundStars;
    const rng = createSeededRng(104729);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const brightness = new Float32Array(count);
    const phases = new Float32Array(count);
    const twinkles = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      // Bias 40% toward galactic plane like Gaia DR3 star density
      const theta = rng() * Math.PI * 2;
      const inBand = rng() < 0.42;
      const phi = inBand
        ? Math.PI / 2 + (rng() - 0.5) * Math.pow(rng(), 1.8) * 0.85
        : Math.acos(2 * rng() - 1);
      const r = 780 + rng() * 1150;

      // Tilt galactic plane to align with sky dome
      const gx = r * Math.sin(phi) * Math.cos(theta);
      const gy = r * Math.cos(phi);
      const gz = r * Math.sin(phi) * Math.sin(theta);
      const c = Math.cos(-0.56);
      const s = Math.sin(-0.56);
      positions[i * 3] = gx;
      positions[i * 3 + 1] = gy * c - gz * s;
      positions[i * 3 + 2] = gy * s + gz * c;

      const sp = sampleSpectralTemperature(rng, inBand ? 0.35 : 0.15);
      const [cr, cg, cb] = kelvinToLinearRgb(sp.temperatureK);
      colors[i * 3] = cr;
      colors[i * 3 + 1] = cg;
      colors[i * 3 + 2] = cb;

      // Power-law luminosity distribution (many faint pinpoint stars, rare bright anchors)
      const lum = Math.pow(rng(), 4.4);
      sizes[i] = 1.6 + lum * 11.0;
      brightness[i] = 0.22 + lum * 1.95;
      phases[i] = rng() * 100;
      twinkles[i] = lum > 0.45 ? 0.65 : 0.25;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aBrightness', new THREE.BufferAttribute(brightness, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aTwinkle', new THREE.BufferAttribute(twinkles, 1));

    const pts = new THREE.Points(
      geo,
      this.makeStarShaderMaterial({ fadeNear: 2.0, fadeFar: 0, scaleMult: 2.2 })
    );
    pts.frustumCulled = false;
    this.heroGalaxyGroup.add(pts);
    return count;
  }

  private buildHeroSpiralGalaxy(): number {
    const count = this.spec.heroGalaxyStars;
    const rng = createSeededRng(7331);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const brightness = new Float32Array(count);
    const phases = new Float32Array(count);
    const twinkles = new Float32Array(count);

    const arms = 4;
    const maxRadius = 115;

    for (let i = 0; i < count; i++) {
      const region = rng();
      let x = 0;
      let y = 0;
      let z = 0;
      let armBias = 0;
      let isKnot = false;
      let brightBase = 0.45;
      let sizeBase = 1.6;

      if (region < 0.20) {
        // Dense warm galactic bulge (exponential ellipsoid)
        const r = Math.pow(rng(), 2.1) * 24;
        const theta = rng() * Math.PI * 2;
        const phi = Math.acos(2 * rng() - 1);
        x = r * Math.sin(phi) * Math.cos(theta) * 1.25;
        y = r * Math.cos(phi) * 0.42;
        z = r * Math.sin(phi) * Math.sin(theta) * 0.92;
        armBias = -0.35;
        brightBase = 0.36 + (1 - r / 24) * 0.55;
        sizeBase = 1.9 + (1 - r / 24) * 1.8;
      } else if (region < 0.78) {
        // Logarithmic spiral arms + natural turbulent scatter
        const armIdx = i % arms;
        const radNorm = Math.pow(rng(), 0.78);
        const r = 6 + radNorm * (maxRadius - 6);
        const spiralTwist = Math.log(1 + r * 0.14) * 2.45;
        const baseAngle = (armIdx / arms) * Math.PI * 2 + spiralTwist;
        const spread = (0.16 + radNorm * 0.34) * ((rng() + rng() + rng()) / 3 - 0.5) * 3.3;
        const angle = baseAngle + spread;
        const diskThickness = (1.6 + 6.2 * Math.exp(-r / 32)) * (rng() - 0.5) * 2.0;

        x = Math.cos(angle) * r;
        y = diskThickness;
        z = Math.sin(angle) * r;

        armBias = Math.exp(-Math.abs(spread) * 6.0) * 0.78;
        isKnot = armBias > 0.62 && r > 18 && r < 92 && rng() < 0.048;
        brightBase = isKnot ? 0.78 : 0.22 + Math.pow(rng(), 3.2) * 0.90;
        sizeBase = isKnot ? 5.2 + rng() * 5.2 : 1.05 + Math.pow(rng(), 3.5) * 2.75;
      } else if (region < 0.92) {
        // Continuous inter-arm disk stars (removes artificial dot gaps in UNIVERSE/GALAXY view!)
        const r = 8 + Math.pow(rng(), 0.72) * (maxRadius * 0.92);
        const ang = rng() * Math.PI * 2;
        x = Math.cos(ang) * r;
        y = (rng() - 0.5) * (2.5 + 4.0 * Math.exp(-r / 38));
        z = Math.sin(ang) * r;
        armBias = 0.08;
        brightBase = 0.14 + Math.pow(rng(), 2.8) * 0.32;
        sizeBase = 1.4 + rng() * 1.9;
      } else {
        // Sparse faint halo stars
        const r = 18 + rng() * 145;
        const theta = rng() * Math.PI * 2;
        const phi = Math.acos(2 * rng() - 1);
        x = r * Math.sin(phi) * Math.cos(theta);
        y = r * Math.cos(phi) * 0.62;
        z = r * Math.sin(phi) * Math.sin(theta);
        armBias = -0.25;
        brightBase = 0.14 + rng() * 0.24;
        sizeBase = 1.0 + rng() * 1.1;
      }

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      if (isKnot) {
        // Muted photographic H-II star-forming region (never neon pink)
        colors[i * 3] = 0.72;
        colors[i * 3 + 1] = 0.26;
        colors[i * 3 + 2] = 0.28;
      } else if (region < 0.20) {
        const k = 3400 + rng() * 1900;
        const [cr, cg, cb] = kelvinToLinearRgb(k);
        colors[i * 3] = cr;
        colors[i * 3 + 1] = cg;
        colors[i * 3 + 2] = cb;
      } else {
        const sp = sampleSpectralTemperature(rng, armBias);
        const [cr, cg, cb] = kelvinToLinearRgb(sp.temperatureK);
        colors[i * 3] = cr;
        colors[i * 3 + 1] = cg;
        colors[i * 3 + 2] = cb;
      }

      sizes[i] = sizeBase;
      brightness[i] = brightBase;
      phases[i] = rng() * 100;
      twinkles[i] = 0.08;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aBrightness', new THREE.BufferAttribute(brightness, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aTwinkle', new THREE.BufferAttribute(twinkles, 1));

    const galaxyStarMat = this.makeStarShaderMaterial({ fadeNear: 12, fadeFar: 0, scaleMult: 0.95 });
    this.galaxyStarMat = galaxyStarMat;
    const galaxyPts = new THREE.Points(geo, galaxyStarMat);
    this.heroGalaxyGroup.add(galaxyPts);

    // Subtle integrated galactic core radiance (keeps HDR restrained)
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: NEBULA_VERT,
      fragmentShader: NEBULA_FRAG,
      uniforms: {
        uColorA: { value: new THREE.Color('#e8ab68') },
        uColorB: { value: new THREE.Color('#ffe5be') },
        uSeed: { value: 1.7 },
        uOpacity: { value: 0.30 },
        uIsDust: { value: 0.0 },
        uTime: { value: this.simTime },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.coreGlowMat = coreMat;
    const corePlane = new THREE.Mesh(new THREE.PlaneGeometry(58, 58), coreMat);
    this.timeUniforms.push(coreMat.uniforms.uTime);
    this.heroGalaxyGroup.add(corePlane);
    this.billboardObjects.push({ obj: corePlane });

    // Absorbing dark dust lanes + ionized emission wisps winding along spiral arms
    const laneCount = this.spec.heroDustBillboards;
    for (let i = 0; i < laneCount; i++) {
      const armIdx = i % arms;
      const radNorm = 0.14 + (i / laneCount) * 0.72;
      const r = radNorm * maxRadius;
      const spiralTwist = Math.log(1 + r * 0.14) * 2.45;
      const isDust = i % 3 !== 0; // 2/3 dark extinction dust lanes, 1/3 muted emission/reflection clouds
      const angle = (armIdx / arms) * Math.PI * 2 + spiralTwist + (isDust ? -0.14 : 0.06);

      const sz = isDust ? 18 + rng() * 24 : 16 + rng() * 22;
      const mat = new THREE.ShaderMaterial({
        vertexShader: NEBULA_VERT,
        fragmentShader: NEBULA_FRAG,
        uniforms: {
          uColorA: { value: new THREE.Color(isDust ? '#120d0b' : rng() < 0.5 ? '#5d84a6' : '#8f4d4a') },
          uColorB: { value: new THREE.Color(isDust ? '#070607' : rng() < 0.5 ? '#7ea4c7' : '#b26f5d') },
          uSeed: { value: 2.3 + i * 1.13 },
          uOpacity: { value: isDust ? 0.34 : 0.14 },
          uIsDust: { value: isDust ? 1.0 : 0.0 },
          uTime: { value: this.simTime },
        },
        transparent: true,
        depthWrite: false,
        blending: isDust ? THREE.NormalBlending : THREE.AdditiveBlending,
      });
      this.timeUniforms.push(mat.uniforms.uTime);

      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), mat);
      mesh.position.set(
        Math.cos(angle) * r,
        (rng() - 0.5) * 2.8,
        Math.sin(angle) * r
      );
      this.heroGalaxyGroup.add(mesh);
      this.billboardObjects.push({ obj: mesh });
    }

    return count;
  }

  private buildDistantGalaxies(): number {
    const descriptors = generateDistantGalaxies(this.spec.distantGalaxies);
    const rng = createSeededRng(9987);
    let tally = 0;

    for (const g of descriptors) {
      const count = Math.round(900 * g.starCountFactor);
      tally += count;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const brightness = new Float32Array(count);
      const phases = new Float32Array(count);
      const twinkles = new Float32Array(count);

      const coreCol = new THREE.Color(g.coreColorHex).convertSRGBToLinear();
      const armCol = new THREE.Color(g.armColorHex).convertSRGBToLinear();

      for (let i = 0; i < count; i++) {
        const u = Math.pow(rng(), 1.35);
        const r = u * g.radius;
        let x = 0;
        let y = 0;
        let z = 0;
        if (g.type === 'elliptical') {
          const th = rng() * Math.PI * 2;
          const ph = Math.acos(2 * rng() - 1);
          x = r * Math.sin(ph) * Math.cos(th);
          y = r * Math.cos(ph) * g.tilt;
          z = r * Math.sin(ph) * Math.sin(th) * 0.8;
        } else {
          const arm = i % Math.max(2, g.armCount);
          const ang = (arm / Math.max(2, g.armCount)) * Math.PI * 2 + Math.log(1 + r * 0.25) * 2.1 + (rng() - 0.5) * 0.65;
          x = Math.cos(ang) * r;
          y = (rng() - 0.5) * g.radius * 0.08;
          z = Math.sin(ang) * r;
        }
        positions[i * 3] = x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = z;

        const mixCol = coreCol.clone().lerp(armCol, Math.min(1, u * 1.4));
        colors[i * 3] = mixCol.r;
        colors[i * 3 + 1] = mixCol.g;
        colors[i * 3 + 2] = mixCol.b;
        sizes[i] = 2.6 + (1 - u) * 3.8;
        brightness[i] = 0.25 + (1 - u) * 0.65;
        phases[i] = rng() * 50;
        twinkles[i] = 0;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aBrightness', new THREE.BufferAttribute(brightness, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
      geo.setAttribute('aTwinkle', new THREE.BufferAttribute(twinkles, 1));

      const pts = new THREE.Points(
        geo,
        this.makeStarShaderMaterial({ fadeNear: 40, fadeFar: 0, scaleMult: 1.55 })
      );
      pts.position.set(...g.position);
      pts.rotation.set(...g.rotation);
      this.distantGalaxiesGroup.add(pts);

      // Soft unresolved core haze so distant spirals read like Hubble/JWST deep field galaxies
      const dCore = new THREE.Mesh(
        new THREE.PlaneGeometry(g.radius * 1.9, g.radius * 1.9),
        new THREE.ShaderMaterial({
          vertexShader: NEBULA_VERT,
          fragmentShader: NEBULA_FRAG,
          uniforms: {
            uColorA: { value: new THREE.Color(g.armColorHex) },
            uColorB: { value: new THREE.Color(g.coreColorHex) },
            uSeed: { value: 7.1 + tally * 0.001 },
            uOpacity: { value: 0.22 },
            uIsDust: { value: 0.0 },
            uTime: { value: this.simTime },
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      dCore.position.set(...g.position);
      this.timeUniforms.push((dCore.material as THREE.ShaderMaterial).uniforms.uTime);
      this.distantGalaxiesGroup.add(dCore);
      this.billboardObjects.push({ obj: dCore });
    }

    return tally;
  }

  private buildVolumetricNebulae(): void {
    const rng = createSeededRng(314159);
    const palette: Array<[string, string, boolean]> = [
      ['#36536b', '#6d94b5', false], // subtle reflection nebula blue-slate
      ['#6e3b38', '#a35d4c', false], // muted H-II emission rust-rose
      ['#2f4c54', '#507b82', false], // restrained O-III teal-slate
      ['#0e0c0c', '#181414', true],  // absorbing dark dust cloud
    ];

    // Macro nebulae enveloping deep universe + softer shells near the Constellation sector
    for (let i = 0; i < this.spec.nebulaLayers; i++) {
      const nearCluster = i < Math.ceil(this.spec.nebulaLayers * 0.45);
      const [colA, colB, isDust] = palette[i % palette.length];
      const size = nearCluster ? 22 + rng() * 24 : 180 + rng() * 240;

      const mat = new THREE.ShaderMaterial({
        vertexShader: NEBULA_VERT,
        fragmentShader: NEBULA_FRAG,
        uniforms: {
          uColorA: { value: new THREE.Color(colA) },
          uColorB: { value: new THREE.Color(colB) },
          uSeed: { value: 11.4 + i * 2.17 },
          uOpacity: { value: isDust ? (nearCluster ? 0.28 : 0.22) : nearCluster ? 0.14 : 0.11 },
          uIsDust: { value: isDust ? 1.0 : 0.0 },
          uTime: { value: this.simTime },
        },
        transparent: true,
        depthWrite: false,
        blending: isDust ? THREE.NormalBlending : THREE.AdditiveBlending,
      });
      this.timeUniforms.push(mat.uniforms.uTime);

      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      if (nearCluster) {
        mesh.position.set(
          CONSTELLATION_CENTER[0] + (rng() - 0.5) * 32,
          CONSTELLATION_CENTER[1] + (rng() - 0.5) * 18,
          CONSTELLATION_CENTER[2] + (rng() - 0.5) * 28
        );
      } else {
        const th = rng() * Math.PI * 2;
        const r = 180 + rng() * 340;
        mesh.position.set(Math.cos(th) * r, (rng() - 0.5) * 110, Math.sin(th) * r);
      }
      this.nebulaGroup.add(mesh);
      this.billboardObjects.push({ obj: mesh });
    }
  }

  private buildConstellationSector(): void {
    const count = this.nodes.length;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const brightness = new Float32Array(count);
    const phases = new Float32Array(count);
    const twinkles = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const n = this.nodes[i];
      positions[i * 3] = n.position[0];
      positions[i * 3 + 1] = n.position[1];
      positions[i * 3 + 2] = n.position[2];

      const [cr, cg, cb] =
        n.origin === 'demo_psychological_node'
          ? [0.46, 0.72, 0.92]
          : kelvinToLinearRgb(n.temperatureK);
      colors[i * 3] = cr;
      colors[i * 3 + 1] = cg;
      colors[i * 3 + 2] = cb;

      sizes[i] = 16.0 * n.radiusScale;
      brightness[i] = n.origin === 'demo_psychological_node' ? 1.15 : 1.75;
      phases[i] = i * 3.7;
      twinkles[i] = n.origin === 'real_catalog' ? 0.45 : 0.08;

      // Invisible generous raycast sphere for effortless click/touch picking
      const hitGeo = new THREE.SphereGeometry(Math.max(0.9, n.radiusScale * 1.15), 12, 12);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.set(...n.position);
      hitMesh.userData = { nodeId: n.id };
      this.constellationGroup.add(hitMesh);
      this.nodeHitMeshes.push(hitMesh);

      // Subtle marker ring ONLY on demo psychological objects so real stars vs user nodes are unmistakably separated!
      if (n.origin === 'demo_psychological_node') {
        const marker = new THREE.Mesh(
          new THREE.RingGeometry(0.68, 0.76, 4), // clean diamond reticle
          new THREE.MeshBasicMaterial({
            color: 0x7dd3fc,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.65,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        marker.position.set(...n.position);
        this.constellationGroup.add(marker);
        this.billboardObjects.push({ obj: marker });
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aBrightness', new THREE.BufferAttribute(brightness, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aTwinkle', new THREE.BufferAttribute(twinkles, 1));

    const constMat = this.makeStarShaderMaterial({ fadeNear: 2.2, fadeFar: 0, scaleMult: 0.85 });
    this.constellationStarMat = constMat;
    const pts = new THREE.Points(geo, constMat);
    this.constellationGroup.add(pts);
  }

  private rebuildConstellationLinks(): void {
    this.disposeGroup(this.linkLinesGroup);
    const realVerts: number[] = [];
    const demoVerts: number[] = [];
    const byId = new Map(this.nodes.map((n) => [n.id, n]));

    for (const lnk of this.links) {
      const a = byId.get(lnk.sourceId);
      const b = byId.get(lnk.targetId);
      if (!a || !b) continue;
      const arr = lnk.origin === 'demo_psychological_node' ? demoVerts : realVerts;
      arr.push(...a.position, ...b.position);
    }

    if (realVerts.length > 0) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(realVerts, 3));
      const m = new THREE.LineBasicMaterial({
        color: 0x9ab3d4,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.linkLinesGroup.add(new THREE.LineSegments(g, m));
    }

    if (demoVerts.length > 0) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(demoVerts, 3));
      const m = new THREE.LineBasicMaterial({
        color: 0x67c3e6,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.linkLinesGroup.add(new THREE.LineSegments(g, m));
    }
  }

  private buildHeroStarSystem(star: StarNodeData): void {
    this.disposeGroup(this.heroStarGroup);
    const palette = this.deriveStarShaderPalette(star.temperatureK);

    // 1. High-resolution photosphere with animated 3D fBM granulation & Eddington limb darkening
    this.heroStarMat = new THREE.ShaderMaterial({
      vertexShader: HERO_STAR_VERT,
      fragmentShader: HERO_STAR_FRAG,
      uniforms: {
        uTime: { value: this.simTime },
        uBaseColor: { value: palette.base },
        uHotColor: { value: palette.hot },
        uCoolColor: { value: palette.cool },
      },
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1.0, 96, 96), this.heroStarMat);
    this.heroStarGroup.add(sphere);

    // 2. Backside additive chromospheric corona shell (larger radius so soft falloff hits 0 well inside edge!)
    this.coronaShellMat = new THREE.ShaderMaterial({
      vertexShader: CORONA_SHELL_VERT,
      fragmentShader: CORONA_SHELL_FRAG,
      uniforms: {
        uTime: { value: this.simTime },
        uColor: { value: palette.corona },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
    });
    const coronaShell = new THREE.Mesh(new THREE.SphereGeometry(1.52, 64, 64), this.coronaShellMat);
    this.heroStarGroup.add(coronaShell);

    // 3. Camera-facing wispy radial coronal streamers + restrained diffraction optical flare
    this.coronaBillboardMat = new THREE.ShaderMaterial({
      vertexShader: CORONA_BILLBOARD_VERT,
      fragmentShader: CORONA_BILLBOARD_FRAG,
      uniforms: {
        uTime: { value: this.simTime },
        uColor: { value: palette.corona },
        uCoreColor: { value: palette.hot },
        uOpacity: { value: 0.65 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.coronaBillboardMesh = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 6.8), this.coronaBillboardMat);
    this.heroStarGroup.add(this.coronaBillboardMesh);

    // 4. Delicate circumstellar micron-dust motes illuminated by the star
    const rng = createSeededRng(5519);
    const dustCount = 260;
    const dPos = new Float32Array(dustCount * 3);
    const dCol = new Float32Array(dustCount * 3);
    const dSize = new Float32Array(dustCount);
    const dBri = new Float32Array(dustCount);
    const dPh = new Float32Array(dustCount);
    const dTw = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      const r = 1.65 + Math.pow(rng(), 0.75) * 4.8;
      const th = rng() * Math.PI * 2;
      const ph = Math.PI / 2 + (rng() - 0.5) * 0.9;
      dPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      dPos[i * 3 + 1] = r * Math.cos(ph);
      dPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      dCol[i * 3] = palette.corona.r;
      dCol[i * 3 + 1] = palette.corona.g;
      dCol[i * 3 + 2] = palette.corona.b;
      dSize[i] = 1.1 + rng() * 1.9;
      dBri[i] = (0.14 + rng() * 0.34) * (1.8 / r);
      dPh[i] = rng() * 20;
      dTw[i] = 0.15;
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    dg.setAttribute('aColor', new THREE.BufferAttribute(dCol, 3));
    dg.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1));
    dg.setAttribute('aBrightness', new THREE.BufferAttribute(dBri, 1));
    dg.setAttribute('aPhase', new THREE.BufferAttribute(dPh, 1));
    dg.setAttribute('aTwinkle', new THREE.BufferAttribute(dTw, 1));
    this.heroStarGroup.add(new THREE.Points(dg, this.makeStarShaderMaterial({ fadeNear: 0.15, fadeFar: 18, scaleMult: 0.25 })));

    this.heroStarGroup.position.set(...star.position);
    this.heroStarGroup.scale.setScalar(star.radiusScale);
    this.focusedStarId = star.id;

    this.timeUniforms.push(
      this.heroStarMat.uniforms.uTime,
      this.coronaShellMat.uniforms.uTime,
      this.coronaBillboardMat.uniforms.uTime
    );
  }

  private deriveStarShaderPalette(kelvin: number): {
    base: THREE.Color;
    hot: THREE.Color;
    cool: THREE.Color;
    corona: THREE.Color;
  } {
    // Richer photographic SDO/solar contrast (warm gold/amber granules over deep rust lanes for G/K stars;
    // crisp blue-white photosphere for O/B/A stars)
    const baseRgb = kelvinToLinearRgb(Math.max(2400, kelvin * 0.86));
    const hotRgb = kelvinToLinearRgb(Math.min(34000, kelvin * 1.18));
    const coolRgb = kelvinToLinearRgb(Math.max(2000, kelvin * 0.44));
    const corRgb = kelvinToLinearRgb(Math.max(2200, kelvin * 0.74));
    return {
      base: new THREE.Color(baseRgb[0], baseRgb[1], baseRgb[2]),
      hot: new THREE.Color(hotRgb[0], hotRgb[1], hotRgb[2]),
      cool: new THREE.Color(coolRgb[0], coolRgb[1], coolRgb[2]),
      corona: new THREE.Color(corRgb[0], corRgb[1], corRgb[2]),
    };
  }

  private focusHeroStarVisual(star: StarNodeData): void {
    const palette = this.deriveStarShaderPalette(star.temperatureK);
    this.heroStarMat.uniforms.uBaseColor.value.copy(palette.base);
    this.heroStarMat.uniforms.uHotColor.value.copy(palette.hot);
    this.heroStarMat.uniforms.uCoolColor.value.copy(palette.cool);
    this.coronaShellMat.uniforms.uColor.value.copy(palette.corona);
    this.coronaBillboardMat.uniforms.uColor.value.copy(palette.corona);
    this.coronaBillboardMat.uniforms.uCoreColor.value.copy(palette.hot);
    this.heroStarGroup.position.set(...star.position);
    this.heroStarGroup.scale.setScalar(star.radiusScale);
    this.focusedStarId = star.id;
  }

  public getNodes(): StarNodeData[] {
    return this.nodes;
  }

  public getLinks(): ConstellationLinkData[] {
    return this.links;
  }

  public setLinkMode(active: boolean): void {
    this.linkMode = active;
    if (!active) this.pendingLinkSourceId = null;
  }

  public setQuality(profile: QualityProfile): void {
    if (this.quality === profile) return;
    this.quality = profile;
    this.spec = QUALITY_SPECS[profile];
    if (this.spec.freezeMotion) this.motionPaused = true;

    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.spec.maxPixelRatio));
    this.renderer.setSize(w, h);
    this.setupComposer(w, h);
    this.rebuildWorld();
  }

  public setMotionPaused(paused: boolean): void {
    this.motionPaused = paused;
    for (const m of this.starMaterialRefs) {
      m.uniforms.uMotionPaused.value = paused ? 1.0 : 0.0;
    }
  }

  public goToScale(scale: ScalePreset, instant = false): void {
    this.currentScale = scale;
    let endTarget = new THREE.Vector3(0, 0, 0);
    let endSph = new THREE.Spherical(680, Math.PI * 0.34, 0.58);

    if (scale === 'universe') {
      endTarget.set(0, 0, 0);
      endSph.set(660, Math.PI * 0.35, 0.62);
    } else if (scale === 'galaxy') {
      endTarget.set(0, 0, 0);
      endSph.set(175, Math.PI * 0.31, 0.92);
    } else if (scale === 'constellation') {
      endTarget.set(...CONSTELLATION_CENTER);
      endSph.set(34, Math.PI * 0.42, 0.48);
    } else {
      const star = this.nodes.find((n) => n.id === (this.selectedNodeId || this.focusedStarId)) || this.nodes[0];
      this.focusHeroStarVisual(star);
      endTarget.set(...star.position);
      endSph.set(3.45 * star.radiusScale, Math.PI * 0.46, 0.32);
    }

    this.flyTo(endTarget, endSph, instant || this.motionPaused ? 0.01 : 1.35);
  }

  public flyToNode(nodeId: string, closeUp = false): void {
    const star = this.nodes.find((n) => n.id === nodeId);
    if (!star) return;
    this.selectedNodeId = star.id;
    this.focusHeroStarVisual(star);
    this.currentScale = closeUp ? 'star' : 'constellation';
    const dist = closeUp ? 3.45 * star.radiusScale : 14.0;
    const endTarget = new THREE.Vector3(...star.position);
    const endSph = new THREE.Spherical(dist, Math.PI * 0.44, this.spherical.theta + 0.15);
    this.flyTo(endTarget, endSph, this.motionPaused ? 0.01 : 1.25);
    this.callbacks.onSelectNode(star);
  }

  private flyTo(endTarget: THREE.Vector3, endSpherical: THREE.Spherical, duration: number): void {
    const endPos = new THREE.Vector3().setFromSpherical(endSpherical).add(endTarget);
    if (duration <= 0.02) {
      this.target.copy(endTarget);
      this.desiredTarget.copy(endTarget);
      this.spherical.copy(endSpherical);
      this.desiredSpherical.copy(endSpherical);
      this.flight = null;
      this.syncCameraFromSpherical();
      return;
    }
    this.flight = {
      startPos: this.camera.position.clone(),
      endPos,
      startTarget: this.target.clone(),
      endTarget: endTarget.clone(),
      elapsed: 0,
      duration,
    };
  }

  private syncCameraFromSpherical(): void {
    const offset = new THREE.Vector3().setFromSpherical(this.spherical);
    this.camera.position.copy(this.target).add(offset);
    this.camera.lookAt(this.target);
    // Dynamic near/far planes prevent Z-fighting across 5 orders of magnitude (dist 2.0 .. 1500)
    const dist = Math.max(1.5, this.spherical.radius);
    this.camera.near = Math.max(0.05, Math.min(2.0, dist * 0.015));
    this.camera.far = Math.max(4500, dist * 20);
    this.camera.updateProjectionMatrix();
  }

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number } {
    const v = worldPos.clone().project(this.camera);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
  }

  private pickNode(clientX: number, clientY: number): StarNodeData | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.nodeHitMeshes, false);
    if (!hits.length) return null;
    const id = String(hits[0].object.userData.nodeId || '');
    return this.nodes.find((n) => n.id === id) || null;
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const pr = Math.min(window.devicePixelRatio || 1, this.spec.maxPixelRatio);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    if (this.composer) this.composer.setSize(w, h);
    if (this.bloomPass) this.bloomPass.setSize(w, h);
    for (const m of this.starMaterialRefs) m.uniforms.uPixelRatio.value = pr;
  }

  private onPointerDown = (e: PointerEvent) => {
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, btn: e.button });
    if (this.pointers.size === 1) {
      this.pointerDownPos = { x: e.clientX, y: e.clientY, ts: performance.now() };
      this.lastPinchDist = null;
    } else if (this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) {
      const hov = this.pickNode(e.clientX, e.clientY);
      this.renderer.domElement.style.cursor = hov ? 'pointer' : 'grab';
      this.callbacks.onHoverNode(
        hov,
        hov ? this.projectToScreen(new THREE.Vector3(...hov.position)) : undefined
      );
      return;
    }

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, btn: prev.btn });
    if (Math.hypot(dx, dy) > 1.5) this.flight = null;

    if (this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (this.lastPinchDist && dist > 1) {
        this.desiredSpherical.radius = Math.max(
          1.95,
          Math.min(1350, this.desiredSpherical.radius * (this.lastPinchDist / dist))
        );
      }
      this.lastPinchDist = dist;
      return;
    }

    const isPan = prev.btn === 2 || e.shiftKey;
    if (isPan) {
      const panScale = this.desiredSpherical.radius * 0.0014;
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0).multiplyScalar(-dx * panScale);
      const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1).multiplyScalar(dy * panScale);
      this.desiredTarget.add(right).add(up);
    } else {
      this.desiredSpherical.theta -= dx * 0.0052;
      this.desiredSpherical.phi = Math.max(0.08, Math.min(Math.PI - 0.08, this.desiredSpherical.phi - dy * 0.0052));
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.lastPinchDist = null;
    if (this.pointerDownPos && Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) < 6) {
      const hit = this.pickNode(e.clientX, e.clientY);
      const now = performance.now();
      const isDouble = now - this.lastTapTs < 310;
      this.lastTapTs = now;

      if (hit) {
        if (this.linkMode) {
          if (!this.pendingLinkSourceId) {
            this.pendingLinkSourceId = hit.id;
          } else if (this.pendingLinkSourceId !== hit.id) {
            const exists = this.links.some(
              (l) =>
                (l.sourceId === this.pendingLinkSourceId && l.targetId === hit.id) ||
                (l.sourceId === hit.id && l.targetId === this.pendingLinkSourceId)
            );
            if (!exists) {
              this.links = [
                ...this.links,
                {
                  id: `lnk_demo_${Date.now()}`,
                  sourceId: this.pendingLinkSourceId,
                  targetId: hit.id,
                  origin: 'demo_psychological_node',
                  label: 'Временная связь прототипа (без записи в БД)',
                },
              ];
              this.rebuildConstellationLinks();
              this.callbacks.onLinksChanged(this.links);
            }
            this.pendingLinkSourceId = null;
          }
        } else if (isDouble) {
          this.flyToNode(hit.id, true);
        } else {
          this.selectedNodeId = hit.id;
          this.callbacks.onSelectNode(hit, this.projectToScreen(new THREE.Vector3(...hit.position)));
        }
      } else {
        this.selectedNodeId = null;
        this.callbacks.onSelectNode(null);
      }
    }
    this.pointerDownPos = null;
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.flight = null;
    const zoomFactor = e.deltaY > 0 ? 1.13 : 0.885;
    this.desiredSpherical.radius = Math.max(1.95, Math.min(1350, this.desiredSpherical.radius * zoomFactor));
  };

  private onContextMenu = (e: MouseEvent) => e.preventDefault();

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
      return;
    }
    if (e.key === '1') this.goToScale('universe');
    else if (e.key === '2') this.goToScale('galaxy');
    else if (e.key === '3') this.goToScale('constellation');
    else if (e.key === '4') this.goToScale('star');
    else if (e.key === ' ') {
      e.preventDefault();
      this.setMotionPaused(!this.motionPaused);
    } else if (e.key === 'Home' || e.key === '0') this.goToScale('universe');
    else if (e.key === 'ArrowLeft') this.desiredSpherical.theta += 0.08;
    else if (e.key === 'ArrowRight') this.desiredSpherical.theta -= 0.08;
    else if (e.key === 'ArrowUp') this.desiredSpherical.phi = Math.max(0.1, this.desiredSpherical.phi - 0.06);
    else if (e.key === 'ArrowDown') this.desiredSpherical.phi = Math.min(Math.PI - 0.1, this.desiredSpherical.phi + 0.06);
  };

  private bindEvents(): void {
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
  }

  private tick(ts: number): void {
    if (this.disposed) return;
    const rawDt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    if (!this.motionPaused) {
      this.simTime += rawDt;
      // Subtle differential rotation of hero spiral galaxy at macro view
      this.heroGalaxyGroup.rotation.y += rawDt * 0.0022;
      // Rotate hero constellation & links with galaxy arm? Keep aligned in world frame so picking stays exact!
      this.heroGalaxyGroup.rotation.y = 0; // Keep exact arm alignment for seamless 4-scale fly-to
    }

    // Update animated shader clocks
    for (const u of this.timeUniforms) u.value = this.simTime;

    // Camera flight vs damped orbit inertia
    if (this.flight) {
      this.flight.elapsed += rawDt;
      const t = Math.min(1, this.flight.elapsed / this.flight.duration);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.camera.position.lerpVectors(this.flight.startPos, this.flight.endPos, ease);
      this.target.lerpVectors(this.flight.startTarget, this.flight.endTarget, ease);
      const offset = this.camera.position.clone().sub(this.target);
      this.spherical.setFromVector3(offset);
      this.desiredSpherical.copy(this.spherical);
      this.desiredTarget.copy(this.target);
      this.camera.lookAt(this.target);
      const dist = Math.max(1.5, this.spherical.radius);
      this.camera.near = Math.max(0.05, Math.min(2.0, dist * 0.015));
      this.camera.far = Math.max(4500, dist * 20);
      this.camera.updateProjectionMatrix();
      if (t >= 1) this.flight = null;
    } else {
      const damp = 1 - Math.exp(-rawDt * 7.5);
      this.spherical.radius += (this.desiredSpherical.radius - this.spherical.radius) * damp;
      this.spherical.theta += (this.desiredSpherical.theta - this.spherical.theta) * damp;
      this.spherical.phi += (this.desiredSpherical.phi - this.spherical.phi) * damp;
      this.target.lerp(this.desiredTarget, damp);
      this.syncCameraFromSpherical();
    }

    // Classify current optical scale by radial distance for telemetry
    const d = this.spherical.radius;
    this.currentScale = d > 360 ? 'universe' : d > 68 ? 'galaxy' : d > 10 ? 'constellation' : 'star';

    // Keep billboards oriented smoothly toward camera
    const q = this.camera.quaternion;
    for (const b of this.billboardObjects) b.obj.quaternion.copy(q);
    if (this.coronaBillboardMesh) this.coronaBillboardMesh.quaternion.copy(q);

    // Camera auto-exposure adaptation across scales (Stellarium/Gaia Sky visual clarity!):
    // - Hero photosphere sphere ONLY renders close up (d < 15) so Constellation view shows crisp PSF stars.
    // - Constellation links & oversized dots smoothly fade out in Galaxy/Universe views (d > 100).
    // - Galactic bulge & disk gently dim when focusing inside the cluster/star close-up so glare never washes out detail.
    const starVis = d < 15;
    this.heroStarGroup.visible = starVis;
    if (this.coronaBillboardMat) {
      const fade = d < 5 ? 0.72 : Math.max(0.0, 1 - (d - 5) / 10);
      this.coronaBillboardMat.uniforms.uOpacity.value = fade * 0.72;
    }
    this.linkLinesGroup.visible = d >= 10 && d < 105;
    if (this.constellationStarMat) {
      const cFade = d > 110 ? Math.max(0.08, 1 - (d - 110) / 120) : d < 10 ? 0.0 : 1.0;
      this.constellationStarMat.uniforms.uBrightnessMult.value = cFade;
      this.constellationStarMat.uniforms.uScaleMult.value = d > 90 ? 0.36 : 0.85;
    }
    if (this.galaxyStarMat) {
      const gDim = d < 65 ? 0.24 + (d / 65) * 0.76 : 1.0;
      this.galaxyStarMat.uniforms.uBrightnessMult.value = gDim;
    }
    if (this.coreGlowMat) {
      const coreDim = d < 85 ? 0.08 + (d / 85) * 0.22 : 0.30;
      this.coreGlowMat.uniforms.uOpacity.value = coreDim;
    }

    // Selection reticle ring update
    if (this.selectedNodeId) {
      const selNode = this.nodes.find((n) => n.id === this.selectedNodeId);
      if (selNode) {
        this.selectionRing.visible = true;
        this.selectionRing.position.set(...selNode.position);
        this.selectionRing.quaternion.copy(q);
        const s = d < 8 ? selNode.radiusScale * 1.15 : Math.max(0.85, d * 0.025);
        this.selectionRing.scale.setScalar(s);
      }
    } else {
      this.selectionRing.visible = false;
    }

    // Render via HDR EffectComposer or direct WebGL2 renderer
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Live FPS telemetry (every 350ms)
    this.fpsSamples.push(1 / rawDt);
    if (this.fpsSamples.length > 24) this.fpsSamples.shift();
    if (ts - this.lastTelemetryTs > 350) {
      this.lastTelemetryTs = ts;
      const fps = Math.round(this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length);
      this.callbacks.onTelemetry({
        fps,
        scale: this.currentScale,
        cameraDistance: Math.round(d * 10) / 10,
        quality: this.quality,
        starCountRendered: this.totalStarsRendered,
        drawCalls: this.renderer.info.render.calls,
        hdrEnabled: this.hdrEnabled,
        motionPaused: this.motionPaused,
      });
    }

    this.rafId = requestAnimationFrame((next) => this.tick(next));
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    cancelAnimationFrame(this.resizeRafId);
    this.ro.disconnect();

    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerUp);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);

    this.disposeGroup(this.dynamicGroup);
    if (this.skyDomeMesh) {
      this.skyDomeMesh.geometry.dispose();
      (this.skyDomeMesh.material as THREE.Material).dispose();
    }
    this.selectionRing.geometry.dispose();
    (this.selectionRing.material as THREE.Material).dispose();
    if (this.composer) this.composer.dispose();
    this.renderer.dispose();
    if (el.parentNode) el.parentNode.removeChild(el);
  }
}
