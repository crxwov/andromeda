# DEEP UNIVERSE — UX & Motion Specification

## 1. Visual Direction
- **Graphite-First Editorial** dark canvas default (`data-theme="dark"` via `public/theme-init.js`), with complete Light Theme parity.
- Volumetric soft nebulae, subtle 3-layer parallax starfield, curved filament connections, and dashed opposing-pole arcs for Antinomies.
- Zero neon clutter, zero gamified points/streaks, zero diagnostic traffic lights.

## 2. Observatory Controls (`UniverseView.tsx`)
- **Submodes**: `Пространство` (`space`), `Созвездия` (`constellations`), `Антиномии` (`antinomies`), `Предложения ИИ` (`proposals`).
- **Navigation**: Breadcrumbs, live search (`/api/universe/search`), recent locations jump bar, return to center, focus mode, minimap overlay, drag-to-pan, wheel-zoom around cursor, 2-pointer pinch-zoom, node drag persistence (`PATCH /api/universe/nodes/:id`).
- **Editing & Safety**: Context menu, right-side inspector drawer (edit, connect edge, merge, archive/restore, history log), Undo/Redo stack for reversible edits.
- **Accessibility & Motion Hygiene**:
  - `prefers-reduced-motion: reduce` honored automatically.
  - Explicit **Pause / Play** motion toggle (`motionPaused`, WCAG 2.2.2 compliant) persisted in `universe_preferences` and available on both `LandingView` and `UniverseView`.
  - **Visual Quality** selector (`cinematic | balanced | low_power`).
  - **Accessible DOM List Mode** (`accessibleListMode`) providing full keyboard/screen-reader navigation without relying on canvas hit-testing.
  - Keyboard shortcuts and semantic buttons/ARIA labels.

## 3. Web Platform Guidance Note
During design review, `modern-web-guidance` returned the `motion` guide (shaping reduced-motion and Pause/Play control). Two volatile-gated guides (`2d-panning`, `expose-canvas-content-to-browser-features`) were intentionally NOT adopted; cross-browser Pointer Events, Wheel events, `touch-action: none`, and semantic DOM Accessible List Mode are used instead.
