// Custom GLSL shaders for Andromeda 3D WebGL Engine & Human Hologram
// Built for linear HDR + UnrealBloomPass + ACESFilmicToneMapping (Three.js r188)

export const PARTICLE_VERTEX_SHADER = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute float aType;
attribute float aAlpha;
attribute float aColorMix;
attribute float aGrowth;
attribute float aPulse;
attribute float aIndex;
attribute vec3 aVelocity;

uniform float uTime;
uniform float uPixelRatio;
uniform float uFocalDist;
uniform float uAperture;
uniform float uNodeSize;
uniform float uStreakAmount;
uniform float uGrowth;
uniform float uPulseWave;
uniform float uMorphBurst;
uniform float uHoveredIdx;
uniform float uFocusedIdx;

varying float vAlpha;
varying float vBlur;
varying float vType;
varying float vColorMix;
varying float vFogDepth;
varying float vPhase;
varying float vSpeed;
varying float vGrowthFlash;
varying float vHover;
varying vec2 vVelDir;

void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  float dist = max(0.35, -mvPosition.z);
  vFogDepth = dist;

  // Depth of Field circle of confusion
  float coc = clamp(abs(dist - uFocalDist) * uAperture, 0.0, 2.2);
  vBlur = coc;

  // Regrow reveal wave (used cleanly for World Tree scene, uGrowth = 1.5 otherwise)
  float gVis = smoothstep(aGrowth - 0.11, aGrowth + 0.02, uGrowth);
  float gFront = exp(-pow((uGrowth - aGrowth) * 12.0, 2.0)) * step(uGrowth, 1.08);
  vGrowthFlash = gFront;

  // Travelling upward energy pulse (trunk/spine/constellation)
  float wave = exp(-pow((aGrowth - uPulseWave) * 7.5, 2.0)) * (step(2.5, aType) * step(aType, 5.5));

  // Hover & focus amplification (uses explicit aIndex for GLSL ES 1.00 compatibility)
  float idf = aIndex;
  float isHov = 1.0 - step(0.5, abs(idf - uHoveredIdx));
  float isFoc = 1.0 - step(0.5, abs(idf - uFocusedIdx));
  float hi = max(isHov, isFoc * 0.85);
  vHover = hi;

  // Subtle organic breathing twinkle
  float twinkle = 0.78 + 0.22 * sin(uTime * (1.2 + mod(aPhase, 2.3)) + aPhase * 6.28318);
  float corePulse = 1.0 + 0.08 * sin(uTime * 1.9 + aPhase * 3.14159) * step(2.5, aType) * step(aType, 3.5);

  // Screen-space projected velocity for motion-aligned streaks
  vec4 clipNow = projectionMatrix * mvPosition;
  vec4 mvNext = modelViewMatrix * vec4(position + aVelocity * 0.22, 1.0);
  vec4 clipNext = projectionMatrix * mvNext;
  vec2 ndcNow = clipNow.xy / max(0.0001, clipNow.w);
  vec2 ndcNext = clipNext.xy / max(0.0001, clipNext.w);
  vec2 vel2D = ndcNext - ndcNow;
  float vLen = length(vel2D);
  vVelDir = vLen > 0.0002 ? vel2D / vLen : vec2(1.0, 0.0);
  float speedScaled = clamp(vLen * 28.0 * uStreakAmount, 0.0, 1.0);
  vSpeed = speedScaled;

  // Perspective size + DOF bokeh expansion + streak headroom + impulse flare
  float baseScale = aSize * uNodeSize * corePulse * (1.0 + aPulse * 1.5 + wave * 0.55 + hi * 1.35 + gFront * 0.9);
  float streakPad = 1.0 + speedScaled * 2.1;
  float dofPad = 1.0 + coc * 0.58;
  float sizePx = baseScale * (320.0 / dist) * uPixelRatio * dofPad * streakPad;
  gl_PointSize = clamp(sizePx, 0.8, 128.0);

  vAlpha = aAlpha * twinkle * gVis * (1.0 + aPulse * 1.3 + wave * 0.9 + hi * 1.8 + uMorphBurst * 0.28 + gFront * 1.6);
  vType = aType;
  vColorMix = aColorMix;
  vPhase = aPhase;

  gl_Position = clipNow;
}
`;

export const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColorCore;
uniform vec3 uColorPrimary;
uniform vec3 uColorSecondary;
uniform vec3 uColorAccent;
uniform vec3 uColorFrost;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uGlow;
uniform float uDimFactor;
uniform float uStreakAmount;

varying float vAlpha;
varying float vBlur;
varying float vType;
varying float vColorMix;
varying float vFogDepth;
varying float vPhase;
varying float vSpeed;
varying float vGrowthFlash;
varying float vHover;
varying vec2 vVelDir;

void main() {
  if (vAlpha <= 0.004) discard;

  // Center UV; invert Y for screen-space velocity alignment
  vec2 uv = gl_PointCoord - vec2(0.5);
  uv.y = -uv.y;

  // Rotate UV into velocity frame & stretch for vortex / morph motion streaks
  float stretch = 1.0 + vSpeed * 2.55 * clamp(uStreakAmount, 0.0, 1.5);
  vec2 perp = vec2(-vVelDir.y, vVelDir.x);
  vec2 localUv = vec2(dot(uv, vVelDir) / stretch, dot(uv, perp) * (1.0 + vSpeed * 0.55));
  float r = length(localUv) * 2.0;

  if (r > 1.0) discard;

  // Depth-of-field softens core sharpness gracefully
  float blurMix = clamp(vBlur * 0.55, 0.0, 1.0);
  float coreExp = mix(16.0, 5.2, blurMix);
  float haloExp = mix(5.2, 2.6, blurMix);

  float core = exp(-r * r * coreExp);
  float halo = exp(-r * r * haloExp) * (0.16 + 0.08 * (1.0 - blurMix));
  float edgeFade = smoothstep(1.0, 0.22, r);
  float shape = (core + halo) * edgeFade;

  // Pick palette tone by node type & colorMix
  vec3 baseCol = mix(uColorSecondary, uColorPrimary, clamp(vColorMix, 0.0, 1.0));
  if (vType > 2.5 && vType < 3.5) {
    // Inner glowing core sphere
    baseCol = mix(uColorPrimary, uColorCore, 0.78 + core * 0.22);
  } else if (vType > 3.5 && vType < 4.5) {
    // Frost canopy / pollen
    baseCol = mix(uColorFrost, uColorAccent, clamp(vColorMix * 0.7, 0.0, 1.0));
  } else if (vType > 1.5 && vType < 2.5) {
    // Interactive hub node
    baseCol = mix(uColorAccent, uColorCore, 0.65 + core * 0.35);
  }

  // Push HDR luminance cleanly past bloom threshold ONLY for hot cores, hubs, growth front & hover
  float hdrGain = 0.44;
  if (vType > 2.5 && vType < 3.5) hdrGain = 0.96;
  else if (vType > 1.5 && vType < 2.5) hdrGain = 1.15;
  else if (vType > 3.5 && vType < 4.5) hdrGain = 0.72;
  hdrGain += vHover * 1.4 + vGrowthFlash * 1.1;

  float bloomFactor = mix(0.32, 1.08, clamp(uGlow / 1.2, 0.0, 1.8));
  vec3 col = baseCol * (core * 1.28 * hdrGain + halo * 0.26) * bloomFactor;
  col = mix(col, uColorCore * (1.65 + vHover * 0.8), clamp(vHover * core + vGrowthFlash * 0.5, 0.0, 1.0));

  // Exponential distance fog matching THREE.FogExp2
  float fogFactor = 1.0 - exp(-pow(uFogDensity * vFogDepth, 2.0));
  col = mix(col, vec3(0.0), clamp(fogFactor * 0.94, 0.0, 1.0));

  // Attenuate alpha gently for heavy bokeh blur to keep dreamy obsidian depth
  float alpha = shape * vAlpha * uDimFactor * mix(1.0, 0.45, blurMix) * (1.0 - fogFactor * 0.82);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;

export const EDGE_VERTEX_SHADER = /* glsl */ `
attribute float aAlpha;
attribute float aGrowth;
attribute float aColorMix;

uniform float uGrowth;
uniform float uPulseWave;
uniform float uTime;

varying float vAlpha;
varying float vFogDepth;
varying float vColorMix;
varying float vPulse;

void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vFogDepth = max(0.2, -mvPosition.z);
  float gVis = smoothstep(aGrowth - 0.1, aGrowth + 0.02, uGrowth);
  float gFront = exp(-pow((uGrowth - aGrowth) * 14.0, 2.0)) * step(uGrowth, 1.08);
  float wave = exp(-pow((aGrowth - uPulseWave) * 10.0, 2.0));
  vPulse = wave * 0.75 + gFront * 1.2;
  vAlpha = aAlpha * gVis;
  vColorMix = aColorMix;
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const EDGE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColorPrimary;
uniform vec3 uColorSecondary;
uniform vec3 uColorAccent;
uniform vec3 uColorCore;
uniform float uFogDensity;
uniform float uOpacity;
uniform float uDimFactor;

varying float vAlpha;
varying float vFogDepth;
varying float vColorMix;
varying float vPulse;

void main() {
  float a = vAlpha * uOpacity * uDimFactor;
  if (a <= 0.003) discard;
  vec3 col = mix(uColorSecondary, uColorPrimary, clamp(vColorMix, 0.0, 1.0));
  col = mix(col, uColorCore, clamp(vPulse * 0.8, 0.0, 1.0));
  float hdr = 0.72 + vPulse * 1.35;
  float fog = 1.0 - exp(-pow(uFogDensity * vFogDepth, 2.0));
  col *= hdr * (1.0 - fog * 0.82);
  gl_FragColor = vec4(col, clamp(a * (1.0 + vPulse * 0.9) * (1.0 - fog * 0.75), 0.0, 1.0));
}
`;

export const BEAM_VERTEX_SHADER = /* glsl */ `
attribute float aT;
attribute float aStrength;

varying float vT;
varying float vStrength;

void main() {
  vT = aT;
  vStrength = aStrength;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const BEAM_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColorBeam;
uniform float uTime;
uniform float uBeamIntensity;

varying float vT;
varying float vStrength;

void main() {
  float pulse = 0.5 + 0.5 * sin((vT * 10.0) - uTime * 7.0);
  float endFade = sin(clamp(vT, 0.0, 1.0) * 3.14159265);
  float intensity = (0.35 + 0.65 * pulse) * (0.28 + 0.72 * endFade) * vStrength * uBeamIntensity;
  if (intensity <= 0.005) discard;
  gl_FragColor = vec4(uColorBeam * (1.15 + pulse * 0.85) * uBeamIntensity, clamp(intensity, 0.0, 1.0));
}
`;

export const COMET_VERTEX_SHADER = /* glsl */ `
attribute float aTrail;
attribute float aAlpha;

varying float vTrail;
varying float vAlpha;
varying float vFogDepth;

void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vFogDepth = max(0.2, -mvPosition.z);
  vTrail = aTrail;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const COMET_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColorCore;
uniform vec3 uColorAccent;
uniform float uFogDensity;
uniform float uOpacity;

varying float vTrail;
varying float vAlpha;
varying float vFogDepth;

void main() {
  // vTrail = 1.0 at head, 0.0 at tail tip
  float t = clamp(vTrail, 0.0, 1.0);
  float fade = pow(t, 2.2);
  vec3 col = mix(uColorAccent * 0.55, uColorCore * 1.95, pow(t, 3.0));
  float fog = 1.0 - exp(-pow(uFogDensity * vFogDepth, 2.0));
  float alpha = fade * vAlpha * uOpacity * (1.0 - fog * 0.65);
  if (alpha <= 0.004) discard;
  gl_FragColor = vec4(col * (1.0 - fog * 0.6), clamp(alpha, 0.0, 1.0));
}
`;

export const CORE_HALO_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const CORE_HALO_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColorCore;
uniform vec3 uColorPrimary;
uniform float uTime;
uniform float uOpacity;
uniform float uGlow;

varying vec2 vUv;

void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  float r = length(d);
  if (r > 1.0) discard;
  float pulse = 0.94 + 0.06 * sin(uTime * 1.7);
  float inner = exp(-r * r * 24.0) * 0.92;
  float mid = exp(-r * r * 7.5) * 0.16;
  float corona = exp(-r * 3.8) * 0.05;
  float intensity = (inner + mid + corona) * pulse * uOpacity * mix(0.42, 0.95, clamp(uGlow / 1.4, 0.0, 1.4));
  vec3 col = mix(uColorPrimary, uColorCore, clamp(inner * 1.2 + mid * 0.4, 0.0, 1.0)) * intensity;
  gl_FragColor = vec4(col, clamp(intensity, 0.0, 1.0));
}
`;

export const RIPPLE_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const RIPPLE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColorPrimary;
uniform vec3 uColorAccent;
uniform float uTime;
uniform float uOpacity;

varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;

  float rings = 0.0;
  for (int i = 0; i < 4; i++) {
    float phase = fract(uTime * 0.16 + float(i) * 0.25);
    float ringDist = abs(r - phase * 0.95);
    rings += exp(-ringDist * ringDist * 950.0) * (1.0 - phase) * 0.72;
  }
  float staticGrid = exp(-pow(abs(r - 0.28), 2.0) * 2400.0) * 0.24
                   + exp(-pow(abs(r - 0.56), 2.0) * 2400.0) * 0.18
                   + exp(-pow(abs(r - 0.84), 2.0) * 2400.0) * 0.12;
  float centerGlow = exp(-r * r * 22.0) * 0.45;
  float edgeFade = smoothstep(1.0, 0.42, r);
  float intensity = (rings + staticGrid + centerGlow) * edgeFade * uOpacity;
  if (intensity <= 0.003) discard;
  vec3 col = mix(uColorPrimary, uColorAccent, rings * 0.6) * (intensity * 1.15);
  gl_FragColor = vec4(col, clamp(intensity, 0.0, 1.0));
}
`;

// Volumetric hologram ring shader for BodyView3D scan planes
export const SCAN_RING_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const SCAN_RING_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uOpacity;

varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  float angle = atan(p.y, p.x);
  float ring = exp(-pow(abs(r - 0.88), 2.0) * 3200.0);
  float dash = smoothstep(0.0, 0.35, sin(angle * 24.0 + uTime * 1.2) * 0.5 + 0.5);
  float sweep = pow(max(0.0, cos(angle - uTime * 1.4)), 6.0);
  float alpha = ring * (0.26 + dash * 0.32 + sweep * 0.85) * uOpacity;
  if (alpha <= 0.004) discard;
  gl_FragColor = vec4(uColor * (0.85 + sweep * 1.3), clamp(alpha, 0.0, 1.0));
}
`;
