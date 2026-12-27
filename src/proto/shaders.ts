// Shared Ashima 3D Simplex Noise GLSL chunk (MIT) for photosphere, corona, nebulae & Milky Way dome
const SIMPLEX_NOISE_GLSL = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
    i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float fbm(vec3 p) {
  float val = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 5; i++) {
    val += amp * snoise(p);
    p = p * 2.04 + vec3(13.1, 7.7, 19.3);
    amp *= 0.49;
  }
  return val;
}
`;

// 1. Celestial Milky Way Sky Dome (Stellarium-style deep night extinction & Great Rift dust lanes)
export const SKY_DOME_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const SKY_DOME_FRAG = /* glsl */ `
varying vec3 vDir;
uniform float uIntensity;
${SIMPLEX_NOISE_GLSL}

void main() {
  // Tilt celestial equator to realistic ~60 deg galactic plane orientation
  vec3 d = normalize(vDir);
  float c = cos(0.56);
  float s = sin(0.56);
  vec3 g = vec3(d.x, d.y * c - d.z * s, d.y * s + d.z * c);

  float band = exp(-abs(g.y) * 5.8);
  float wideBand = exp(-abs(g.y) * 2.2);

  // Domain-warped structure along the galactic plane
  float n1 = fbm(g * 2.8 + vec3(1.2, 0.4, -0.7));
  float n2 = fbm(g * 6.4 - vec3(2.4, n1 * 0.4, 1.8));
  float cloud = smoothstep(-0.25, 0.72, n1 * 0.65 + n2 * 0.35);

  // Bulge direction glow (toward Sagittarius center)
  float bulgeDir = max(dot(normalize(vec3(g.x, g.y * 1.4, g.z)), normalize(vec3(0.42, 0.0, 0.91))), 0.0);
  float bulge = pow(bulgeDir, 4.5) * exp(-abs(g.y) * 4.2);

  // Absorbing dark dust lanes (Great Rift radiative extinction)
  float riftNoise = fbm(g * 4.7 + vec3(5.1, 1.9, 3.3));
  float rift = smoothstep(0.05, 0.52, riftNoise) * exp(-abs(g.y - 0.015 * n1) * 14.5);

  // Natural cosmic background (deep carbon-navy black, NOT pure #000 nor bright indigo)
  vec3 deepSpace = vec3(0.0042, 0.0056, 0.0088);
  vec3 outerGlow = vec3(0.016, 0.024, 0.042) * wideBand * (0.35 + 0.65 * cloud);
  vec3 starlight = vec3(0.072, 0.088, 0.125) * band * cloud;
  vec3 warmCore = vec3(0.165, 0.125, 0.088) * bulge * (0.45 + 0.55 * cloud);
  // Subtle hydrogen emission filaments along the plane
  float hAlpha = smoothstep(0.38, 0.85, fbm(g * 7.8 + vec3(-3.1, 2.0, 4.2))) * band * 0.16;
  vec3 emission = vec3(0.15, 0.065, 0.058) * hAlpha;

  vec3 col = deepSpace + (outerGlow + starlight + warmCore + emission) * uIntensity;
  // Apply multiplicative dark dust extinction (realistic Great Rift dark lanes)
  col *= (1.0 - rift * 0.72);

  gl_FragColor = vec4(col, 1.0);
}
`;

// 2. Spectral Point Stars (Moffat/Airy PSF + optional subtle diffraction spikes + scintillation)
export const SPECTRAL_STAR_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aBrightness;
attribute float aPhase;
attribute float aTwinkle;

uniform float uTime;
uniform float uPixelRatio;
uniform float uFadeNear;
uniform float uFadeFar;
uniform float uScaleMult;
uniform float uMotionPaused;
uniform float uBrightnessMult;

varying vec3 vColor;
varying float vBrightness;
varying float vDistFade;

void main() {
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  float dist = max(0.001, -mvPos.z);

  float twinkle = uMotionPaused > 0.5
    ? 1.0
    : 1.0 + sin(uTime * (1.2 + fract(aPhase) * 2.1) + aPhase * 6.2831) * aTwinkle * 0.11;

  vColor = aColor;
  vBrightness = aBrightness * twinkle * uBrightnessMult;

  float nearAlpha = smoothstep(uFadeNear, uFadeNear * 1.9 + 0.01, dist);
  float farAlpha = 1.0 - smoothstep(uFadeFar * 0.72, uFadeFar, dist);
  vDistFade = nearAlpha * (uFadeFar > 0.0 ? farAlpha : 1.0);

  float ptSize = aSize * uScaleMult * uPixelRatio * (340.0 / dist);
  gl_PointSize = clamp(ptSize, 0.85, 76.0);
  gl_Position = projectionMatrix * mvPos;
}
`;

export const SPECTRAL_STAR_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vBrightness;
varying float vDistFade;

void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float r = length(uv) * 2.0;
  if (r > 1.0) discard;

  // Tight incandescent core + physical Moffat-like atmospheric scatter tail
  float core = exp(-r * r * 19.0);
  float innerGlow = exp(-r * r * 5.2) * 0.42;
  float halo = pow(max(1.0 - r, 0.0), 3.4) * 0.22;

  // Extremely delicate optical diffraction spikes ONLY on brightest stars
  float spikeMask = smoothstep(1.25, 2.2, vBrightness);
  float spikeX = exp(-abs(uv.y) * 42.0) * exp(-abs(uv.x) * 4.5);
  float spikeY = exp(-abs(uv.x) * 42.0) * exp(-abs(uv.y) * 4.5);
  float spikes = (spikeX + spikeY) * 0.22 * spikeMask;

  // White-hot center shifts smoothly outward into true Planckian color
  vec3 hotCore = mix(vColor, vec3(1.0, 0.99, 0.97), clamp(core * 1.15, 0.0, 0.88));
  float intensity = (core * 1.35 + innerGlow + halo + spikes) * vBrightness * vDistFade;
  if (intensity < 0.004) discard;

  gl_FragColor = vec4(hotCore * intensity, clamp(intensity, 0.0, 1.0));
}
`;

// 3. Volumetric Nebula / Dust Lane Billboard Shader (GPU-generated fBM with extinction/emission)
export const NEBULA_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const NEBULA_FRAG = /* glsl */ `
varying vec2 vUv;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSeed;
uniform float uOpacity;
uniform float uIsDust;
uniform float uTime;
${SIMPLEX_NOISE_GLSL}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;

  float radial = pow(max(1.0 - r, 0.0), uIsDust > 0.5 ? 1.85 : 2.15);
  vec3 q = vec3(p * 1.75 + uSeed, uSeed * 0.37 + uTime * 0.005);
  float warp = fbm(q);
  float density = fbm(q * 1.9 + vec3(warp * 0.65, -warp * 0.45, 1.4));
  float shape = smoothstep(-0.18, 0.68, density * 0.72 + warp * 0.28) * radial;
  if (shape < 0.005) discard;

  // Pseudo single-scattering shade gradient along light direction
  float shade = clamp(0.55 + fbm(q * 1.9 + vec3(0.28, 0.22, 0.0)) * 0.65, 0.2, 1.25);
  vec3 col = mix(uColorA, uColorB, smoothstep(0.15, 0.78, density * 0.5 + 0.5)) * shade;

  gl_FragColor = vec4(col, shape * uOpacity);
}
`;

// 4. Hero Close-Up Star Photosphere (3D fBM granulation, sunspots, faculae, Eddington limb darkening)
export const HERO_STAR_VERT = /* glsl */ `
varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
void main() {
  vLocalPos = normalize(position);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const HERO_STAR_FRAG = /* glsl */ `
varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

uniform float uTime;
uniform vec3 uBaseColor;
uniform vec3 uHotColor;
uniform vec3 uCoolColor;

${SIMPLEX_NOISE_GLSL}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float mu = max(dot(N, V), 0.0);

  // Silky incandescent solar plasma convection (NASA SDO / SpaceEngine dynamic range — zero rocky/marble look!)
  vec3 drift = vec3(uTime * 0.025, -uTime * 0.015, uTime * 0.019);
  float superGran = fbm(vLocalPos * 7.5 + drift * 0.65);
  float granules = fbm(vLocalPos * 22.0 + drift * 1.4 + vec3(superGran * 0.35));
  float microPlasma = snoise(vLocalPos * 48.0 - drift * 2.1);

  // Subtle incandescent luminance variation (real plasma stays bright across granules: 0.72..1.05!)
  float plasma = smoothstep(-0.65, 0.75, granules * 0.55 + superGran * 0.28 + microPlasma * 0.17);

  // Rare, delicate solar active regions (small umbra/penumbra pairs, never oversized dark patches)
  float spotField = snoise(vLocalPos * 4.6 - drift * 0.14 + vec3(2.4, 0.5, -1.6));
  float latBelt = smoothstep(0.18, 0.70, 1.0 - abs(vLocalPos.y)) * smoothstep(0.18, 0.65, mu);
  float penumbra = smoothstep(0.68, 0.79, spotField) * latBelt;
  float umbra = smoothstep(0.77, 0.85, spotField) * latBelt;
  float faculae = smoothstep(0.45, 0.68, spotField) * (1.0 - penumbra) * pow(1.0 - mu, 0.55);

  // Physical Eddington quadratic limb darkening: bright incandescent center -> blazing amber-orange limb!
  float om = 1.0 - mu;
  float limbR = clamp(1.0 - 0.36 * om - 0.28 * om * om, 0.26, 1.0);
  float limbG = clamp(1.0 - 0.58 * om - 0.32 * om * om, 0.14, 1.0);
  float limbB = clamp(1.0 - 0.82 * om - 0.18 * om * om, 0.04, 1.0);
  vec3 limbTint = vec3(limbR, limbG, limbB);

  vec3 warmGlow = mix(uCoolColor * 0.92, uBaseColor * 1.18, 0.38 + 0.62 * plasma);
  vec3 surface = mix(warmGlow, uHotColor * 1.18, pow(plasma, 2.4) * 0.52 + faculae * 0.28);
  surface = mix(surface, uCoolColor * 0.42, penumbra * 0.58);
  surface = mix(surface, uCoolColor * 0.12, umbra * 0.82);

  // Wavelength-dependent limb darkening (bluer wavelengths darken faster -> real fiery solar edge!)
  surface *= limbTint * 1.42;

  // Soft glowing chromospheric limb aura (zero hard edge)
  float chromoRim = pow(om, 4.2) * smoothstep(0.0, 0.18, mu);
  surface += mix(uCoolColor * 1.65, uBaseColor * 1.1, 0.25) * chromoRim * 1.15;

  gl_FragColor = vec4(surface, 1.0);
}
`;

// 5. Outer Chromosphere / Volumetric Corona Plasma Shell (FIXED: peaks near limb and decays to 0 at shell edge!)
export const CORONA_SHELL_VERT = /* glsl */ `
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vLocalDir;
void main() {
  vLocalDir = normalize(position);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const CORONA_SHELL_FRAG = /* glsl */ `
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vLocalDir;

uniform float uTime;
uniform vec3 uColor;
${SIMPLEX_NOISE_GLSL}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  // On BackSide sphere larger than star: dot(N, V) is 0 at outer shell edge and grows inward toward star limb!
  // Raising abs(dot(N, V)) to a high power guarantees EXACT 0.000 fadeout before the outer edge (ZERO bubble rim!).
  float centerProx = abs(dot(N, V));
  float softFalloff = pow(centerProx, 3.8);
  float rayNoise = fbm(vLocalDir * 6.4 + vec3(uTime * 0.032, -uTime * 0.024, 0.8));
  float plumes = smoothstep(-0.35, 0.78, rayNoise);
  float alpha = softFalloff * (0.42 + 0.58 * plumes) * 0.62;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(uColor * alpha * 1.35, alpha);
}
`;

// 6. Camera-facing radial coronal streamers (delicate wispy solar wind plumes fading smoothly to zero)
export const CORONA_BILLBOARD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const CORONA_BILLBOARD_FRAG = /* glsl */ `
varying vec2 vUv;
uniform float uTime;
uniform vec3 uColor;
uniform vec3 uCoreColor;
uniform float uOpacity;
${SIMPLEX_NOISE_GLSL}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;

  float ang = atan(p.y, p.x);
  vec3 radCoord = vec3(cos(ang) * 3.1, sin(ang) * 3.1, r * 2.2 - uTime * 0.038);
  float rays = fbm(radCoord);
  float fineRays = snoise(vec3(cos(ang) * 9.5, sin(ang) * 9.5, r * 3.0 - uTime * 0.06));
  float streamer = smoothstep(-0.28, 0.82, rays * 0.72 + fineRays * 0.28);

  // Smooth exponential decay from star edge (r ~ 0.25) to zero well before billboard edge (r = 0.96)
  float edgeFade = 1.0 - smoothstep(0.62, 0.97, r);
  float falloff = exp(-max(r - 0.22, 0.0) * 6.4) * edgeFade;
  float innerGlow = exp(-max(r - 0.18, 0.0) * 14.0) * 0.28;

  // Ultra-subtle optical glare cross
  float spikeX = exp(-abs(p.y) * 68.0) * exp(-abs(p.x) * 4.5);
  float spikeY = exp(-abs(p.x) * 68.0) * exp(-abs(p.y) * 4.5);
  float spikes = (spikeX + spikeY) * 0.055 * edgeFade;

  float total = (falloff * (0.22 + 0.78 * streamer) + innerGlow + spikes) * uOpacity;
  vec3 col = mix(uColor, uCoreColor, clamp(innerGlow * 1.4 + spikes * 0.4, 0.0, 0.75));
  gl_FragColor = vec4(col * total, clamp(total, 0.0, 1.0));
}
`;
