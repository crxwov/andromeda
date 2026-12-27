# ANDROMEDA — Design System

Source of truth: `src/styles/tokens.css`, `src/styles/obsidian.css`, `src/styles/universe.css`, `src/utils/i18n.ts`.

## Visual Identity
**PERSONAL UNIVERSE + DIGITAL INTELLIGENCE + LUXURY EDITORIAL + CINEMATIC EXPERIENCE**
- Permanent obsidian dark canvas (`#030303`), subtle hairline borders (`rgba(255,255,255,0.09)`), elevated obsidian glass cards (`#0b0d12` / `backdrop-filter: blur(18–24px)`), restrained light accents (customizable via Header `Цвет` picker & Studio HUD Inspector).

## Core Tokens (`src/styles/tokens.css`)
- **Background / Surfaces**: `--bg-canvas: #030303`, `--bg-elevated: #07080c`, `--bg-card: #0b0d12`, `--bg-surface-hover: #14171f`, `--bg-header: rgba(3,3,3,0.84)`.
- **Typography**: `--font-sans` (Onest Variable), `--font-display` (Unbounded Variable), `--font-mono` (JetBrains Mono).
- **Text Hierarchy**: `--text-primary: #f5f7fb`, `--text-secondary: rgba(235,240,248,0.72)`, `--text-tertiary: rgba(205,214,228,0.5)`.
- **Semantic Status**: `--success: #6ee7b7`, `--warning: #fbbf24`, `--error: #f87171` (with matching `*-soft` tints).
- **Optical & Focus**: `--glow-soft`, `--focus-ring`, unified `:focus-visible` outline (`2px solid rgba(255,255,255,0.68)`, offset `2px`).
- **Spacing Scale**: `--space-1` (`4px`) through `--space-8` (`48px`).
- **Radii**: `--radius-xs` (`8px`), `--radius-sm` (`10px`), `--radius-md` (`14px`), `--radius-lg` (`20px`), `--radius-pill` (`999px`).
- **Touch & Layout**: `--header-height: 60px`, `--mobile-nav-height: 62px`, `--tap-min: 44px` (automatically applied on `@media (pointer: coarse)`).
- **Motion Curves**: `--ease-out`, `--ease-in-out`, `--ease-drawer`, `--ease-spring`; all heavy animations honor `prefers-reduced-motion: reduce`.

## Localization (`src/utils/i18n.ts`)
- Centralized `HUD_STRINGS` (`ru` default, `en` preserved for future toggle) + `HUD_THEME_LABELS_RU` (`Обсидиан`, `Лёд`, `Аврора`, `Янтарь`).
- Studio HUD Inspector controls are grouped into **ПРЕСЕТЫ** (`Стандарт`, `Минимум`, `Кино`, `Лёгкий`), **БАЗОВЫЕ**, **ВИЗУАЛИЗАЦИЯ**, **ПРОИЗВОДИТЕЛЬНОСТЬ** (live `density` slider), and **ПОКАЗЫВАТЬ**.

## Component Status
- `Header.tsx`: unified desktop top bar + mobile bottom navigation bar (`VERIFIED` in build/tests; browser check running).
- `StudioHudInspector.tsx`: localized, grouped, 4 working presets, mobile Bottom Sheet (`IMPLEMENTED`).
- `LifeRingsOverlay.tsx` + `LifeRings3D.ts`: zero-dust true 3D orrery + server sync + WebGL context-loss fallback (`IMPLEMENTED`).
- `AndromedaOnboarding.tsx`: preserves `preferredShape`, displays step title/progress/time estimate (`IMPLEMENTED`).
