# ANDROMEDA — Master Upgrade Plan

Date: 2026-12-28
Baseline: `2d08c1e` (safely pushed to `origin/webgl-life-rings`)
Principle: Incremental surgical upgrades preserving all existing features, APIs, SQLite schema, and security controls. Zero parallel duplicate models; zero feature deletion.

## Priority Order & Package Breakdown

### P0 — Security, Isolation & Data Integrity
- Verify all server ownership checks, auth enforcement, consent gates, EXIF stripping, and test suite baseline (`50/51` pass; fix Windows `rmSync` cleanup flake in `tests/astrocortex_webgl_stress.test.mjs`).
- Fix `tokens.css` fallback defaults to dark obsidian `#030303` so there is never a light flash or inconsistent token contrast.
- No DB schema migrations required — zero data loss risk.

### P1 — Mobile-First UX, Navigation & Life Rings Persistence
- **Mobile Bottom Navigation** (`src/components/Header.tsx` + `src/styles/global.css`): add compact fixed bottom tab bar (`<= 760px`) for `Вселенная`, `Диалог`, `Идеи`, `Привычки`, `Профиль` with crisp inline SVG icons, safe-area inset padding, active indicators, and hide redundant top solo sub-nav row on narrow screens.
- **Adaptive Bottom Sheets** (`src/styles/universe.css`, `src/styles/obsidian.css`): transform `.life-rings-folder`, `.life-rings-popover`, and `.obs-hud-inspector` into smooth slide-up Bottom Sheets on `<= 760px`, ensuring save inputs stay reachable and close buttons are obvious.
- **Life Rings Persistence** (`src/components/LifeRingsOverlay.tsx`): preserve fast `localStorage` cache (`dp:life-rings:v1`) AND sync added/deleted rings seamlessly with existing `/api/universe/nodes` (`nodeKind: 'branch'`, `tags: ['life-ring']`) when online, reusing the canonical data store with zero schema changes.

### P2 — Design System, Localization, Inspector, Onboarding, Assistant & Tracker
- **Centralized Localization (`src/utils/i18n.ts`)**: clean Russian dictionary (with English keys preserved for future toggle) covering Studio Inspector, Welcome hero hints, zoom/orbit tips, and common UI states.
- **Studio HUD Inspector (`src/components/StudioHudInspector.tsx`)**: localize completely to Russian, organize into `БАЗОВЫЕ` / `ВИЗУАЛИЗАЦИЯ` / `ПРОИЗВОДИТЕЛЬНОСТЬ` / `ДОПОЛНИТЕЛЬНО`, add **4 real working presets** (`Стандарт`, `Минимум`, `Кино`, `Лёгкий`) and density slider wired live to `CoreEngine`.
- **Welcome Hero (`src/components/WelcomeSiteView.tsx`)**: localize `LEFT DRAG TO ORBIT` / `SCROLL TO ZOOM` / `CLICK NODE` / `Reset View` and report accurate `6,400` particle count.
- **Onboarding (`src/components/AndromedaOnboarding.tsx`)**: fix `preferredShape` overwrite bug on Step 7, update `"Инсайты"` -> `"Идеи"`, add informative step progress header (step name, bar, remaining steps, `~1 мин` estimate).
- **Assistant (`src/components/AssistantView.tsx`)**: move technical context counters into collapsed `<details>` `"О контексте"`, add 4 optional gentle starter scenarios on empty state while preserving free-text input.
- **Landing Progress Widget (`src/components/LandingView.tsx`)**: replace opaque `"Ритм и прогресс — 0%"` with clear `"Вопросы исследования"` (`answered / total`) + honest non-diagnostic note.
- **Design Tokens (`src/styles/tokens.css`)**: unify obsidian defaults + semantic tokens (`--success`, `--warning`, `--error`, `--focus-ring`, `--glow-soft`, `--space-1..8`, `--tap-min`).

### P3 — WebGL Resilience, Accessibility & Verification
- **WebGL Fallback (`src/webgl/LifeRings3D.ts`)**: add `webglcontextlost` / `webglcontextrestored` handling and clean non-WebGL fallback message.
- **Keyboard Focus Visibility (`src/styles/tokens.css`)**: consistent `:focus-visible` outline token across interactive elements.
- **Verification**: run `npm run build` (`vite build && tsc --noEmit`), full `npm test` (targeting `51/51`), and live browser multi-viewport checks (`320px`, `390px`, `768px`, `1440px`, `1920px`) verifying 0 console errors and 0 horizontal overflow.

## Backend / Migration Impact
- Backend code changes: **None required** (existing RBAC, encryption, EXIF stripping, and `universe_nodes` APIs already meet P0 requirements).
- Database migrations: **None**.
- Existing user data: **100% preserved**.
