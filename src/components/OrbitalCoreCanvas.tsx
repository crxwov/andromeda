import React, { useEffect, useRef } from 'react';

export type CoreVisualMode = 'orb' | 'nebula' | 'mountain' | 'horizon';

interface OrbitalCoreCanvasProps {
  mode: CoreVisualMode;
  className?: string;
  paused?: boolean;
  /** Optional 0..1 intensity for spectrum/activity */
  activity?: number;
  /** When false, renders smoothly even if host OS flags prefers-reduced-motion */
  respectSystemReduced?: boolean;
}

function fbm2(x: number, y: number): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    value +=
      amp *
      (Math.sin(x * freq + Math.cos(y * freq * 0.9)) * 0.5 +
        Math.cos(y * freq * 1.15 - Math.sin(x * freq * 0.72)) * 0.5);
    freq *= 2.04;
    amp *= 0.48;
  }
  return value;
}

/**
 * High-detail 60fps obsidian canvas engine modeled on Ref1 (stippled dotted
 * AI orb + hemisphere rings + multi-hue bokeh galaxy nebula), Photo 4 (dense
 * 3D perspective point-cloud mountain terrain + telemetry spectrum), and a
 * serene dual-orb luminous bridge wave replacing crude silhouettes.
 */
export const OrbitalCoreCanvas: React.FC<OrbitalCoreCanvasProps> = ({
  mode,
  className = '',
  paused = false,
  activity = 0.65,
  respectSystemReduced = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const systemReduced =
      respectSystemReduced && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let width = 1;
    let height = 1;
    let dpr = 1;
    let pointerX = 0.5;
    let pointerY = 0.5;
    let smoothX = 0.5;
    let smoothY = 0.5;
    let t = 0;

    // True M31 Andromeda spiral galaxy particle system (based on real astrophysics):
    // Population II warm bulge, 2 logarithmic spiral arms + 2 spurs, dust extinction lanes,
    // Population I blue-white OB young clusters, H-alpha rose-magenta H-II knots, and deep field stars.
    interface GalaxyParticle {
      x: number;
      y: number;
      size: number;
      color: string;
      alpha: number;
      speed: number;
      radius: number;
      baseAngle: number;
      isSpike?: boolean;
    }
    const seeded = (n: number) => {
      const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
      return s - Math.floor(s);
    };
    const galaxyParticles: GalaxyParticle[] = [];
    // 1. Central spheroidal warm bulge (old Population II stars — enriched density)
    for (let i = 0; i < 680; i++) {
      const r = Math.pow(seeded(i * 3 + 1), 1.95) * 0.25;
      const a = seeded(i * 3 + 2) * Math.PI * 2;
      const mix = r / 0.25;
      const color = mix < 0.35 ? '255, 248, 232' : mix < 0.72 ? '248, 206, 146' : '226, 168, 120';
      galaxyParticles.push({
        x: 0,
        y: 0,
        radius: r,
        baseAngle: a,
        size: 0.65 + seeded(i * 3 + 3) * 1.85 * (1 - mix * 0.4),
        color,
        alpha: 0.28 + (1 - mix) * 0.62,
        speed: 0.085 / (r + 0.14),
      });
    }
    // 2. Logarithmic spiral arms + outer young OB blue-white & H-II rose knots (enriched)
    for (let i = 0; i < 1550; i++) {
      const arm = i % 4;
      const isPrimary = arm < 2;
      const r = 0.075 + Math.pow(seeded(i * 5 + 101), 0.92) * (isPrimary ? 0.95 : 0.75);
      const logAngle = 2.65 * Math.log(r * 5.2 + 0.42);
      const scatter = (seeded(i * 5 + 102) + seeded(i * 5 + 103) - 1) * (isPrimary ? 0.32 : 0.44) * (0.55 + r * 0.58);
      const baseAngle = logAngle + (arm * Math.PI) / 2 + scatter;
      const rndCol = seeded(i * 5 + 104);
      const isHII = isPrimary && r > 0.22 && r < 0.88 && rndCol > 0.88;
      let color = '204, 232, 255';
      let size = 0.55 + seeded(i * 5 + 105) * 1.45;
      let alpha = (0.24 + (1 - r * 0.58) * 0.56) * (isPrimary ? 1 : 0.62);
      if (isHII) {
        color = rndCol > 0.945 ? '248, 128, 168' : '216, 98, 142';
        size = 1.5 + seeded(i * 5 + 105) * 2.6;
        alpha = 0.52;
      } else if (r < 0.34) {
        color = '248, 218, 174';
      } else if (rndCol < 0.28) {
        color = '148, 198, 240';
      } else if (rndCol > 0.68) {
        color = '246, 248, 254';
      }
      galaxyParticles.push({
        x: 0,
        y: 0,
        radius: r,
        baseAngle,
        size,
        color,
        alpha,
        speed: 0.042 / (r + 0.22),
      });
    }
    // 3. Dark interstellar dust-lane filaments winding along inner arm edges (KEY for realism!)
    const dustNodes = Array.from({ length: 340 }, (_, i) => {
      const arm = i % 2;
      const r = 0.13 + (i / 340) * 0.74;
      const logAngle = 2.65 * Math.log(r * 5.2 + 0.42) - 0.19 + arm * Math.PI;
      const jitter = (seeded(i * 7 + 700) - 0.5) * 0.13;
      return {
        radius: r,
        baseAngle: logAngle + jitter,
        size: 9 + seeded(i * 7 + 701) * 20,
        speed: 0.042 / (r + 0.22),
        alpha: 0.16 + seeded(i * 7 + 702) * 0.22,
      };
    });
    // 4. Deep background parallax stars + 8 delicate diffraction-spike hero stars
    const fieldStars = Array.from({ length: 240 }, (_, i) => ({
      u: seeded(i * 11 + 1200),
      v: seeded(i * 11 + 1201),
      size: i < 8 ? 1.8 + seeded(i) * 1.2 : 0.55 + seeded(i * 11 + 1202) * 0.95,
      alpha: i < 8 ? 0.88 : 0.14 + seeded(i * 11 + 1203) * 0.48,
      phase: seeded(i * 11 + 1204) * Math.PI * 2,
      warm: i % 3 === 0,
      spike: i < 8,
    }));

    // Ultra-fine 2,200-point Fibonacci sphere lattice (Ref1 2.8s-6.8s)
    const spherePts = Array.from({ length: 2200 }, (_, i) => {
      const golden = Math.PI * (3 - Math.sqrt(5));
      const y = 1 - (i / 2199) * 2;
      const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      return {
        x: Math.cos(theta) * radiusAtY,
        y,
        z: Math.sin(theta) * radiusAtY,
        band: i % 5 === 0,
      };
    });

    // Orbiting satellite dots around orb
    const satellites = Array.from({ length: 14 }, (_, i) => ({
      angle: (i / 14) * Math.PI * 2,
      tilt: (i % 3 - 1) * 0.32,
      radiusMul: 1.2 + (i % 3) * 0.16,
      speed: 0.18 + (i % 4) * 0.05,
      warm: i % 2 === 0,
    }));

    const drawOrb = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      const cx = width * 0.5;
      const cy = height * 0.36;
      const minSide = Math.min(width, height);
      const R = minSide * 0.24;

      // Ambient atmospheric glow
      const halo = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 2.1);
      halo.addColorStop(0, 'rgba(232, 206, 174, 0.12)');
      halo.addColorStop(0.38, 'rgba(138, 178, 198, 0.05)');
      halo.addColorStop(0.75, 'rgba(40, 36, 54, 0.025)');
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, width, height);

      // Concentric undulating horizon wave lattice underneath orb (Ref1 2.8s)
      const ringY = cy + R * 1.05;
      const rings = 11;
      for (let rg = 0; rg < rings; rg++) {
        const frac = (rg + 1) / rings;
        const rx = R * (0.68 + frac * 1.56);
        const ry = rx * 0.19;
        const count = Math.round(72 + rg * 26);
        for (let k = 0; k < count; k++) {
          const ang = (k / count) * Math.PI * 2 + time * 0.08 * (rg % 2 === 0 ? 1 : -1);
          const wave = Math.sin(ang * 6 + time * 1.6 + rg * 0.55) * (4.2 + rg * 1.4) * dpr * activity;
          const x = cx + Math.cos(ang) * rx;
          const y = ringY + Math.sin(ang) * ry + wave * 0.38;
          const depthA = 0.09 + (Math.sin(ang) * 0.5 + 0.5) * 0.46;
          const fadeOut = 1 - frac * 0.52;
          const warm = rg === 2 || rg === 5 ? '226, 180, 124' : '236, 236, 244';
          ctx.fillStyle = `rgba(${warm}, ${(depthA * fadeOut).toFixed(3)})`;
          const s = (0.9 + (1 - frac) * 0.75) * dpr;
          ctx.fillRect(x, y, s, s);
        }
      }

      // Precision engraved astrolabe meridian rings & outer degree ticks
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
      ctx.lineWidth = Math.max(1, dpr * 0.85);
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.18, Math.PI * 1.02 + Math.sin(time * 0.4) * 0.05, Math.PI * 1.98 + Math.sin(time * 0.4) * 0.05);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(226, 180, 124, 0.28)';
      ctx.setLineDash([4 * dpr, 7 * dpr]);
      ctx.lineDashOffset = -time * 18 * dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.44, Math.PI * 1.06, Math.PI * 1.94);
      ctx.stroke();

      // Engraved dial tick marks along outer hemisphere arc
      ctx.setLineDash([]);
      const ticks = 48;
      for (let ti = 0; ti <= ticks; ti++) {
        const ang = Math.PI * (1.04 + (ti / ticks) * 0.92);
        const major = ti % 6 === 0;
        const r1 = R * (major ? 1.5 : 1.52);
        const r2 = R * (major ? 1.59 : 1.56);
        ctx.strokeStyle = major ? 'rgba(226, 180, 124, 0.42)' : 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = Math.max(0.7, (major ? 1.05 : 0.65) * dpr);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
        ctx.stroke();
      }
      ctx.restore();

      // Faint inner volumetric tilted equatorial ellipses
      ctx.save();
      ctx.translate(cx, cy);
      const tiltAngles = [0.32, -0.46];
      for (let ei = 0; ei < tiltAngles.length; ei++) {
        ctx.save();
        ctx.rotate(tiltAngles[ei] + Math.sin(time * 0.2 + ei) * 0.04);
        ctx.strokeStyle = ei === 0 ? 'rgba(226, 180, 124, 0.16)' : 'rgba(135, 186, 201, 0.15)';
        ctx.lineWidth = Math.max(0.8, 0.8 * dpr);
        ctx.beginPath();
        ctx.ellipse(0, 0, R * (1.28 + ei * 0.12), R * 0.32, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // Inner dark matte glass core
      const inner = ctx.createRadialGradient(cx - R * 0.28, cy - R * 0.3, R * 0.04, cx, cy, R * 0.99);
      inner.addColorStop(0, 'rgba(42, 38, 52, 0.62)');
      inner.addColorStop(0.68, 'rgba(10, 10, 14, 0.92)');
      inner.addColorStop(1, 'rgba(5, 5, 8, 0.98)');
      ctx.fillStyle = inner;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.985, 0, Math.PI * 2);
      ctx.fill();

      // Rim glow ring
      ctx.strokeStyle = 'rgba(235, 224, 206, 0.22)';
      ctx.lineWidth = Math.max(1, dpr * 0.9);
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      // Rotate sphere continuously + follow pointer
      const rotY = time * 0.26 + (smoothX - 0.5) * 0.85;
      const rotX = -0.18 + (smoothY - 0.5) * 0.42;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      for (const p of spherePts) {
        const breathe = 1 + Math.sin(time * 1.6 + p.y * 4.2 + p.x * 3.1) * 0.028 * activity;
        const x1 = p.x * cosY - p.z * sinY;
        const z1 = p.x * sinY + p.z * cosY;
        const y2 = p.y * cosX - z1 * sinX;
        const z2 = p.y * sinX + z1 * cosX;

        const px = cx + x1 * R * breathe;
        const py = cy + y2 * R * breathe;
        const rim = Math.sqrt(Math.max(0, x1 * x1 + y2 * y2));
        const front = z2 * 0.5 + 0.5;
        const alpha = Math.min(0.96, (0.09 + front * 0.48 + Math.pow(rim, 3) * 0.56) * (z2 > -0.25 ? 1 : 0.36));
        const size = (0.78 + front * 1.0 + (p.band ? 0.38 : 0)) * dpr;

        if (p.band && rim > 0.65 && z2 > 0) {
          ctx.fillStyle = `rgba(232, 190, 138, ${Math.min(0.95, alpha * 1.15).toFixed(3)})`;
        } else {
          ctx.fillStyle = `rgba(244, 244, 248, ${alpha.toFixed(3)})`;
        }
        ctx.fillRect(px - size * 0.5, py - size * 0.5, size, size);
      }

      // Luminous orbiting satellite particles + faint connecting orbital filaments
      const satCoords: Array<{ x: number; y: number }> = [];
      for (const sat of satellites) {
        const a = sat.angle + time * sat.speed;
        const sx = cx + Math.cos(a) * R * sat.radiusMul;
        const sy = cy + Math.sin(a) * R * (0.45 + sat.tilt);
        satCoords.push({ x: sx, y: sy });
        const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, 7 * dpr);
        const col = sat.warm ? '226, 180, 124' : '142, 198, 214';
        glow.addColorStop(0, `rgba(${col}, 0.96)`);
        glow.addColorStop(0.45, `rgba(${col}, 0.34)`);
        glow.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sx, sy, 7 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.save();
      ctx.strokeStyle = 'rgba(226, 180, 124, 0.08)';
      ctx.lineWidth = Math.max(0.6, 0.6 * dpr);
      for (let i = 0; i < satCoords.length; i++) {
        const next = satCoords[(i + 1) % satCoords.length];
        if (Math.hypot(satCoords[i].x - next.x, satCoords[i].y - next.y) < R * 1.15) {
          ctx.beginPath();
          ctx.moveTo(satCoords[i].x, satCoords[i].y);
          ctx.lineTo(next.x, next.y);
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    // True M31 Andromeda Spiral Galaxy Renderer (dust lanes + warm bulge + OB blue arms + H-II knots)
    const drawNebula = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      const cx = width * 0.5 + (smoothX - 0.5) * width * 0.045;
      const cy = height * 0.48 + (smoothY - 0.5) * height * 0.04;
      const maxR = Math.min(width * 0.68, height * 0.78);
      const tilt = -0.34 + (smoothX - 0.5) * 0.08; // Iconic M31 diagonal tilt
      const squash = 0.46 + (smoothY - 0.5) * 0.06; // ~63 deg inclination foreshortening
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);

      const project = (r: number, ang: number) => {
        const lx = Math.cos(ang) * r * maxR;
        const ly = Math.sin(ang) * r * maxR * squash;
        return {
          x: cx + lx * cosT - ly * sinT,
          y: cy + lx * sinT + ly * cosT,
        };
      };

      // Deep background starfield with gentle parallax & 5 diffraction-spike hero stars
      for (const st of fieldStars) {
        const sx = st.u * width + (smoothX - 0.5) * (st.spike ? 16 : 6) * dpr;
        const sy = st.v * height + (smoothY - 0.5) * (st.spike ? 12 : 4) * dpr;
        const tw = 0.6 + 0.4 * Math.sin(time * 1.4 + st.phase);
        const col = st.warm ? '248, 224, 188' : '206, 228, 255';
        ctx.fillStyle = `rgba(${col}, ${(st.alpha * tw).toFixed(3)})`;
        ctx.fillRect(sx, sy, st.size * dpr, st.size * dpr);
        if (st.spike) {
          const sp = 14 * dpr * tw;
          ctx.strokeStyle = `rgba(${col}, ${(0.28 * tw).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.7, 0.7 * dpr);
          ctx.beginPath();
          ctx.moveTo(sx - sp, sy);
          ctx.lineTo(sx + sp, sy);
          ctx.moveTo(sx, sy - sp);
          ctx.lineTo(sx, sy + sp);
          ctx.stroke();
        }
      }

      // Soft sweeping galactic disc ambient glow (oriented along M31 tilt!)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);
      ctx.scale(1, squash * 1.18);
      const discGlow = ctx.createRadialGradient(0, 0, maxR * 0.02, 0, 0, maxR * 1.08);
      discGlow.addColorStop(0, 'rgba(255, 246, 224, 0.78)');
      discGlow.addColorStop(0.18, 'rgba(248, 206, 142, 0.42)');
      discGlow.addColorStop(0.45, 'rgba(132, 182, 238, 0.24)');
      discGlow.addColorStop(0.76, 'rgba(182, 102, 146, 0.11)');
      discGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = discGlow;
      ctx.beginPath();
      ctx.arc(0, 0, maxR * 1.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Additive glowing stellar populations (Bulge + Spiral Arms + OB + H-II knots)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const p of galaxyParticles) {
        const ang = p.baseAngle + time * p.speed;
        const pos = project(p.radius, ang);
        const tw = 0.72 + 0.28 * Math.sin(time * 1.6 + p.baseAngle * 3);
        const rad = p.size * dpr * 2.1;
        const grad = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, rad);
        grad.addColorStop(0, `rgba(${p.color}, ${(p.alpha * tw).toFixed(3)})`);
        grad.addColorStop(0.4, `rgba(${p.color}, ${(p.alpha * tw * 0.34).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${p.color}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Dark interstellar dust-lane extinction carving across inner spiral arms
      for (const d of dustNodes) {
        const pos = project(d.radius, d.baseAngle + time * d.speed);
        const dr = d.size * dpr;
        const dg = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, dr);
        dg.addColorStop(0, `rgba(10, 6, 5, ${(d.alpha * 0.88).toFixed(3)})`);
        dg.addColorStop(0.55, `rgba(16, 9, 8, ${(d.alpha * 0.4).toFixed(3)})`);
        dg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = dg;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, dr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Luminous thermal galactic core singularity flare (blended softly after dust!)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const coreR = maxR * 0.16;
      const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
      core.addColorStop(0, 'rgba(255, 252, 240, 0.92)');
      core.addColorStop(0.22, 'rgba(252, 214, 152, 0.45)');
      core.addColorStop(0.65, 'rgba(224, 156, 108, 0.12)');
      core.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // DENSE 3D PERSPECTIVE POINT-CLOUD MOUNTAIN (Photo 4 inspired, razor-sharp volumetric ridge!)
    const drawMountain = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      const pxShift = (smoothX - 0.5) * 0.42;
      const pyShift = (smoothY - 0.5) * 0.04;

      // Subtle atmospheric crest glow behind central peak
      const glow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.46,
        width * 0.02,
        width * 0.5,
        height * 0.52,
        width * 0.46
      );
      glow.addColorStop(0, 'rgba(244, 240, 232, 0.09)');
      glow.addColorStop(0.45, 'rgba(226, 180, 124, 0.04)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // Subtle hairline grid overlay matching Photo 4
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = Math.max(1, dpr * 0.7);
      for (let i = 1; i < 6; i++) {
        const y = (height * 0.76 * i) / 6;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      for (let i = 1; i < 8; i++) {
        const x = (width * i) / 8;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height * 0.8);
        ctx.stroke();
      }

      const rows = 58;
      const cols = 156;
      const horizonY = height * (0.28 + pyShift);
      const floorY = height * 0.81;

      for (let r = 0; r < rows; r++) {
        const depth = r / (rows - 1); // 0 far -> 1 near
        const persp = Math.pow(depth, 1.38);
        const yBase = horizonY + persp * (floorY - horizonY);
        const rowSpread = 0.78 + persp * 0.44;
        const fade = Math.min(1, depth * 2.4) * (1 - Math.max(0, depth - 0.85) * 3.8);

        for (let c = 0; c < cols; c++) {
          const u = c / (cols - 1);
          const xNorm = (u - 0.5) * 2; // -1..1
          const nx = xNorm * 2.2 + pxShift + Math.sin(time * 0.14) * 0.12;
          const nz = depth * 3.4 - time * 0.22;

          // Dramatic central massif + flanking ridges (Photo 4 silhouette)
          const mainMass = Math.exp(-Math.pow((xNorm + 0.02) * 2.35, 2));
          const leftShoulder = Math.exp(-Math.pow((xNorm + 0.52) * 3.4, 2)) * 0.58;
          const rightShoulder = Math.exp(-Math.pow((xNorm - 0.48) * 3.0, 2)) * 0.66;
          const valleyMask = Math.sin(depth * Math.PI);
          const n = fbm2(nx * 1.4, nz * 1.15);
          const ridged = 1 - Math.abs(n);
          const elev =
            Math.max(0, (mainMass + leftShoulder + rightShoulder) * (0.35 + ridged * 0.82)) *
            (0.28 + valleyMask * 0.92);

          if (elev < 0.045) continue;

          const px = width * 0.5 + (u - 0.5) * width * rowSpread;
          const py = yBase - elev * height * (0.32 + persp * 0.22);
          if (px < 0 || px > width || py < 6 * dpr || py > height * 0.82) continue;

          // Bright icy white crest fading to warm amber mid-slope and cool grey base
          const bright = Math.min(0.95, fade * (0.14 + Math.pow(elev, 1.15) * 1.05));
          const sz = (0.75 + persp * 1.15 + elev * 0.65) * dpr;

          if (elev > 0.68) {
            ctx.fillStyle = `rgba(252, 252, 255, ${bright.toFixed(3)})`;
          } else if (elev > 0.42) {
            ctx.fillStyle = `rgba(232, 198, 154, ${(bright * 0.92).toFixed(3)})`;
          } else {
            ctx.fillStyle = `rgba(176, 184, 198, ${(bright * 0.72).toFixed(3)})`;
          }
          ctx.fillRect(px, py, sz, sz);
        }
      }

      // Crisp bottom waveform spectrum (Ref2 frame 7.0s + Photo 4 bottom telemetry)
      const bars = 104;
      const bw = width / bars;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.fillRect(0, height * 0.835, width, Math.max(1, dpr * 0.8));

      for (let i = 0; i < bars; i++) {
        const u = i / bars;
        const env = Math.sin(u * Math.PI);
        const amp =
          (Math.abs(Math.sin(u * 19 + time * 0.7)) * 0.55 +
            Math.abs(Math.cos(u * 43 - time * 0.45)) * 0.45) *
          (0.2 + env * 0.8);
        const bh = Math.max(2 * dpr, amp * height * 0.145);
        const bx = i * bw + bw * 0.25;
        const by = height - bh;
        const tone = i % 4 === 0 ? '212, 128, 96' : i % 4 === 1 ? '234, 194, 140' : '222, 224, 232';
        ctx.fillStyle = `rgba(${tone}, ${(0.28 + amp * 0.58).toFixed(2)})`;
        ctx.fillRect(bx, by, Math.max(1, bw * 0.44), bh);
      }
    };

    // SERENE DUAL-ORB PARTICLE WAVE + LUMINOUS BRIDGE ARC (replaces crude stick figures!)
    const drawHorizon = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      const pxShift = (smoothX - 0.5) * 0.24;

      // Flowing perspective particle sea
      const cols = 136;
      const rows = 40;
      for (let r = 0; r < rows; r++) {
        const v = r / (rows - 1);
        for (let c = 0; c < cols; c++) {
          const u = c / (cols - 1);
          const wave =
            Math.sin(u * 7.2 + time * 0.65 + v * 2.4) * 0.065 +
            Math.cos(u * 13.5 - time * 0.42 - v * 1.9) * 0.028;
          const crest = Math.exp(-Math.pow((u - 0.5 + pxShift * 0.08) * 2.4, 2)) * 0.16;
          const x = u * width;
          const y = height * (0.34 + v * 0.64) - (wave + crest * (1 - v * 0.62)) * height;
          const a = (1 - Math.abs(v - 0.34) * 1.25) * (0.16 + Math.sin(u * Math.PI) * 0.56);
          if (a <= 0.03) continue;
          const warm = crest > 0.09 && v < 0.4 ? '226, 184, 134' : '236, 236, 244';
          ctx.fillStyle = `rgba(${warm}, ${Math.min(0.82, a).toFixed(3)})`;
          ctx.fillRect(x, y, 1.3 * dpr, 1.3 * dpr);
        }
      }

      // Two luminous connection nodes joined by an animated golden parabolic bridge arc (DUO metaphor)
      const leftX = width * (0.38 + pxShift * 0.03);
      const rightX = width * (0.62 + pxShift * 0.03);
      const nodeY = height * 0.35;
      const midX = (leftX + rightX) * 0.5;
      const apexY = height * 0.12 + Math.sin(time * 0.9) * 5 * dpr;

      // Subtle glowing arc bridge
      ctx.save();
      const arcGrad = ctx.createLinearGradient(leftX, nodeY, rightX, nodeY);
      arcGrad.addColorStop(0, 'rgba(226, 180, 124, 0.55)');
      arcGrad.addColorStop(0.5, 'rgba(250, 246, 240, 0.85)');
      arcGrad.addColorStop(1, 'rgba(135, 186, 201, 0.55)');
      ctx.strokeStyle = arcGrad;
      ctx.lineWidth = 1.4 * dpr;
      ctx.beginPath();
      ctx.moveTo(leftX, nodeY);
      ctx.quadraticCurveTo(midX, apexY, rightX, nodeY);
      ctx.stroke();

      // Secondary dotted echo arc
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.setLineDash([3 * dpr, 6 * dpr]);
      ctx.lineDashOffset = -time * 16 * dpr;
      ctx.beginPath();
      ctx.moveTo(leftX, nodeY);
      ctx.quadraticCurveTo(midX, apexY - 22 * dpr, rightX, nodeY);
      ctx.stroke();
      ctx.restore();

      // Traveling light pulses along the bridge arc
      for (let i = 0; i < 3; i++) {
        const p = (time * 0.24 + i / 3) % 1;
        const q = 1 - p;
        const bx = q * q * leftX + 2 * q * p * midX + p * p * rightX;
        const by = q * q * nodeY + 2 * q * p * apexY + p * p * nodeY;
        const pg = ctx.createRadialGradient(bx, by, 0, bx, by, 9 * dpr);
        pg.addColorStop(0, 'rgba(255, 248, 232, 0.98)');
        pg.addColorStop(0.5, 'rgba(226, 180, 124, 0.35)');
        pg.addColorStop(1, 'rgba(226, 180, 124, 0)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(bx, by, 9 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Left (SOLO amber) & Right (DUO cyan) luminous halo orbs
      const orbs = [
        { x: leftX, y: nodeY, col: '226, 180, 124' },
        { x: rightX, y: nodeY, col: '135, 186, 201' },
      ];
      for (const orb of orbs) {
        const pulse = 1 + Math.sin(time * 1.9 + orb.x * 0.01) * 0.14;
        const outer = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, 44 * dpr * pulse);
        outer.addColorStop(0, `rgba(${orb.col}, 0.85)`);
        outer.addColorStop(0.28, `rgba(${orb.col}, 0.24)`);
        outer.addColorStop(1, `rgba(${orb.col}, 0)`);
        ctx.fillStyle = outer;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, 44 * dpr * pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = `rgba(${orb.col}, 0.38)`;
        ctx.lineWidth = Math.max(1, 0.9 * dpr);
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, 14 * dpr * pulse, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#faf8f4';
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, 3.2 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawFrame = () => {
      smoothX += (pointerX - smoothX) * 0.08;
      smoothY += (pointerY - smoothY) * 0.08;
      if (mode === 'orb') drawOrb(t);
      else if (mode === 'nebula') drawNebula(t);
      else if (mode === 'mountain') drawMountain(t);
      else drawHorizon(t);
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = Math.max(1, Math.round(rect.width * dpr));
      height = Math.max(1, Math.round(rect.height * dpr));
      canvas.width = width;
      canvas.height = height;
      drawFrame();
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerX = (e.clientX - rect.left) / Math.max(1, rect.width);
      pointerY = (e.clientY - rect.top) / Math.max(1, rect.height);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const tick = () => {
      drawFrame();
      if (!paused && !systemReduced) {
        t += 0.018;
        raf = requestAnimationFrame(tick);
      }
    };

    resize();
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [mode, paused, activity, respectSystemReduced]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
};
