import React, { useEffect, useRef } from 'react';

const VERTEX_SRC = `#version 300 es
in vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAGMENT_SRC = `#version 300 es
precision mediump float;

uniform vec2 uRes;
uniform float uTime;
uniform float uLight;

out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(127.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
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
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.04 + vec2(3.1, 1.7);
    a *= 0.5;
  }
  return v;
}

float stars(vec2 uv, float scale, float seed, float t) {
  vec2 gv = fract(uv * scale) - 0.5;
  vec2 id = floor(uv * scale) + seed;
  float h = hash21(id);
  if (h < 0.90) return 0.0;
  vec2 offs = (vec2(fract(h * 21.7), fract(h * 43.1)) - 0.5) * 0.7;
  float d = length(gv - offs);
  float tw = 0.65 + 0.35 * sin(t * (0.9 + fract(h * 11.0) * 1.8) + h * 30.0);
  return smoothstep(0.032, 0.0, d) * tw;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
  float t = uTime * 0.04;

  float cloud = fbm(p * 1.6 + vec2(t, -t * 0.7));
  float cornerGlow = exp(-length(p - vec2(0.45 * aspect, 0.38)) * 1.45) * cloud;
  float lowerGlow = exp(-length(p - vec2(-0.42 * aspect, -0.38)) * 1.6) * cloud;

  float st =
    stars(p + vec2(t * 0.08, 0.0), 16.0, 4.1, uTime) * 0.55 +
    stars(p - vec2(0.0, t * 0.05), 32.0, 19.7, uTime * 0.8) * 0.32;

  float grain = (hash21(gl_FragCoord.xy + fract(uTime * 5.0) * 41.0) - 0.5) * 0.032;

  if (uLight > 0.5) {
    vec3 bg = vec3(0.953, 0.945, 0.925);
    vec3 tint = vec3(0.32, 0.35, 0.78);
    vec3 col = mix(bg, tint, (cornerGlow * 0.08 + lowerGlow * 0.05)) + grain * 0.2;
    outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    return;
  }

  vec3 bg = vec3(0.026, 0.027, 0.038);
  vec3 col = bg;
  col += vec3(0.32, 0.35, 0.85) * (cornerGlow * 0.24 + lowerGlow * 0.14);
  col += vec3(0.93, 0.92, 0.96) * st * 0.52;
  col += grain;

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

export const AmbientCosmosShader: React.FC = () => {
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
    const uLight = gl.getUniformLocation(prog, 'uLight');

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let lastDraw = 0;
    const start = performance.now();

    const resize = () => {
      canvas.width = Math.max(1, Math.round(window.innerWidth));
      canvas.height = Math.max(1, Math.round(window.innerHeight));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const render = (now: number) => {
      if (!reducedMotion && now - lastDraw < 33) {
        raf = requestAnimationFrame(render);
        return;
      }
      lastDraw = now;
      const isLight =
        document.querySelector('meta[name="color-scheme"]')?.getAttribute('content') === 'light';
      gl.useProgram(prog);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, reducedMotion ? 3.0 : (now - start) / 1000);
      gl.uniform1f(uLight, isLight ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (!reducedMotion) raf = requestAnimationFrame(render);
    };

    resize();
    render(performance.now());
    window.addEventListener('resize', resize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  return <canvas ref={canvasRef} className="ambient-cosmos-canvas" aria-hidden="true" />;
};
