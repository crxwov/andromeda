# DEEP UNIVERSE 3D — Architecture Plan (Stellarium × Gaia Sky)

## 1. Stage 1 Audit Summary
- **Existing Stack**: React `^19.0.0`, TypeScript `^5.7.3`, Vite `^6.0.11`, Express `^4.21.2`, SQLite (`node:sqlite`, `52` tables, `5` profiles intact).
- **Security / CSP**: `script-src 'self'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob:` in `server/index.ts`. No inline scripts permitted.
- **Isolation Strategy**: Standalone multi-page Vite entry (`stellar-proto.html` -> `src/proto/main.tsx`), served at `http://127.0.0.1:3005/stellar-proto.html` via existing `express.static(distDir)`. Zero modifications to `server/data/deep-profile.sqlite`, `src/App.tsx`, `Header.tsx`, or existing psychological modules until user approval after Stage 4 visual audit.

## 2. Technology Choice: Pure Three.js vs R3F/Drei/D3
| Option | Verdict | Rationale |
| --- | --- | --- |
| **Pure `three` + custom GLSL + WebGL2 HDR `EffectComposer`** | **Selected** | Zero React 19 peer-dependency churn, minimal footprint, direct `HalfFloatType` HDR render targets, `ACESFilmicToneMapping`, `UnrealBloomPass` + `OutputPass`, typed `Float32Array` GPU particle buffers, exact camera/LOD/floating-scale control, clean engine-from-data separation. |
| React Three Fiber + Drei | Deferred | Extra abstraction & React 19 peer-dep friction; unneeded when rendering engine runs in an imperative WebGL2 controller with a thin React HUD. |
| WebGPU | Future roadmap | Browser/driver support still uneven across Windows/Android WebView; engine boundary (`UniverseEngine`) keeps WebGL2 shaders replaceable by WGSL later. |
| D3.js | Not used for 3D | Reserve strictly for secondary 2D graph/analytic views if ever needed. |

## 3. Data-vs-Render & Scientific Separation (§7 & §11)
Every rendered entity declares an explicit provenance tag (`real_catalog | procedural_environment | user_object | optical_effect`):
1. **Real astronomical baseline** (prototype reference subset): bright naked-eye/benchmark star coordinates and O/B/A/F/G/K/M blackbody Kelvin temperatures (e.g. Vega A0V 9600 K, Arcturus K1.5III 4286 K, Rigel B8Ia 12100 K, Antares M1.5Iab 3660 K, Betelgeuse M1-2 3600 K, Procyon F5IV 6530 K, Altair A7V 7550 K, Deneb A2Ia 8525 K, Capella G8III 4970 K, Aldebaran K5III 3910 K, Sirius A1V 9940 K, Polaris F7Ib 6015 K) — clearly labeled **real_catalog (reference subset, public astrometric facts)**.
2. **Procedural cosmic environment**: volumetric spiral galaxy disk/bulge/halo/dust lanes, deep-field distant galaxies, Galactic plane Milky Way dust/emission nebula shells, 3D fBM solar photosphere granulation.
3. **User psychological placeholder nodes** (prototype demonstration only, zero SQLite writes): labeled `demo_psychological_node` inside the Constellation scale to prove interactive picking, links, hover, drag/create-edge, and fly-to — visually distinct from real astronomical stars.
4. **Optical effects**: physically restrained ACES tone mapping, selective HDR bloom (`threshold > 0.88`, `strength` tuned to quality profile), Eddington limb darkening, and delicate diffraction PSF rays.

## 4. Four-Scale Spatial Architecture (Logarithmic Depth & Continuous Transitions)
All four scales share a single continuous 3D coordinate space with `logarithmicDepthBuffer: false` (to preserve post-processing compatibility) and **dynamic near/far frustum scaling + camera target centering**, eliminating Z-fighting across 5 orders of magnitude:
- **A. `UNIVERSE`** (`dist ~ 620–1400`): Deep Milky Way celestial sphere shader + 14k–45k spectral background stars + 18 distant volumetric spiral/elliptical galaxies + multi-layered H-II & dark dust nebula shells + hero Milky-Way-scale spiral galaxy at origin.
- **B. `GALAXY`** (`dist ~ 95–260`): Hero barred/spiral galaxy (`40k–110k` instanced/point GPU stars by profile) using logarithmic spiral arms (`r = a·e^{bθ}`), central warm old-star bulge (3200–4500 K), young blue OB associations along arm leading edges (9500–25000 K), magenta/crimson H-α star-forming knots, and semi-transparent absorbing dark dust lane billboards.
- **C. `CONSTELLATION`** (`dist ~ 18–56`): Embedded 3D astrometric star cluster inside a spiral arm (`28` demo/reference stars spanning real spectral types O/B/A/F/G/K/M with custom corona billboards, delicate Stellarium-style hairline connecting vectors, subtle interactive focus ring, hover/click inspection, and demo link creation).
- **D. `STAR`** (`dist ~ 2.4–6.8`): Hero close-up star shader on a high-segment sphere (`96×96`): animated 3D simplex fBM photosphere granulation & convection cells, sunspot/faculae variation, quadratic limb darkening, chromospheric Fresnel rim, rotating multi-layer coronal plasma shells, restrained HDR prominence glow, and delicate dust/scattered-light environment halo.

## 5. Quality Profiles & Performance Budgets (§8)
| Profile | Hero Galaxy Stars | Background Stars | Distant Galaxies | Pixel Ratio Cap | HDR Bloom | Target |
| --- | --- | --- | --- | --- | --- | --- |
| `ULTRA` | `110,000` | `32,000` | `20` | `2.0` | Full (HalfFloat) | Desktop dGPU 60 fps |
| `HIGH` | `75,000` | `22,000` | `14` | `1.75` | Full | Modern laptop GPU |
| `BALANCED` | `45,000` | `14,000` | `10` | `1.5` | Subtle | Integrated GPU |
| `MOBILE` | `20,000` | `7,000` | `6` | `1.25` | Off/Light | Mobile WebView 30–60 fps |
| `REDUCED_MOTION` | `35,000` | `12,000` | `8` | `1.5` | Subtle | Frozen time (`dt = 0`), instant/short fly-to |

## 6. Component Structure (`src/proto/`)
- `src/proto/types.ts`: Clean data types (`ScalePreset`, `QualityProfile`, `DataOrigin`, `StarCatalogEntry`, `PrototypeSnapshot`).
- `src/proto/catalog.ts`: Physically accurate spectral blackbody Kelvin -> linear RGB converter, seeded PRNG, reference real star subset, demo constellation links, distant galaxy descriptors.
- `src/proto/shaders.ts`: All custom GLSL shaders (Milky Way sky dome, spectral point stars with PSF airy halo + twinkle, absorbing dust & emission nebula shader, volumetric spiral galaxy star shader, hero photosphere granulation + limb darkening + chromosphere + corona plasma shells).
- `src/proto/universeEngine.ts`: Standalone `Three.js` WebGL2 engine (no React coupling) handling scene graph, HDR `EffectComposer`, smooth cubic-ease fly-to camera, orbit/pan/zoom/pinch-zoom, raycasting, node selection, link creation, quality hot-swap, keyboard controls, pause/play, FPS/draw-call telemetry, and clean GPU `dispose()`.
- `src/proto/StellarProtoApp.tsx`: Thin, ultra-minimal scientific HUD (4 scale pills, quality selector, pause/play, reset camera, search/jump, interactive star inspector with explicit `real_catalog | procedural_environment | demo_psychological_node` provenance badge, link-toggle mode, live FPS/scale/distance telemetry).
- `src/proto/proto.css` & `src/proto/main.tsx` & `stellar-proto.html`: Standalone CSP-clean entry.

## 7. Risks & Mitigations
- **Software WebGL / headless Chromium GPU limits**: Use graceful fallback from `HalfFloatType` to `UnsignedByteType` if `EXT_color_buffer_float` is missing, plus FPS auto-telemetry so quality profile can be downgraded cleanly.
- **Z-fighting across massive scale range**: Smoothly adjust `camera.near` / `camera.far` proportionally to radial distance from focus target (`near = max(0.05, dist * 0.004)`, `far = max(4000, dist * 22)`).
- **Game-like over-saturation / neon bloom**: Strict ACES Filmic tone mapping (`exposure: 0.92`), bloom `threshold: 0.92`, `strength: 0.34`, `radius: 0.55`, true blackbody spectral palette (no neon pinks/greens).

## 8. Integration Plan (Stage 6 — Gated on User Approval)
Only AFTER user reviews and approves the isolated prototype:
1. Reuse `UniverseEngine` behind a clean adapter fed by `/api/universe/graph` (`SOLO`) and consented `/api/insights/duo/:relId` (`DUO`), never merging private SOLO records into DUO.
2. Keep `dataOrigin` flags strict (`real_catalog` vs `procedural_environment` vs `user_object` vs `optical_effect`).
3. Preserve accessible DOM list mode, keyboard navigation, and `REDUCED_MOTION` fallback inside `UniverseView.tsx`.
