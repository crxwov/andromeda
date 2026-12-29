# ANDROMEDA — Mobile-First UX Specification & Implementation

Breakpoint: `max-width: 760px` (compact adjustments at `max-width: 400px` for `320–390px` handsets).
Last updated: 2026-12-29 (UX-06, Stage E monochrome chips, Stage F empty/error/offline UX, Stage J 12-sphere dock).

## Final Remediation Updates (2026-12-29)
- **UX-06 (`>= 12px` typography floor)**: Audited live Chrome DOM on `320 / 390 / 430 / 1440 px` (previously **60** visible `<12px` labels on home/workspace). Raised `.obs-widget-head`, `.obs-mini-cal`, `.obs-orb-pill`, `.obs-mode-pill`, `.obs-btn-ghost`, `.obs-btn-white`, `.obs-card-icon`, `.obs-mono-label`, `.obs-footer-meta`, `.obs-hud-toggle`, `.obs-hud-title`, `.obs-entry-reset-pill`, `.universe-hud-chip`, `.life-rings-chip-count`, and `LandingView` / `LifeRingsOverlay` inline captions to `>= 12px` (`0.75rem`). Re-verified: **`sub12 = 0` on `320 / 390 / 430 / 1440 px`**, `overflow = 0` on all mobile viewports, Help button always accessible.
- **Stage E (monochrome `localStorage` chips)**: Added `src/utils/lifeRingsMono.ts` (`normalizeLifeRingsList`, `normalizeRingColor`) wired into `LifeRingsOverlay.tsx`. Legacy pastel hex dots persisted in `dp:life-rings:v1` normalize smoothly to the silver-white monochrome ramp while preserving all user notes, IDs, `serverNodeId`, and extra fields (zero `localStorage` wiping). Verified in Chrome (`rgb(245, 247, 250)`, `rgb(221, 227, 236)`, `rgb(198, 206, 219)`).
- **Stage F (errors, empty states, offline)**: Replaced `DEEP OFFLINE INTELLIGENCE` jargon with plain Russian offline/reconnect banner + `serverUnreachable` retry banner + `sessionExpired` notice in `src/App.tsx` / `src/utils/api.ts`. Fixed raw English `habits` topic key in `AssistantView.tsx` (`formatConversationTopicLabel`), added load-error retry, `!aiConfigured` banner, double-submit guards, and improved empty states in `TrackerView.tsx` and `CareModeView.tsx`.
- **Stage J (12-sphere dock & GPU disposal)**: `.life-rings-dock` now stays a single horizontally scrollable row (`dockRows = 1`) on desktop even with 12 spheres (no orbit overlap). Fixed GPU disposal leak in `src/webgl/LifeRings3D.ts` (`dustGeo`, `hitMat`, `corePinGeo`, `miniCageEdges` disposed in `disposeEntry`; `orbitDust.geometry` rebuilt when ring shifts index).
- **Visual Direction**: Comparative report written to `docs/VISUAL_VARIANTS_COMPARISON.md` (`V1`, `V2`, `V3` + hybrid `V2.5` recommendation). `src/` theme NOT replaced pending user choice.

## Changes Implemented
1. **Bottom Navigation Bar (`src/components/Header.tsx` + `src/styles/obsidian.css`)**:
   - Fixed 6-column thumb-friendly bar at viewport bottom (`env(safe-area-inset-bottom)` safe-area inset support).
   - Tabs: `Вселенная`, `Диалог`, `Идеи`, `Привычки`, `Профиль`, and `Ещё` (opens compact 2×2 Bottom Sheet for `Календарь`, `Цели`, `Исследование`, `Аналитика`).
   - Redundant desktop `.solo-subnav-desktop` row is hidden on phones to maximize content space.
   - Touch target height: `min-height: 46px` (`>= 44px` guideline).
   - `body` receives `padding-bottom: calc(var(--mobile-nav-height) + env(safe-area-inset-bottom) + 8px)` so bottom controls are never occluded.
2. **Adaptive Bottom Sheets (`src/styles/universe.css` + `src/styles/obsidian.css`)**:
   - `.life-rings-folder`: converts into bottom sheet above the bottom nav bar (`max-height: 68dvh`, rounded top corners `20px`, scrollable body).
   - `.life-rings-popover`: bottom sheet above nav bar when adding a life sphere.
   - `.obs-hud-inspector`: full-width bottom sheet (`max-height: 70dvh`, safe-area padding) with compact toggle button above nav bar.
3. **Horizontal Overflow Guard**:
   - `html, body { overflow-x: clip; max-width: 100%; }`.
   - Compact header sizing at `<= 400px` hides `.profile-badge-pill`, tightens wordmark tracking and pill padding.
4. **3D Gestures vs Page Scroll (`src/webgl/LifeRings3D.ts`, `src/webgl/CoreEngine.ts`)**:
   - `touch-action: pan-y` on WebGL canvas allows smooth vertical page scrolling without getting trapped inside the 3D scene; dragging horizontally orbits; `Ctrl + Wheel` or `+`/`−`/`⌖` buttons zoom/reset.
   - Gesture hints hidden on compact mobile screens to save space.
5. **WebGL Resilience**:
   - `LifeRings3D.ts` handles `webglcontextlost` / `webglcontextrestored` cleanly and renders a calm fallback banner while keeping all notes/spheres usable.

## Verification Notes
- Physical iOS/Android notch & software keyboard behavior: `NOT VERIFIED` on real device hardware.
- Multi-viewport Chromium audit (`320px–1920px`): in progress.
