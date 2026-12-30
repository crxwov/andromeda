# PHASE 4 — System Architecture Audit

Date: 2026-12-30
Base commit: `81e74bb` (`feature/product-experience-completion`, PR #16)
Active branch: `feature/phase-4-real-world-integration`
Backup branch: `backup/pre-phase-4-real-world` (`81e74bb`)
Scope: Local isolated SQLite test instances only. Production (`https://yayca.duckdns.org/`) was NOT modified.

## 1. Architecture Overview (Verified in Source)

| Layer | Implementation | Notes |
| --- | --- | --- |
| Frontend | React + Vite (`vite.config.ts`), 23 lazy-loaded views in `src/App.tsx` | Single bundle shared by Web, iOS PWA, and Capacitor Android (`app.deepprofile.support`) |
| Backend | Express (`server/index.ts`) + modular routers under `server/modules/` | Unified API surface (`/api/*`, `/v1/*`, `/v2/*`) |
| Storage | SQLite via `node:sqlite` (`server/db.ts`) | `PRAGMA foreign_keys = ON`, `WAL`, `busy_timeout = 5000`, encrypted payloads |
| Encryption | AES-256-GCM payload encryption (`server/crypto.ts`) | `DEEP_PROFILE_ENCRYPTION_KEY`; prod key untouched |
| Auth & Sessions | `server/auth.ts` (`scrypt`, SHA-256 session token hashes) | Header-only auth (`x-auth-token`); query tokens rejected |
| Consent & Privacy | `server/security/core.ts` (`consent_epoch`, `resolveConsentGranted`) | Fail-closed AI & push checks; `CARE_MINORS_ENABLED=false` |
| AI Orchestration | `server/aiClient.ts`, `server/aiServices.ts` | HTTPS + allowlist SSRF guard (`validateAiBaseUrl`); dev-only loopback |
| Offline Sync | `src/utils/v2Api.ts` + `offlineSyncRouter` (`server/modules/agentAndPlatform.ts`) | Optimistic version checks (`409`), idempotent `clientOpId` replay |
| Notifications | `server/pushService.ts` + `server/telegramBot.ts` | Neutral copy only; no diary text or diagnoses in push/Telegram |
| Background Workers | `server/backgroundWorkers.ts` + `server/pushService.ts` | Clean graceful shutdown wired in `server/index.ts` (PR #14) |
| PWA / Service Worker | `public/manifest.webmanifest`, `public/sw.js` (`andromeda-shell-v3`), `public/offline.html` | Skips `/api/`, `/v1/`, `/v2/`, auth headers, and `no-store`/`private` |
| Android Wrapper | Capacitor `android/` (`app.deepprofile.support`, `versionCode 2`, `versionName 1.0.0`) | `MainActivity.java` uses `OnBackPressedCallback`, `FLAG_SECURE`, `EdgeToEdge` |

## 2. Cross-Module Dependency & Consistency Matrix

| Trigger Action | Expected Downstream Effect | Actual Status |
| --- | --- | --- |
| Delete goal (`deleteGoal`) | Clears `calendar_events.goal_id = NULL` atomically | VERIFIED (PR #15 tx) |
| Hard-delete Universe star | Nulls `universe_antinomies` refs | VERIFIED (PR #15 tx) |
| Restore Universe node | Restores edges only if both endpoints have `archived = 0` | VERIFIED (PR #15) |
| Terminate DUO pair (`terminatePairTx`) | Cancels invites, outbox, moments, consent grants, schedules deletion job, bumps epochs, terminates `v2_duo_initiatives`, revokes `v2_bridge_transfers` | VERIFIED (Phase 4 fix in `server/modules/apiV1.ts`) |
| Logout / 401 session expiry | Clears private React state and active profile localStorage key; stops offline flush loop | VERIFIED (`App.tsx` PR #15 + `v2Api.ts` Phase 4 fix) |
| Owner registration (`server/auth.ts`) | Writes auth settings + `auth_accounts` row atomically | VERIFIED (Phase 4 `BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK` fix) |
| Telegram link code rotation (`server/telegramBot.ts`) | Deletes old + inserts new code atomically | VERIFIED (Phase 4 `runInSqliteTx` fix) |
| Delete Deep Agent task (`DELETE /tasks/:id`) | Deletes task + approvals atomically | VERIFIED (Phase 4 `runInSqliteTx` fix) |
| Offline enqueue for deleted entity | Rejects with `409 conflict` instead of silent `201 queued` | VERIFIED (Phase 4 fix in `server/modules/agentAndPlatform.ts`) |

## 3. Defects Found & Fixed in Phase 4

1. `src/utils/v2Api.ts`: Replaced fragile regex conflict detection (`/409|конфликт|conflict/i.test(msg)`) with typed `ApiClientError.status === 409`, and halted the offline sync loop on HTTP `401` so expired sessions preserve remaining drafts cleanly.
2. `server/modules/apiV1.ts`: Extended `terminatePairTx` to explicitly mark `v2_duo_initiatives` as `terminated` (`partner_consented = 0`) and `v2_bridge_transfers` targeting `pair:${pairId}` as `revoked`.
3. `server/modules/agentAndPlatform.ts`: Wrapped `DELETE /tasks/:id` in `runInSqliteTx`; flagged missing/deleted targets in `POST /v2/offline/enqueue` (`operation === 'update'` or `baseVersion >= 1`) as `409 conflict`.
4. `server/auth.ts`: Wrapped owner registration (`setServerSetting` x3 + `INSERT INTO auth_accounts`) in an explicit `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` transaction.
5. `server/telegramBot.ts`: Wrapped `createTelegramLinkCode` (`DELETE` + `INSERT`) in `runInSqliteTx`.
6. `server/aiClient.ts` & `server/aiServices.ts`: Wrapped `response.json()` parse failures into `AiServiceError(502, 'AI_INVALID_JSON')`, stopped reflecting raw upstream 5xx bodies, and validated non-empty `replyText` in assistant responses.
7. `server/pushService.ts`: Added `tickInFlight` re-entrancy guard to prevent overlapping 30s reminder ticks from sending duplicate notifications; updated reminder title/text branding from `DEEP PROFILE` to `ANDROMEDA`.

## 4. Confirmed False Positives (No Changes Needed)

- `CoreEngine.ts` already calls `resizeObserver?.disconnect()`.
- `LifeRings3D.ts` already disposes geometries and materials.
- `App.tsx` already lazy-loads all 23 views via `React.lazy()`.
- `telegramBot.ts` already enforces `AbortSignal.timeout` and `pollAbort`.
- `server/aiServices.ts` already re-checks `assertConsentStillFresh(profile.id, startEpoch)` after async AI calls.
- `relationshipsBridge.ts` already enforces author-only deletion and `expectedEpoch` validation.
