# UX / UI Audit

- **Style direction:** Dark graphite monochrome, editorial hierarchy, restrained glow. Visual screenshots inspected at `1440×900` (`landing`, `assistant`, `relationships`, `memory`, `ecosystem`), `390×844` (`ecosystem`, `universe`), and `320×568` (`universe`).

## Confirmed Strengths
- Landing (`01_landing_1440`), Assistant (`02_assistant_1440`), DUO (`02_relationships_1440`), Universe, and Ecosystem panels hold a cohesive monochrome visual identity.
- Zero `window.confirm()`, zero `innerHTML`, zero `eval`. All 6 Ecosystem panels now use inline 2-step `ConfirmDeleteButton` and explicit error banners.
- Automated baseline accessibility across 6 key screens (`universe`, `assistant`, `relationships`, `memory`, `tracker`, `ecosystem`): `h1=1`, `imgsNoAlt=0`, `unlabeledBtns=0`, `overflow=false`.

## Confirmed Issues & Remediations
| ID | Severity | Finding | Action | Status |
|---|---|---|---|---|
| UX-RRA-01 | P1 | `MemoryView.tsx:353` labeled AI-bound freeform text as «обезличенного контекста» (misleading: users may type names/details) | Rewrote to honest copy stating selected texts go to the AI provider and may contain names/personal details | FIXED |
| UX-RRA-02 | P1 | On `320×568` (iPhone SE), 3-row Universe toolbar pushed `.lr3d-seed-cta` (`Создать первую сферу`) behind the bottom nav | Collapsed `.universe-toolbar-group` via `display: contents` on `<=760px` and lifted `.lr3d-seed-cta` above `--mobile-nav-height` (`max-height: 680px` hides secondary hint) | FIXED |
| UX-RRA-03 | P1 | 4 Ecosystem panels (`CreativeResearch`, `Development`, `DigitalTwin`, `FuturesTime`) had instant deletes and silent `catch {}` / unhandled promise rejections | Upgraded all 4 to `ConfirmDeleteButton` + explicit `err` banners | FIXED |
| UX-RRA-04 | P2 | `MemoryView` profile `<select>` text slightly clips `PHQ-9` against native arrow on narrow grid column | Documented for next visual polish pass | OPEN (P2) |
| UX-RRA-05 | P3 | Landing «Настройка вида» HUD panel opens expanded by default over the right orbital edge | Documented as optional simplification (left unchanged to preserve current user-facing layout) | OPEN (P3) |
| UX-RRA-06 | P2 | Compact bottom-nav labels (`Вселен...`, `Привыч...`) and mono kickers use `<12px` (`sub12px=6` mobile / `3` desktop) | Known constraint at `320px` 6-item bottom bar; consider shorter label (`Мир`) or 5-tab bar in future UX pass | OPEN (P2) |

## Personal Universe & Motion
- `LifeRings3D` wireframe core renders sharply on monochrome dark graphite; zoom controls and sphere creation work in headless SwiftShader WebGL.
- Reduced-motion (`prefers-reduced-motion`) respected across CSS transitions; GPU FPS on low-end physical phones is **NOT VERIFIED**.
