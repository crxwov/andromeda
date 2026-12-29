# ANDROMEDA Android — UX, Design System & Navigation

## 1. Visual Direction
Preserves the existing **monochrome graphite** design system (`src/styles/tokens.css`, `obsidian.css`, `universe.css`, `guide.css`):
- Dark graphite base `#050507` (also applied to Android native splash screen, window background, status bar, and navigation bar to eliminate white flash on launch).
- Hairline borders, restrained glow, editorial typography (`Onest`, `Unbounded`, `JetBrains Mono` bundled locally inside the APK).
- Minimum readable labels `>= 12px`, mobile form inputs `>= 16px` (prevents zoom), touch targets `>= 40–44px`.

## 2. Mobile Navigation & Hardware Back
- Top bar kept minimal: brand mark, always-visible crisis **`Помощь`**, and **`Меню`** (`Гид и справка`, settings, reminders, logout).
- Bottom navigation / mobile sheets keep primary actions thumb-reachable (`320–430 px`).
- Native Android Back button (`initNativeBackHandler` + `enableOnBackInvokedCallback="true"`): closes `HelpCenter` → `GuidedTour` → active modal dialogs → returns from sub-tabs to `landing` before allowing OS exit.

## 3. ANDROMEDA GUIDE on Mobile
- Full `WelcomeExperience`, 6-step `GuidedTour` (mobile Bottom Sheet, touch-only gestures, auto-dock top when sphere dialogs open, collapsible chip), all 10 `ContextualHint`s, `SmartEmptyState`, `HelpCenter` Bottom Sheet with search, focus trap, `hintsEnabled` toggle, and crisis link.
- Respects `prefers-reduced-motion: reduce` and Android `adjustResize` keyboard handling.
