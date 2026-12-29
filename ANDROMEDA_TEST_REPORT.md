# ANDROMEDA — Verification & Test Report

Date: 2026-12-29 (Final Remediation Pass, Stages A–L)
Commit baseline: `fix/audit-remediation` on top of `2187c0b` (local backup `backup/pre-final-remediation`)
Prod status: `DEPLOYED: NO`, `VERIFIED_IN_PRODUCTION: NO` (last observed prod `yayca.duckdns.org` was `2d08c1e`)

## 0a. Final Release Readiness & QC (2026-12-29, Stages 1–6)
- **Build (`npm run build`)**: **PASS** (`2.25s`, 0 TypeScript errors).
- **Automated suite (`npm test`)**: **`70 passed, 0 failed, 2 skipped`**, `0` cancelled, `0` todo (`44.17s`, 0 Windows `EPERM` flakes). The 2 skipped tests require gitignored local SQLite backup files absent from this checkout.
- **Stage 1 — `OwnerAccessPanel.tsx` real Chrome E2E (`13 / 13 PASS`)**:
  - Caught & fixed a **real synchronous double-submit bug**: rapid double-click bypassed async React `inviteBusy` state and created 2 invites. Added synchronous `useRef` locks (`inviteBusyRef`, `consentBusyRef`, `bindBusyRef`, `revokingInviteRef`, `revokingConsentRef`) across all 5 mutations.
  - Re-verified end-to-end in headless Chrome (`390×844`): open panel, create invite (single record on rapid double-click), copy code feedback (`match=true`), single-use enforcement (`alice=200`, replay `403 INVALID_OR_EXPIRED_INVITE`), used & expired status rendering, revoke active invite, reload persistence with zero raw invite code leak, foreign profile bind blocked (`403`), non-owner member hides admin forms, grant & revoke own consent, single-use consent consumed atomically (replay `403`), simulated network error + retry recovery.
- **Stage 2 — Mobile Readiness (`320 / 360 / 375 / 390 / 430 px` × `landing, universe, assistant, tracker, memory`)**: **`25 / 25`** (`overflow = 0`, compact `56px` header, `menu = true`, `help = true`, `smIn = 0` — every input/select/textarea `>= 16px` on mobile to prevent iOS Safari auto-zoom).
  - Fixes applied: `interactive-widget=resizes-content` in `index.html` (Android Chrome virtual keyboard), `padding-top: env(safe-area-inset-top, 0px)` on mobile `.site-header`, scrollable `.auth-gate-shell`, `min-height: 44px` on `.field-select`.
  - Virtual keyboard short-viewport sim (`390×480`): `.life-rings-folder` Bottom Sheet open & scrollable (`top: 120..418`, `overflowY: auto`, `inputFs: 16.0px`).
  - Minor polish noted (not hidden): small secondary pill/close buttons `<36px` (`smBtn`: `8` on `landing`, `13` on `universe`, `6` on `assistant`, `1` on `tracker`/`memory`).
  - **Physical iOS Safari & Android Chrome hardware**: **NOT VERIFIED** (emulated in Chromium only).
- **Stage 3 — Visual Comparison**: Real side-by-side PNG boards rendered in artifacts `visual_stage3_final/` (`board_home_1440.png`, `board_universe_1440.png`, `board_dialog_1440.png`) comparing `V1`, `V2`, `V3`, and live CSS-overlay preview `V2.5` («Тёплый графит», `src/` untouched).
- **Stage 4 — Live Production Read-Only Probe**: `https://yayca.duckdns.org/api/health` returned `schemaVersion: "data_hygiene_v1"`, `singleUserDemoMode: false`, bundle `main-BApOnAuY.js` (newer than prior `2d08c1e` / `main-NO3Fl7Bi.js` snapshot). `docs/FIRST_SERVER_UPDATE.md` and `ANDROMEDA_DEPLOYMENT_PLAN.md` updated accordingly.

## 0. Final Remediation Verification (2026-12-29)
- **Build (`npm run build`)**: **PASS** (`vite build && tsc --noEmit`, `2.17s`, 0 TypeScript errors).
- **Automated suite (`npm test`, 33 test files)**: **`70 passed, 0 failed, 2 skipped`**, `0` cancelled, `0` todo (`43.65s`).
  - Previously flaky Windows `EPERM` temp-dir cleanup races eliminated cleanly via `tests/helpers/stopAndClean.mjs` (awaits child process exit/close + bounded `rmSync` retry; **zero assertions weakened, zero tests skipped**).
  - New tests added in `tests/final_remediation.test.mjs`: Stage C (`invites` + `bind-consents` RBAC/list/revoke/single-use/`care_admin` block) and Stage E (`normalizeLifeRingsList` preserves user fields & buckets while converting legacy pastel hex colors to monochrome).
  - 2 skipped tests remain unchanged: `phase10_hardening` / `ecosystem_v20` require gitignored local SQLite backup files absent from checkout.
- **Stage G / D / E / J Walkthrough (`stage_g_walkthrough.mjs`, fresh temp DB + headless Chrome)**: **`35 / 35 PASS`**:
  - Auth (`AUTH-01..08`): empty DB setup-token required, missing token `403 SETUP_TOKEN_REQUIRED`, owner create, closed reg `403 REGISTRATION_CLOSED`, invite create/register, bad password `401`, logout revokes token, re-login `200`.
  - SOLO (`SOLO-01..05`): create branch/star, `PATCH` description, `GET /api/universe/nodes/:id` confirms `desc_match=true`, hard delete `200`. (Caught & fixed real bug in `AssistantView.tsx`: `"В звезду"` previously sent `summary` instead of `description`!)
  - DUO 2-user (`DUO-01..05`): cross-profile `403`, `/v1/pair-invites` -> accept -> confirm, draft redacted for partner until consent, agreement consent + revoke, close pair revokes access (`404`).
  - CARE (`CARE-01..02`): specialist blocked from reading (`403`) or wiping (`403 PROFILE_FORBIDDEN`) owner profile.
  - Delete & Backup (`DEL-01..03`): wrong password `401 BAD_CREDENTIALS`, valid wipe `200`, read-only `verify_backup_decrypt.mjs --check` returned `integrity: "ok", decryptedOk: 40/40`.
  - Responsive & `UX-06`: `UI-AUTH-320` (`overflow=0, hasHelp=true`); `UI-HOME-320/390/430/1440` (`overflow <= 0, hasHelp=true, sub12=0` — down from `60` sub-12px elements!).
  - 3D Scene & Stage E (`3D-RINGS-0/1/2/3/6/12`): `canvas=true`, single-row dock (`dockRows=1`), `overflow=-15`, monochrome normalized RGB dots (`rgb(245, 247, 250)`, `rgb(221, 227, 236)`, `rgb(198, 206, 219)`) despite seeded `#ff6b6b`/`#5fa8ff`, `CONSOLE-CLEAN` (`webglOrJsErrs=0`).
- **Not Verified in Browser**: physical iOS/Android notch & software keyboard behavior; interactive click-through of every owner invite form field on `MemoryView` (covered on backend by `tests/final_remediation.test.mjs`, built & type-checked in `OwnerAccessPanel.tsx`); clinical validity of `CARE-01` (`docs/CARE_SAFETY_CLINICAL_REVIEW.md` awaits specialist review).

---

## Historical Baseline (2026-12-28)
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
