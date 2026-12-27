import React, { useEffect, useRef } from 'react';

interface OrbitWavesShaderProps {
  className?: string;
}

const VERTEX_SRC = `#version 300 es
in vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAGMENT_SRC = `#version 300 es
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform float uLight;

out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = rot * p * 2.03 + vec2(2.3, 6.9);
    a *= 0.49;
  }
  return v;
}

// Gentle photographic highlight roll-off preserves luminous spiral arms and soft cores
vec3 softRollOff(vec3 x) {
  return x / (1.0 + x * 0.48);
}

vec3 starLayer(vec2 uv, float scale, float seed, float t, float spikeBoost) {
  vec2 gv = fract(uv * scale) - 0.5;
  vec2 id = floor(uv * scale) + seed;
  vec2 rnd = hash22(id);
  float h = hash21(id + 11.4);
  if (h < 0.84) return vec3(0.0);

  vec2 offs = (rnd - 0.5) * 0.72;
  vec2 dv = gv - offs;
  float d = length(dv);
  float tw = 0.66 + 0.34 * sin(t * (1.0 + rnd.x * 2.5) + h * 54.0);
  float core = smoothstep(mix(0.015, 0.042, pow(rnd.y, 2.2)), 0.0, d) + exp(-d * 34.0) * 0.2;

  float spikes = 0.0;
  if (h > 0.968 && spikeBoost > 0.0) {
    spikes = (exp(-abs(dv.x) * 140.0) * exp(-abs(dv.y) * 16.0) +
              exp(-abs(dv.y) * 140.0) * exp(-abs(dv.x) * 16.0)) * 0.48 * spikeBoost;
  }

  vec3 tint = mix(vec3(0.70, 0.76, 1.0), vec3(0.98, 0.94, 0.87), rnd.x);
  return tint * (core + spikes) * tw * (0.38 + 0.62 * rnd.y);
}

// Render an inclined spiral galaxy (warm bone or cool periwinkle palette)
vec3 renderGalaxy(
  vec2 p,
  vec2 center,
  float tilt,
  float squash,
  float scale,
  float armTwist,
  float rotDir,
  float t,
  vec3 coreCol,
  vec3 armCol,
  vec3 knotCol
) {
  vec2 raw = (p - center) * scale;
  float ct = cos(tilt);
  float st = sin(tilt);
  vec2 rxy = mat2(ct, -st, st, ct) * raw;
  vec2 disk = vec2(rxy.x, rxy.y * squash);

  float r = length(disk);
  float ang = atan(disk.y, disk.x);
  vec2 q = vec2(fbm(disk * 2.2 + vec2(t, -t * 0.6)), fbm(disk * 2.2 + vec2(5.1, 3.2) - t * 0.5));
  float neb = fbm(disk * 3.9 + q * 1.15 - vec2(t * 0.35 * rotDir, 0.0));

  float logR = log(max(r, 0.03));
  float arm1 = pow(0.5 + 0.5 * cos(ang * 2.0 - logR * armTwist * rotDir + q.x * 2.1 - t * 1.1 * rotDir), 1.85);
  float arm2 = pow(0.5 + 0.5 * cos(ang * 4.0 - logR * (armTwist * 1.55) * rotDir + q.y * 2.6 - t * 0.75 * rotDir), 2.3);
  float spiral = mix(arm1, arm2, 0.32);

  // Dark dust lane tracing inner edge of spiral arm
  float dust = pow(0.5 + 0.5 * cos(ang * 2.0 - logR * armTwist * rotDir + 0.8 + q.x * 2.3 - t * 1.1 * rotDir), 2.5);
  float dustCut = smoothstep(0.16, 0.75, dust * neb) * exp(-r * 1.65) * smoothstep(0.06, 0.25, r);

  float env = exp(-r * 1.52) * (0.30 + 0.70 * spiral) * (0.48 + 0.85 * neb);
  float bulge = exp(-length(rxy * vec2(1.0, 1.35)) * 4.5);
  float nucleus = exp(-length(rxy) * 14.5);
  float knots = smoothstep(0.66, 0.92, fbm(disk * 7.2 + q * 1.6)) * env * smoothstep(0.14, 0.45, r);

  vec3 gStars = starLayer(disk * 1.15 + vec2(t * 0.06 * rotDir, 0.0), 38.0, 23.4, t * 12.0, 0.0) * env * 1.75;

  vec3 c = armCol * (env * 0.74 + spiral * exp(-r * 2.0) * 0.22)
         + knotCol * knots * 0.58
         + coreCol * (bulge * 0.62 + nucleus * 0.78)
         + gStars;
  return c * (1.0 - dustCut * 0.46);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
  vec2 mOff = (uMouse - 0.5) * vec2(aspect, 1.0);

  float slowT = uTime * 0.06;
  vec2 camP = p - mOff * 0.085;

  vec3 bg = vec3(0.022, 0.023, 0.034);
  vec3 col = bg;

  // Two interacting galaxies flanking the center text pocket
  vec2 centerA = vec2(-0.42 * aspect, 0.04);
  vec2 centerB = vec2(0.42 * aspect, -0.06);

  vec3 galA = renderGalaxy(
    camP,
    centerA,
    0.42 + (uMouse.x - 0.5) * 0.08,
    2.1,
    1.85,
    4.6,
    1.0,
    slowT,
    vec3(0.98, 0.94, 0.86),
    vec3(0.76, 0.74, 0.88),
    vec3(0.96, 0.86, 0.76)
  );

  vec3 galB = renderGalaxy(
    camP,
    centerB,
    -0.5 + (uMouse.y - 0.5) * 0.08,
    2.25,
    1.95,
    5.0,
    -1.0,
    slowT * 1.08,
    vec3(0.86, 0.88, 1.0),
    vec3(0.32, 0.36, 0.92),
    vec3(0.74, 0.64, 1.0)
  );

  // Gravitational S-curved tidal dust bridge arcing gently below center text
  float tBridge = clamp((camP.x - centerA.x) / max(centerB.x - centerA.x, 1e-4), 0.0, 1.0);
  float arcY = mix(centerA.y, centerB.y, tBridge) - sin(tBridge * 3.14159265) * 0.24 - sin(tBridge * 6.2831853) * 0.035;
  float bridgeEnv = smoothstep(0.0, 0.14, tBridge) * smoothstep(1.0, 0.86, tBridge);

  vec2 bCoord = vec2(tBridge * 4.5 - slowT * 0.9, (camP.y - arcY) * 8.0);
  float bNoise = fbm(bCoord + vec2(0.0, fbm(bCoord * 1.6) * 1.1));
  float bridgeCore = exp(-abs(camP.y - arcY) * 11.5) * bridgeEnv * smoothstep(0.24, 0.82, bNoise);
  float bridgeMist = exp(-abs(camP.y - arcY) * 4.4) * bridgeEnv * bNoise * 0.45;
  vec3 bridgeStars = starLayer(vec2(camP.x * 1.2 - slowT * 0.03, (camP.y - arcY) * 1.8), 46.0, 31.7, uTime, 0.0)
                   * exp(-abs(camP.y - arcY) * 9.0) * bridgeEnv * 2.2;

  vec3 bridgeTint = mix(vec3(0.95, 0.90, 0.84), vec3(0.56, 0.60, 1.0), tBridge);
  vec3 bridgeCol = bridgeTint * (bridgeCore * 0.52 + bridgeMist * 0.28) + bridgeStars * 0.82;

  // Dense 5-layer deep-space background starfield
  vec3 stars = vec3(0.0);
  stars += starLayer(p - mOff * 0.015, 14.0, 2.3, uTime, 1.0) * 0.92;
  stars += starLayer(p - mOff * 0.03 + vec2(slowT * 0.02, 0.0), 24.0, 12.9, uTime * 1.1, 0.55) * 0.72;
  stars += starLayer(p - mOff * 0.05 - vec2(0.0, slowT * 0.015), 38.0, 28.5, uTime * 0.85, 0.0) * 0.5;
  stars += starLayer(p - mOff * 0.07, 58.0, 49.1, uTime * 0.72, 0.0) * 0.34;
  stars += starLayer(p - mOff * 0.09, 80.0, 74.6, uTime * 0.6, 0.0) * 0.22;

  col += stars + galA + galB + bridgeCol;

  // Gentle photographic roll-off keeps cores unclipped without darkening arms
  col = softRollOff(col);

  // Fine tactile analog film grain
  float grain = (hash21(gl_FragCoord.xy + fract(uTime * 11.0) * 89.0) - 0.5) * 0.052;
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col += grain * (0.45 + luma * 1.0);

  // Seamless fade into background along top, bottom, and outer edges
  float vEdge = smoothstep(0.0, 0.22, uv.y) * smoothstep(1.0, 0.78, uv.y);
  float hEdge = smoothstep(0.0, 0.08, uv.x) * smoothstep(1.0, 0.92, uv.x);
  col = mix(bg, col, vEdge * hEdge);

  if (uLight > 0.5) {
    vec3 bgLight = vec3(0.953, 0.945, 0.925);
    float energy = clamp(length(galA + galB + bridgeCol) * 0.48 + length(stars) * 0.14, 0.0, 1.0);
    vec3 arcTint = mix(vec3(0.42, 0.40, 0.78), vec3(0.24, 0.27, 0.62), smoothstep(-0.3, 0.3, camP.x));
    col = mix(bgLight, arcTint, energy * 0.34 * vEdge * hEdge) + grain * 0.22;
  }

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

export const OrbitWavesShader: React.FC<OrbitWavesShaderProps> = ({ className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    if (!gl) return;

    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX_SRC);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SRC);
    if (!vs || !fs) return;
    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, 'uRes');
    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uMouse = gl.getUniformLocation(prog, 'uMouse');
    const uLight = gl.getUniformLocation(prog, 'uLight');

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let inView = true;
    let tMx = 0.5;
    let tMy = 0.5;
    let mx = 0.5;
    let my = 0.5;
    const start = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      tMx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      tMy = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
    };

    const draw = (now: number) => {
      if (!inView && !reducedMotion) {
        raf = 0;
        return;
      }
      mx += (tMx - mx) * 0.05;
      my += (tMy - my) * 0.05;
      const isLight =
        document.querySelector('meta[name="color-scheme"]')?.getAttribute('content') === 'light';
      gl.useProgram(prog);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, reducedMotion ? 5.0 : (now - start) / 1000);
      gl.uniform2f(uMouse, mx, my);
      gl.uniform1f(uLight, isLight ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (!reducedMotion && inView) raf = requestAnimationFrame(draw);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting;
        if (inView && !raf && !reducedMotion) {
          raf = requestAnimationFrame(draw);
        }
      },
      { threshold: 0.01 }
    );
    io.observe(canvas);

    resize();
    draw(performance.now());
    window.addEventListener('resize', resize);
    canvas.parentElement?.addEventListener('pointermove', onMove, { passive: true });

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener('resize', resize);
      canvas.parentElement?.removeEventListener('pointermove', onMove);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  return <canvas ref={canvasRef} className={`shader-canvas ${className}`} aria-hidden="true" />;
};
