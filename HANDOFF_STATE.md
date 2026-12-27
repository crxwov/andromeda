# HANDOFF_STATE.md — DEEP PROFILE 2.0 / ANDROMEDA

Updated: 2026-12-26 (Pass 2 TZ alignment + technical hardening + 51/51 tests green — see `AUDIT_REPORT_V2.md`)

## 1. Completed & Verified
- **Hero 3D WebGL Engine (`src/webgl/CoreEngine.ts`, `src/webgl/MorphSystem.ts`):**
  - Raised `PARTICLE_COUNT` from `6,400` → **`9,600`** across all 4 scenes (`01` Rings, `02` Plexus Web, `03` Vortex, `04` Tree) with balanced HDR `UnrealBloomPass` (`strength = cfg.glow * 0.68`, `radius = 0.46`, `threshold = 0.86`).
  - **Fixed Scene 04 (`Дерево`):** `setScene(3)` now sets `growthProgress = 1.5` so switching to Slide 04 immediately morphs in the full 8-level luminous frost oak (no empty stump); `REGROW` triggers a snappy `0.78/s` (~1.5s) bottom-to-top growth wave.
  - **Fixed Scene 03 (`Вихрь`):** Unified funnel throat curve `vortexY(r)` centered at `y = -1.75` for core particles, jets, 26 spiral stream filaments, and `coreHaloMesh`. Reduced morph curl-noise swirl (`2.1`, damped near center) and `morphDuration = 0.92` so the core stays dead-center.
  - Live telemetry HUD updated (`NODES: 9,600`); `INSPECTOR` auto-collapses on narrow/mobile viewports (`window.innerWidth < 960`).
- **3D Human Hologram Rebuild (`src/webgl/BodyView3D.ts`):**
  - Replaced sparse leg-hoop wireframe (`rings = 9`) with a **~19,749 micro-particle volumetric anatomical point cloud** (`14,610` sculpted anatomical pts across head/facial mask, neck/traps/clavicles, torso/pecs/pelvis, arms/hands, thighs/calves/feet at `y = -2.45`) + subtle longitudinal meridian filaments.
  - Custom inline GLSL shaders with Fresnel rim silhouette weighting, tuned `UnrealBloomPass` (`0.42 / 0.35 / 0.88`), softened head brightness & shoulders.
  - 4 analytical layers (`person`: 94 cranial neural nodes + cardiac crystal + 220 geodesic halo; `situation`: 3-axis armillary gimbal + ticks + 6 stars; `state`: 4 harmonic wave ribbons + spine + 15 pulses; `time`: chronological astrolabe pedestal + sweeping epoch beam + 3,600-pt undulating terrain wave).
- **Real 3D WebGL Showcases for `#spaces` & Duo (`src/webgl/SpaceShowcase3D.ts`, `src/components/SpaceShowcaseCanvas.tsx`):**
  - `solo`: Orbitable 3D luminous 8-level fractal World Tree (6,500 HDR particles + ripple floor + delicate glowing star pinpoint buttons that expand into readable pills on hover/select).
  - `duo`: Two tilted 3D volumetric 4-arm spiral galaxies (~11,000 stars + 4-point glints) + 5-filament tidal memory bridge with 1,200 stars & 28 traveling light pulses (wired into both `WelcomeSiteView.tsx` and `RelationshipsView.tsx`).
  - `care`: Interactive 3D Encrypted Privacy Bridge Vault (SOLO geodesic shield → rotating astrolabe/12-blade iris consent gate → isolated CARE prism; 240 packets bounce off the locked wall and stream through selectively when toggled open).
- **UI Overlaps, Onboarding Default, & Copy Fixes:**
  - Removed global `<EditionSwitcher />` from `src/main.tsx` and mounted it strictly inside `WelcomeSiteView.tsx` Hero (changed `.edition-switcher` to `position: absolute` in `src/styles/obsidian.css`). Verified `EDITION_SWITCHER_IN_WORKSPACE: false`.
  - Updated `src/components/AndromedaOnboarding.tsx` & `src/App.tsx` so `Создать себя` defaults to `preferredShape: 'rings'` (landing on crisp 3D WebGL galaxy inside `UniverseView.tsx`, with `ObsidianHeroCanvas` previews on Steps 3 & 7).
  - Cleaned all visible `/v1`, `Idempotency-Key`, `Outbox`, `EXIF`, `SHA-256`, `UTC` jargon from `src/components/DuoV1WorkspacePanel.tsx` and `RelationshipsView.tsx` crisis label (`'DEEP DUO'`).
- **Pre-upgrade rollback snapshot preserved:** `scratch/rollback_snap_v4/` (in conversation artifact directory).

## 2. Verification Summary
- `npx tsc --noEmit` → `TSC_OK` (exit `0`).
- `npx vite build --logLevel warn` → `VITE_EXIT:0` (clean production build; standard Vite chunk-size info warning only).
- CDP visual audit (`verify_v5.mjs` + `verify_v6.mjs` on `http://127.0.0.1:5173/`):
  - `ERRORS: []`, `FAILED_REQS: []`, `MOBILE_OVERFLOW: {"sw":390,"cw":390}`.
  - Verified all 4 Hero scenes (59–72 FPS headless), all 4 `BodyView3D` layers, `#spaces` (`solo` / `duo` / `care` locked & open), fresh onboarding steps 1/3/7 → `Создать себя` → `Universe` (clean 3D galaxy, zero overlap), `Для двоих`, `Профиль`, and `AuthGate`.
- Independent live built-in `browser` QA audit (`http://127.0.0.1:5173/`):
  - 0 console errors, 0/50 failed HTTP requests, 75–84 FPS on all 4 hero scenes.
  - Confirmed clean `BodyView3D`, `#spaces` (`solo` pin clicks open story pill, `duo` twin spirals, `care` gate toggle), `Для двоих` & `Профиль` clean layout.

## 3. Minor Follow-ups (Non-blocking)
- `Settings` (`Настройки`) still contains minor technical strings (`/v1/solo/export & /v1/solo/restore`, `CARE_MINORS_ENABLED=false`, `ADR-017`).
- Optional: make Hero initial `Сфера и кольца` bloom start at full brightness on first frame (QA noted it looked slightly brighter after interaction).
- Optional: on returning user sessions, `UniverseView` opens the user's saved/last view (2D `Космос (33)` if saved before this update); fresh users land on 3D `rings` galaxy automatically.
- Keep `HANDOFF_STATE.md`, `ROADMAP*.md`, and `AGENTS.md` untracked / uncommitted per git hygiene rules.
