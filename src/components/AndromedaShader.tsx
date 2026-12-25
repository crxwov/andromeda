import React, { useEffect, useRef } from 'react';

interface AndromedaShaderProps {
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
uniform float uReveal;
uniform float uLight;

out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(127.34, 456.21));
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
  for (int i = 0; i < 6; i++) {
    v += a * noise(p);
    p = rot * p * 2.02 + vec2(1.7, 6.9);
    a *= 0.49;
  }
  return v;
}

// Crisp optical starfield with subtle 4-point diffraction glints on bright stars
vec3 starField(vec2 uv, float scale, float seed, float t, float spikeBoost) {
  vec2 gv = fract(uv * scale) - 0.5;
  vec2 id = floor(uv * scale) + seed;
  vec2 rnd = hash22(id);
  float h = hash21(id + 17.3);
  if (h < 0.82) return vec3(0.0);

  vec2 offs = (rnd - 0.5) * 0.72;
  vec2 dv = gv - offs;
  float d = length(dv);

  float twinkle = 0.68 + 0.32 * sin(t * (1.0 + rnd.x * 2.4) + h * 58.0);
  float size = mix(0.011, 0.036, pow(rnd.y, 2.4));
  float star = smoothstep(size, 0.0, d) + exp(-d * 38.0) * 0.22;

  float spikes = 0.0;
  if (h > 0.968 && spikeBoost > 0.0) {
    float sx = exp(-abs(dv.x) * 160.0) * exp(-abs(dv.y) * 16.0);
    float sy = exp(-abs(dv.y) * 160.0) * exp(-abs(dv.x) * 16.0);
    spikes = (sx + sy) * 0.52 * spikeBoost;
  }

  vec3 tint = mix(vec3(0.72, 0.81, 1.0), vec3(1.0, 0.95, 0.86), rnd.x);
  if (rnd.y > 0.84) tint = mix(tint, vec3(0.84, 0.76, 1.0), 0.45);
  return tint * (star + spikes) * twinkle * (0.42 + 0.58 * rnd.y);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
  vec2 mOff = (uMouse - 0.5) * vec2(aspect, 1.0);
  vec2 camP = p - mOff * 0.085;

  float slowT = uTime * 0.042;

  // Sweeping open diagonal Andromeda star-river (no concentric rings or dark core)
  float bandAxis = camP.x * 0.52 - camP.y * 0.86;
  float along = camP.x * 0.86 + camP.y * 0.52;

  // Gentle organic S-curve flow rising brighter toward upper-right
  float flowCurve = sin(along * 1.45 - 0.35) * 0.16 + 0.08;
  float dist = bandAxis - flowCurve;

  // Domain-warped cosmic mist & luminous clouds
  vec2 warpCoord = vec2(along * 1.75 - slowT * 0.9, dist * 2.3 + slowT * 0.45);
  vec2 q = vec2(
    fbm(warpCoord + vec2(1.4, 2.8)),
    fbm(warpCoord + vec2(6.2, 4.1) - slowT * 0.3)
  );
  float cloud = fbm(warpCoord * 1.65 + q * 1.35 - vec2(slowT * 0.25, 0.0));
  float fineVeil = fbm(warpCoord * 3.1 + q * 1.9);

  // Broad luminous veil that grows brighter and airier toward the upper-right tail
  float tailBright = smoothstep(-0.85 * aspect, 0.72 * aspect, along);
  float broadVeil = exp(-dist * dist * 5.2) * (0.35 + 0.78 * cloud);
  float ribbonA = exp(-pow(dist - (q.x - 0.5) * 0.26, 2.0) * 18.0) * smoothstep(0.26, 0.82, cloud);
  float ribbonB = exp(-pow(dist + (q.y - 0.5) * 0.32, 2.0) * 28.0) * smoothstep(0.32, 0.86, fineVeil);
  float upperGlow = exp(-length(camP - vec2(0.42 * aspect, 0.32)) * 1.45) * (0.4 + 0.6 * cloud);

  // 6-layer multi-depth pinpoint starfield
  vec3 stars = vec3(0.0);
  stars += starField(p - mOff * 0.015 + vec2(slowT * 0.025, 0.0), 14.0, 2.1, uTime, 1.0) * 1.1;
  stars += starField(p - mOff * 0.032 - vec2(0.0, slowT * 0.018), 24.0, 11.7, uTime * 1.08, 0.6) * 0.82;
  stars += starField(p - mOff * 0.05 + vec2(slowT * 0.012, slowT * 0.015), 38.0, 29.4, uTime * 0.9, 0.0) * 0.58;
  stars += starField(p - mOff * 0.072, 58.0, 51.2, uTime * 0.78, 0.0) * 0.4;
  // Dense star-river dust embedded along the diagonal veil
  stars += starField(vec2(along * 0.9 - slowT * 0.03, dist * 1.2), 54.0, 73.8, uTime, 0.0) * broadVeil * 2.1;
  stars += starField(vec2(along * 1.1 + slowT * 0.02, dist * 1.5), 76.0, 91.5, uTime * 0.7, 0.0) * broadVeil * 1.4;

  // Fine tactile analog film grain
  float grain = (hash21(gl_FragCoord.xy + fract(uTime * 11.0) * 113.0) - 0.5) * 0.044;

  // Light parchment theme: airy alabaster sky with soft indigo starlight mist
  if (uLight > 0.5) {
    vec3 bgLight = vec3(0.953, 0.945, 0.925);
    vec3 mistBlue = vec3(0.32, 0.36, 0.84);
    vec3 mistLilac = vec3(0.56, 0.48, 0.88);
    vec3 mistInk = vec3(0.16, 0.17, 0.28);

    float density = clamp(broadVeil * 0.55 + ribbonA * 0.48 + ribbonB * 0.32 + upperGlow * 0.42, 0.0, 1.0);
    vec3 mistCol = mix(mistBlue, mistLilac, tailBright * 0.65);
    vec3 col = mix(bgLight, mistCol, density * (0.18 + 0.16 * tailBright));
    col = mix(col, mistInk, clamp(length(stars) * 0.16, 0.0, 0.22));
    float bottomFade = smoothstep(0.0, 0.24, uv.y);
    col = mix(bgLight, col, bottomFade) + grain * 0.22;
    col = mix(bgLight, col, smoothstep(0.0, 1.0, uReveal));
    outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    return;
  }

  // Dark obsidian void with luminous silver-periwinkle & warm champagne tail
  vec3 voidBg = vec3(0.022, 0.023, 0.035);
  vec3 deepIndigo = vec3(0.20, 0.25, 0.72);
  vec3 periwinkle = vec3(0.58, 0.62, 1.0);
  vec3 lilacMist = vec3(0.76, 0.68, 1.0);
  vec3 champagneTail = vec3(0.96, 0.94, 0.90);

  vec3 col = voidBg;
  col += deepIndigo * (broadVeil * 0.48 + upperGlow * 0.42);
  col += periwinkle * (broadVeil * 0.32 + ribbonA * 0.42) * (0.55 + 0.55 * tailBright);
  col += lilacMist * (ribbonB * 0.38 + upperGlow * 0.26) * (0.4 + 0.7 * tailBright);
  col += champagneTail * (ribbonA * 0.26 + ribbonB * 0.22 + upperGlow * 0.16) * tailBright;
  col += stars * 0.96;

  // Keep lower-left slightly calmer so headline text stays razor sharp
  float leftCalm = smoothstep(-0.72 * aspect, 0.18 * aspect, p.x + p.y * 0.35);
  col = mix(voidBg + stars * 0.42, col, 0.42 + 0.58 * leftCalm);

  // Soft bottom fade into page canvas
  float bottomFade = smoothstep(0.0, 0.26, uv.y);
  col = mix(voidBg, col, bottomFade);

  // Gentle highlight roll-off preserves luminous tail without clipping white
  col = col / (1.0 + col * 0.38);
  col += grain * (0.5 + dot(col, vec3(0.299, 0.587, 0.114)) * 0.9);
  col = mix(voidBg, col, smoothstep(0.0, 1.0, uReveal));

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error('AndromedaShader error:', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

export const AndromedaShader: React.FC<AndromedaShaderProps> = ({ className = '' }) => {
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

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SRC);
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
    const uReveal = gl.getUniformLocation(prog, 'uReveal');
    const uLight = gl.getUniformLocation(prog, 'uLight');

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let inView = true;
    let targetMx = 0.54;
    let targetMy = 0.5;
    let mx = targetMx;
    let my = targetMy;
    const start = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      targetMx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      targetMy = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
    };

    const render = (now: number) => {
      if (!inView && !reducedMotion) {
        raf = 0;
        return;
      }
      const elapsed = (now - start) / 1000;
      mx += (targetMx - mx) * 0.04;
      my += (targetMy - my) * 0.04;
      const isLight =
        document.querySelector('meta[name="color-scheme"]')?.getAttribute('content') === 'light';
      const reveal = reducedMotion ? 1.0 : Math.min(1.0, elapsed / 1.35);

      gl.useProgram(prog);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, reducedMotion ? 6.4 : elapsed);
      gl.uniform2f(uMouse, mx, my);
      gl.uniform1f(uReveal, reveal);
      gl.uniform1f(uLight, isLight ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!reducedMotion && inView) {
        raf = requestAnimationFrame(render);
      }
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting;
        if (inView && !raf && !reducedMotion) {
          raf = requestAnimationFrame(render);
        }
      },
      { threshold: 0.01 }
    );
    io.observe(canvas);

    resize();
    render(performance.now());
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  return <canvas ref={canvasRef} className={`shader-canvas ${className}`} aria-hidden="true" />;
};
