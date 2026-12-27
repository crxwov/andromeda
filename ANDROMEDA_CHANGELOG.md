# ANDROMEDA — Changelog

## 2026-12-28 — Master Upgrade Pass
- **Audit & Docs**: Created `ANDROMEDA_DEEP_AUDIT.md`, `ANDROMEDA_UPGRADE_PLAN.md`, `ANDROMEDA_DESIGN_SYSTEM.md`, `ANDROMEDA_MOBILE_UX.md`, `ANDROMEDA_SECURITY_AUDIT.md`, `ANDROMEDA_TEST_REPORT.md`, `ANDROMEDA_CHANGELOG.md`.
- **Design Tokens (`src/styles/tokens.css`)**: Switched `:root` fallbacks to permanent dark obsidian `#030303`; added semantic `--success`, `--warning`, `--error`, `--glow-soft`, `--focus-ring`, `--space-1..8`, `--mobile-nav-height`, `--tap-min`, and global `:focus-visible` outlines.
- **Localization (`src/utils/i18n.ts`)**: Added centralized RU/EN dictionary; localized `StudioHudInspector.tsx` and `WelcomeSiteView.tsx` (also fixed particle telemetry display from `9,600` to accurate `6,400`).
- **Studio HUD Inspector (`src/components/StudioHudInspector.tsx`)**: Reorganized into `ПРЕСЕТЫ` (`Стандарт`, `Минимум`, `Кино`, `Лёгкий`), `БАЗОВЫЕ`, `ВИЗУАЛИЗАЦИЯ`, `ПРОИЗВОДИТЕЛЬНОСТЬ` (`Плотность частиц`), and `ПОКАЗЫВАТЬ`. Converts to Bottom Sheet on `<= 760px`.
- **Mobile Navigation (`src/components/Header.tsx`, `src/styles/obsidian.css`, `src/styles/universe.css`)**: Added fixed 6-tab bottom navigation bar (`Вселенная`, `Диалог`, `Идеи`, `Привычки`, `Профиль`, `Ещё`) with `env(safe-area-inset-bottom)` support and 2×2 `Ещё` sheet; converted `.life-rings-folder` and `.life-rings-popover` to mobile Bottom Sheets; added `overflow-x: clip` horizontal overflow protection and `<= 400px` compact header rules.
- **Life Rings Persistence & Resilience (`src/components/LifeRingsOverlay.tsx`, `src/webgl/LifeRings3D.ts`)**: Added non-blocking sync with existing `/api/universe/nodes` (zero schema changes, local cache preserved) and `webglcontextlost`/`webglcontextrestored` handling with fallback notice.
- **Onboarding (`src/components/AndromedaOnboarding.tsx`)**: Fixed bug on Step 7 where `preferredShape` was overwritten with `'rings'` instead of preserving user's Step 3 choice (`Дерево` vs `Космос`); renamed `"Инсайты"` -> `"Идеи"`; upgraded progress indicator with stage name and time estimate.
- **Assistant (`src/components/AssistantView.tsx`)**: Tucked technical context counters under collapsed `<details>` `"О контексте диалога"`; added 4 optional starter pills on empty conversations.
- **Landing (`src/components/LandingView.tsx`)**: Replaced opaque `"Ритм и прогресс — 0%"` with `"Вопросы исследования"` (`answered/total`) and explicit non-diagnostic note.
- **Tests (`tests/astrocortex_webgl_stress.test.mjs`)**: Hardened Windows temp-dir cleanup (`maxRetries: 6, retryDelay: 180`), bringing `npm test` to `51/51` passing.

## 2026-12-27 — WebGL Engine, True 3D Life Rings & UX Cleanup (committed on `webgl-life-rings` as `2d08c1e`)
- Built 3D WebGL engine (`CoreEngine.ts`, `MorphSystem.ts`, `Shaders.ts`, `BodyView3D.ts`, `SpaceShowcase3D.ts`), zero-dust 3D Life-Rings orrery (`LifeRings3D.ts`), Constellation mini-tests (`PersonalityConstellationsView.tsx`), DUO invite-link couples flow, and removed legacy light/classic themes and toolbar clutter.
