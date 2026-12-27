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
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.18, 'rgba(255, 255, 255, 0.42)');
    grad.addColorStop(0.45, 'rgba(220, 228, 245, 0.10)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildEllipseLine(radiusX: number, radiusZ: number, segments = 128): THREE.BufferGeometry {
  const pts: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(Math.cos(a) * radiusX, 0, Math.sin(a) * radiusZ);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

/**
 * Pure 3D Life-Rings Orrery — ZERO dust particles, ZERO fake 2D CSS overlays.
 * Rings, planets, central core, and projected labels all rotate together in locked 3D space.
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
  private readonly coreSphere: THREE.Mesh;
  private readonly coreSprite: THREE.Sprite;
  private readonly placeholderRing: THREE.LineLoop;
  private readonly glowTexture: THREE.CanvasTexture;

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

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
    this.renderer.setClearColor(0x030303, 1);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.cursor = 'grab';
    this.renderer.domElement.style.touchAction = 'pan-y';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030303);
    this.scene.add(this.rootGroup);

    this.camera = new THREE.PerspectiveCamera(38, this.width / this.height, 0.5, 160);
    this.camera.position.set(0, 8.2, 22);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    // Plain mouse wheel scrolls the page effortlessly; Ctrl+Wheel zooms camera
    this.controls.enableZoom = false;
    this.controls.minDistance = 8.5;
    this.controls.maxDistance = 42;
    this.controls.autoRotate = !this.reducedMotion;
    this.controls.autoRotateSpeed = 0.25;

    // Clean luminous core star (no dust particles!)
    this.glowTexture = createGlowTexture();
    const coreGeo = new THREE.SphereGeometry(0.46, 28, 28);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xf6f8fc });
    this.coreSphere = new THREE.Mesh(coreGeo, coreMat);
    this.rootGroup.add(this.coreSphere);

    const spriteMat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coreSprite = new THREE.Sprite(spriteMat);
    this.coreSprite.scale.set(4.6, 4.6, 1);
    this.rootGroup.add(this.coreSprite);

    // Single initial hairline 3D placeholder ring (visible right after "Сделать тык" before spheres are added)
    const phGeo = buildEllipseLine(4.6, 4.6, 128);
    const phMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.28,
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

    // Show single placeholder ring right after "Сделать тык" if user hasn't named a sphere yet
    this.placeholderRing.visible = initialized && rings.length === 0;
    this.coreSprite.scale.setScalar(initialized ? 3.8 : 4.8);
    (this.coreSprite.material as THREE.SpriteMaterial).opacity = initialized ? 0.58 : 0.78;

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
        entry.labelEl.remove();
        this.entries.delete(id);
      }
    }

    // Add or update active rings
    rings.forEach((meta, idx) => {
      const radius = 3.8 + idx * 1.65;
      const tiltX = (idx % 2 === 0 ? 1 : -1) * (0.16 + (idx % 4) * 0.11);
      const tiltZ = ((idx % 3) - 1) * 0.19;
      const existing = this.entries.get(meta.id);

      if (existing) {
        existing.meta = meta;
        existing.radius = radius;
        existing.tiltGroup.rotation.set(tiltX, 0, tiltZ);
        existing.ringLine.geometry.dispose();
        existing.ringLine.geometry = buildEllipseLine(radius, radius * 0.96, 128);
        existing.planetMat.color.set(meta.color);
        existing.ringMat.color.set(meta.color);
        existing.haloMat.color.set(meta.color);
        const dot = existing.labelEl.querySelector('.lr3d-dot') as HTMLElement | null;
        if (dot) dot.style.backgroundColor = meta.color;
        const txt = existing.labelEl.querySelector('.lr3d-text') as HTMLElement | null;
        if (txt) txt.textContent = meta.name;
        existing.labelEl.style.setProperty('--planet-color', meta.color);
        return;
      }

      const tiltGroup = new THREE.Group();
      tiltGroup.rotation.set(tiltX, 0, tiltZ);

      const ringGeo = buildEllipseLine(radius, radius * 0.96, 128);
      const ringMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(meta.color),
        transparent: true,
        opacity: 0.34,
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

      const haloGeo = new THREE.RingGeometry(0.46, 0.56, 32);
      const haloMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(meta.color),
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      planetGroup.add(haloMesh);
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
        radius,
        speed,
        angle,
        labelEl,
      });
    });

    // Pull camera back gracefully as more rings are added so everything fits cleanly
    if (rings.length > 0 && !selectedId) {
      const targetDist = Math.min(34, Math.max(16, 13.5 + rings.length * 2.2));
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
    const dist = Math.min(34, Math.max(18, 15 + n * 2.1));
    this.camera.position.set(0, dist * 0.36, dist * 0.93);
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
  }

  private readonly loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
    if (this.contextLost) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now;
    this.elapsed += dt;

    // Gentle core breathing
    const pulse = 1 + Math.sin(this.elapsed * 1.4) * 0.05;
    this.coreSphere.scale.setScalar(pulse);
    if (this.placeholderRing.visible) {
      this.placeholderRing.rotation.y += dt * 0.08;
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

      const ringOpacityTarget = isSelected ? 0.85 : isHovered ? 0.68 : this.selectedId ? 0.14 : 0.34;
      entry.ringMat.opacity += (ringOpacityTarget - entry.ringMat.opacity) * Math.min(1, dt * 7);
      entry.haloMat.opacity = isSelected ? 0.72 : isHovered ? 0.56 : 0.28;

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
      entry.labelEl.remove();
    }
    this.entries.clear();
    this.coreSphere.geometry.dispose();
    (this.coreSphere.material as THREE.Material).dispose();
    (this.coreSprite.material as THREE.Material).dispose();
    this.glowTexture.dispose();
    this.placeholderRing.geometry.dispose();
    (this.placeholderRing.material as THREE.Material).dispose();
    this.controls.dispose();
    this.renderer.dispose();
    dom.remove();
  }
}
