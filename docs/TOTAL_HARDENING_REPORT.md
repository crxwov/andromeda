# ANDROMEDA — Total Hardening Report

> Branch: `feature/total-hardening` (recovery tag/branch `backup/pre-total-hardening` at `9bcc6e9`). Production (`yayca.duckdns.org`) was **not** modified or deployed.

## 1. Real Defects Discovered & Fixed
1. **Life Rings 1-vs-1 Silent Data Loss & Tombstones (`src/utils/lifeRingsSync.ts`, `src/components/LifeRingsOverlay.tsx`):** Replaced previous `serverCount > localCount` overwrite with lossless, tombstone-aware per-bucket union merge (`mergeBucketsPreservingBoth` + `deletedNoteKeys` capped at 120/bucket + `deletedServerNodeIds` retry queue + `ringsRef` rapid-note-after-create fix). Deleting a note blocks stale server resurrection, explicit re-add clears its tombstone, concurrent 1-vs-1 notes both survive, corrupted/null payloads never throw, and `'merged'` (`Заметки объединены`) surfaces in UI.
2. **Missing Server Sync for `ANDROMEDA GUIDE`:** Implemented additive, idempotent SQLite migration `server/migrations/guideState.ts` (`guide_state_v1`, `guide_state_sync` table) + authenticated `GET/PUT /api/guide/state` (`server/modules/guideSync.ts`) with strict allowlist stripping (zero diary text allowed), `BEGIN IMMEDIATE` atomic merge transactions, `clientOpId` idempotent replay, `400 INVALID_BODY` on non-object bodies, and `403` on foreign `x-profile-id` spoofing. Registered `guide_state_sync` in `server/dataRegistry.ts` (`wipeProfileDataInTx` clears `profile:<pid>`).
3. **Orphaned `guide_state_sync` Row on Account Deletion (`server/auth.ts`):** `deleteAccountInTx` now deletes `guide_state_sync WHERE owner_key = 'account:<id>'` inside the account deletion transaction.
4. **Default Timestamp Race & Hydration Timing (`src/utils/andromedaGuide.ts`, `src/App.tsx`):** `createDefaultGuideState()` now uses epoch zero (`1970-01-01T00:00:00.000Z`), and `guideHydratedKey` uses `useState` (plus `isOnline` reconnect dependency) so untouched devices never overwrite real server state and offline edits sync on reconnect.
5. **Random Port Collisions in Test Suite (`tests/stage1_security_safety.test.mjs`, `tests/stage2_security_data.test.mjs`, `tests/v20_ecosystem.test.mjs`):** Fixed overlapping random `freePort()` ranges (`4400–5299`) that caused `stage1` and `v20` to talk to each other's test servers (`200 !== 403` / `403 !== 200`); all three now allocate OS-assigned ephemeral ports (`listen(0)`).
6. **Ecosystem & DUO Error Handling / Inline Confirmations (`src/components/ecosystem/AgentPlatformPanel.tsx`, `src/components/ecosystem/BridgeCareDuoV2Panels.tsx`, `src/components/DuoV1WorkspacePanel.tsx`):** Added `try/catch` error banners, empty states, and replaced instant deletes and the last remaining `window.confirm()` with monochrome `ConfirmDeleteButton`.
7. **Mobile Universe Toolbar Clipping (`src/styles/universe.css`):** Replaced `flex-wrap: nowrap; overflow-x: auto` (hidden scrollbar) at `<= 760px` with `flex-wrap: wrap` and `0.75rem` pill text so `Разобрать с ИИ` and `+ Создать` remain visible and unclipped on `320–430 px`.
8. **CI Workflow Deprecation & Double-Runs (`.github/workflows/android-build.yml`):** Upgraded deprecated `actions/setup-java@v4` to `actions/setup-java@v5` and narrowed `push` triggers so feature PRs execute once cleanly instead of duplicating runs.

## 2. Verification Matrix (Honest Classification)
- **Verified automatically (local standalone runs):**
  - `npm run build` (`vite build && tsc --noEmit`): **PASS** (exit `0`, `2.04s`).
  - `npm test` standalone: **87 tests — 85 passed, 0 failed, 2 skipped** (exit `0`, `39.5s`). Both skips (`phase10_acceptance.test.mjs:36`, `v20_ecosystem.test.mjs:31`) are missing local gitignored SQLite backup fixtures.
  - `git diff --check`: **0 issues**. Secret scan & `git ls-files` audit: **0 tracked `.env`/keys/SQLite/`artifacts/`**.
  - `origin/main` (`89aec7b`) ancestry: **ancestor = true**.
- **Verified in real headless Chromium (`verify_hardening.mjs`, `15/15 PASS`, `0` console/JS errors):**
  - Exact `dp:guide:v1:acct_...` key persisted & saved to server (`rev=1`, `SKIPPED`).
  - Fresh-device restore after wiping `localStorage` `dp:guide:*` keys (`status=SKIPPED`).
  - Offline toggle in Help Center («Гид») → reconnect sync (`srvHintsEnabled=false`, `rev=2`).
  - Logout + re-login persistence (`status=SKIPPED`, `hintsEnabled=false`).
  - 10-width responsive sweep (`320, 360, 375, 390, 430, 768, 1024, 1280, 1440, 1920 px`): `overflow=false` and `clippedBtns=0` on every width. Remaining `sub12px` counts (`6` mobile / `3` desktop) reflect compact bottom-nav labels and mono kickers.
  - Visual screenshot inspection performed at `320`, `390`, and `1440 px`.
- **Verified statically:** Android manifest, `network_security_config.xml`, `data_extraction_rules.xml`, `proguard-rules.pro`, `AndromedaSecurePlugin.java` (`AndroidKeyStore`, `AES/GCM/NoPadding`, synchronous `.commit()`).
- **Not verified:** physical Android 16/17 hardware & emulator runtime (`ANDROID_HOME`/JDK absent on Windows host), iOS Safari physical device, external FCM push (`google-services.json` absent), signed Release APK/AAB (external keystore required).
- **Blocked by external conditions:** production deployment & SSH preflight on `yayca.duckdns.org` (no SSH access; manual owner/friend guide in `docs/FOR_FRIEND.md`).
