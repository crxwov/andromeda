# ANDROMEDA — Verification & Test Report

Date: 2026-12-28
Commit baseline: `2d08c1e` + Master Upgrade Pass (working tree)
Servers: Vite dev client `http://127.0.0.1:5174/`, Express backend `http://127.0.0.1:3001/`.

## 1. Build & TypeScript
- Command: `npm run build` (`vite build && tsc --noEmit`)
- Result: **EXIT 0**, `✓ built in 2.08s`, **0 TypeScript errors**. (Only Vite's informational >500 kB chunk warning on `three-vendor`.)

## 2. Automated Test Suite (`npm test`)
- Command: `npm test` (`tsx --test tests/*.test.mjs`, 28 files)
- Baseline run: `50 / 51` passed (1 Windows `EPERM` temp-dir cleanup error in `tests/astrocortex_webgl_stress.test.mjs:198`).
- Post-fix run: **`51 / 51` passed**, `0` failed, `0` cancelled, `0` skipped (`24s`).

## 3. Live Browser Multi-Viewport Audit (`http://127.0.0.1:5174/`)

### Desktop `1440×900`
- **HTTP / Console / WebGL**: HTTP 200, **0 console errors**, 3 canvases mounted cleanly.
- **Studio HUD Inspector (`Вид`)**: All Russian labels verified (`НАСТРОЙКА ВИДА`, `ПРЕСЕТЫ`, `БАЗОВЫЕ`, `ВИЗУАЛИЗАЦИЯ`, `ПРОИЗВОДИТЕЛЬНОСТЬ`, `ПОКАЗЫВАТЬ`, `Сбросить вид`, `Вырастить дерево`). Working presets verified (`Минимум` dropped `Свечение` to `0.45` and `Плотность частиц` to `0.70`; `Стандарт` restored `1.00`).
- **Assistant (`Диалог`)**: Technical counters cleanly collapsed under `О контексте диалога`; 4 optional starter pills displayed on empty state.

### Responsive Overflow Check (`Вселенная`)
Measured container width vs `innerWidth` (no horizontal overflow across all tested widths):
- `320px`: `305.2px` (OK)
- `390px`: `374.9px` (OK)
- `430px`: `414.8px` (OK)
- `768px`: `752.6px` (OK)
- `1024px`: `1008.9px` (OK)
- `1280px`: `1265.2px` (OK)
- `1440px`: `1424.6px` (OK)
- `1920px`: `1904.6px` (OK)

### Mobile `390×844` (after `createPortal` fix)
- **Bug caught & fixed during audit**: First mobile screenshot (`final_step_16.png`) revealed `.mobile-bottom-nav` was trapped near the top (`y=77.3..137.0`) because `.site-header`'s `backdrop-filter` established a containing block for `position: fixed`. Moved `.mobile-bottom-nav`, `.mobile-more-sheet`, `.life-rings-folder`, and `.life-rings-popover` to `document.body` via `createPortal`, and converted `.universe-toolbar` to a single horizontal swipe row.
- **Re-verified (`final_step_28.png`)**:
  - **0 console errors**.
  - `.mobile-bottom-nav`: `y=784.4..844.1` (`h=59.7px`) pinned cleanly at bottom; `Для себя` / `Для двоих` (`y=98.9..130.9`) completely uncovered.
  - `.universe-toolbar`: single horizontal row (`h=50.5px`).
  - `.mobile-more-sheet` (`Ещё`): `y=611.6..782.1` (`h=170.5px`), all 4 items (`Календарь`, `Цели`, `Исследование`, `Аналитика`) fully visible and clickable above bottom nav.
  - `.life-rings-folder` (`Кольцо 1 · Отношения`): `y=294.4..782.1` (`h=487.7px`) cleanly positioned as Bottom Sheet above bottom nav.

## 4. Not Verified / Future Recommendations
- Physical iOS/Android notch & software keyboard behavior: `NOT VERIFIED` (emulated in Chromium).
- Welcome hero `6,400` / `Тяни — вращать` strings were reported absent on the initial welcome DOM probe (`aria-hidden` or scrolled/responsive state) — confirm visually on next desktop welcome check if needed.

## 5. Audit Remediation Update (`2026-12-29`, `fix/audit-remediation` at `fdb4da6`)
- Previous sections above preserve the `2026-12-28` `2d08c1e` baseline (`51 / 51` passed).
- Current branch state (`fix/audit-remediation`, base `integrate/master-upgrade` `d3177f3`, pre-release commit `fdb4da6`):
  - **Build**: `npm run build` (`vite build && tsc --noEmit`) — **EXIT 0**, `0` TypeScript errors.
  - **Tests**: `npm test` — **68 total: 66 passed, 0 failed, 2 skipped** (`phase10_hardening`, `ecosystem_v20`: local gitignored SQLite backup fixtures are absent in clean checkout).
  - **Additional checks**: gzip SSE/download/Range safety, delegated specialist `DELETE /api/data/wipe` block (`403 PROFILE_OWNER_REQUIRED`), Chrome checks (`320 px` / `390 px` / `430 px`, mobile menu, `ConfirmDeleteButton` on all 5 views, `Помощь` visible, `CARE` intro card & dismissal under delegated specialist account), synthetic `2d08c1e -> HEAD -> rollback` rehearsal.
  - **Deployment status**: `MERGED: NO`, `DEPLOYED: NO`, `VERIFIED_IN_PRODUCTION: NO`.
  - **Known remaining items**: `UX-06` retains 60 secondary `<12px` labels on `workspace_320`; `CARE-01` crisis phrase set requires review by a clinical specialist; live server commit on `yayca.duckdns.org` still unverified.
- Next high-ROI steps: (1) add a 20–30 question short baseline mode alongside the 154-question full Research, (2) install `.git/hooks/pre-commit` (`tools/check_public_safety.py`) in this checkout, (3) test live Capacitor Android build on physical device.
