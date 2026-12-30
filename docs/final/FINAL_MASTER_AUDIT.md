# FINAL MASTER AUDIT — ANDROMEDA

Date: 2026-12-31
Branch: `feature/final-product-engineering` (stacked on PR #22 `f5e28a0`, full cumulative chain `main c222f2d -> #14 -> #15 -> #16 -> #17 -> #18 -> #19 -> #20 -> #21 -> #22 -> this PR`)
Backup branch: `backup/pre-final-completion` (`f5e28a0`)
Production (`https://yayca.duckdns.org/`): **UNTOUCHED** (read-only reference only; no deploy, no DB/key/env changes, PRs `#14`–`#22` unmerged).

## 1. Architecture Map

- **Frontend (`src/`)**: React 19 + TypeScript + Vite 6 + Three.js (`Universe3DCanvas.tsx`, `UniverseCanvas.tsx`, `OrbitalCoreCanvas.tsx`, `workers/universeWorker.ts`).
  - Core views: `UniverseView`, `DashboardView`, `AssessmentView`, `HabitsView`, `AssistantView`, `GoalsView`, `CalendarView`, `TrackerView`, `AnalyticsView`, `ReportView`, `RelationshipsView`, `RemindersView`, `CareModeView`, `MemoryView`, `EcosystemHubView`, `MindMapView`, `VoiceView`, `LifeView`, `SkillsView`, `WearView`, `InsightCenter`.
  - Guidance & FUX: `guidanceRegistry.ts` (12 5-part scenarios), `questionGuidanceDetails.ts` (154/154 tailored explanations), `andromedaGuide.ts`, `guideState.ts`, `guideSync.ts`, `WelcomeExperience`, `ModuleGuideBar`, `GuidanceStepPlayer`, `QuestionHelpDrawer`, `AiGuidancePanel`, `HelpCenter`, `InlineFieldHint`, `SmartEmptyState`.
  - State & offline: `src/utils/api.ts`, `v1Api.ts`, `v2Api.ts`, `draftStore.ts`, `nativeMobile.ts`, `public/sw.js` (v3, private API excluded), `public/manifest.webmanifest`.
- **Backend (`server/`)**: Express 4 + `node:sqlite` (`DatabaseSync`) + AES-256-GCM (`crypto.ts`) + `@google/genai` (`aiClient.ts`, `aiServices.ts`, `aiOrchestrator.ts`).
  - Routers: `/api/*` (`index.ts`), `/api/universe/*`, `/api/relationships/*`, `/api/bridge/*`, `/api/guide/*`, `/api/insights/*`, `/v1/*` (`apiV1.ts`), `/v1/auth/otp/*` (`emailOtp.ts` + new `smtpClient.ts`), `/v2/*` (`duoCareBridgeV2.ts`, `knowledgeMemoryCore.ts`, `timeAndFutures.ts`, `developmentLab.ts`, `creativeResearchSocial.ts`, `agentAndPlatform.ts`, `digitalTwin.ts`).
  - Background workers: `pushService.ts` (Web Push VAPID), `telegramBot.ts` (long polling + neutral reminders), `backgroundWorkers.ts` (outbox retry + verified rotated backups).
- **Mobile (`android/`)**: Capacitor 9.2.1, AGP 9.4.1, Gradle 9.8.2, `applicationId: app.deepprofile.support`, `FLAG_SECURE`, `allowBackup=false`, `usesCleartextTraffic=false`, `INTERNET`-only, R8 keep rules, `initNativeBackHandler` wired in `src/App.tsx:868`.

## 2. Newly Found & Remediated Defects (This Pass)

| ID | Priority | Area | Root Cause | Resolution |
| --- | --- | --- | --- | --- |
| `F-01` | `HIGH` | `server/modules/relationshipsBridge.ts` | Global `PRIMARY KEY(id)` upsert on `relationship_shared_items` allowed overwriting another relationship's item by supplying its `id` | Added ownership pre-check (`409 ITEM_ID_CONFLICT`) and scoped `ON CONFLICT(id) DO UPDATE ... WHERE relationship_id = excluded.relationship_id` |
| `F-02` | `HIGH` | `server/modules/emailOtp.ts` + new `smtpClient.ts` | `resolveEmailAdapter()` was a stub even when `SMTP_*` env vars were set; `/verify` lacked transaction; no revoke endpoint or expired-row purge | Implemented zero-dependency `net`/`tls` SMTP client (implicit TLS / STARTTLS / AUTH PLAIN & LOGIN / dot-stuffing / CRLF rejection / TLS enforcement outside loopback), atomic `/verify` tx, `POST /v1/auth/otp/revoke`, and `purgeExpiredEmailOtpChallenges()` |
| `F-03` | `HIGH` | `server/modules/universe.ts` | `GET /api/universe/graph?search=...` capped SQL scan at `LIMIT 2500` before decrypting `payload_enc`, hiding matching nodes beyond index 2,500 | Implemented chunked encrypted scan (`CHUNK=1000`, cap `15000`) with accurate `totalCount`/`truncated` |
| `F-04` | `HIGH` | `src/components/UniverseView.tsx` | `searchQuery`, `includeArchived`, `undoStack`, `redoStack` were unwired; `aiDraftPrompt` discarded on submit; icon-only close/delete buttons lacked `aria-label`; `OrbitalCoreCanvas` ignored `prefers-reduced-motion` | Wired debounced search input + reset + Archive toggle + accessible List toggle + Undo/Redo pills; sent `{ prompt }` to `/api/universe/proposals/generate`; added `aria-label`s; passed `respectSystemReduced` (and flipped default to `true`) |
| `F-05` | `HIGH` | `src/components/Header.tsx` + `guidanceRegistry.ts` | `ecosystem`, `mind`, `life`, `skills`, `wear`, `voice`, `studio`, `reports` lacked navigation entries in `Header.tsx`; `ecosystem` unmapped in `TAB_TO_SCENARIO`; dialogs lacked `aria-modal="true"` & Escape close | Exposed all 8 tabs inside `SOLO_MORE_TABS`, mapped `ecosystem`, added `aria-modal="true"` and Escape handler |
| `F-06` | `HIGH` | `src/App.tsx` + `server/index.ts` | `loadAllProfileData` fired 13 parallel calls; `401` expiry wiped `dp:draft:v1:*` drafts; profile switches could leak draft state into next profile's slot; `/api/auth/disable` & `/api/settings/server-ai` lacked `authRateLimit`; missing `unhandledRejection` handler | Added `GET /api/bootstrap` (1 roundtrip) + optional `?limit=&offset=` + `X-Total-Count`/`X-Has-More`; preserved drafts on `401` while still wiping on logout; added `key={activeProfile.id}` to `AssessmentView`, `AssistantView`, `GoalsView`; added `authRateLimit` & `unhandledRejection` |
| `F-07` | `HIGH` | `server/index.ts` + `server/aiOrchestrator.ts` | Failed AI calls left orphaned `userMsg` (duplicate on retry) and orphaned `v1_consent_grants` row | Wrapped `userMsg` + `assistantMsg` + `idempotency_keys` in `runInSqliteTx` after `generateAssistantReply` resolves; deleted orphaned `v1_consent_grants` on thrown AI error |
| `F-08` | `HIGH` | `server/telegramBot.ts` + `server/pushService.ts` | `tgCall` ignored `!res.ok`/`!data.ok`; `/link` non-transactional; HTTP `403` left stale links; `401` looped forever; no per-update `try/catch`; legacy `DEEP PROFILE` copy; scheduler lacked `.unref()` | Hardened all 6 Telegram paths, updated copy to `ANDROMEDA`, added `schedulerTimer.unref?.()` |
| `F-09` | `MEDIUM` | `server/db.ts` + `server/index.ts` | Missing composite indexes and non-atomic `saveFears`, `appendMessage`, `POST /api/checkins` | Added 9 additive indexes (`CREATE INDEX IF NOT EXISTS`, preserving `schemaVersion = guide_state_v2`), `SAVEPOINT`-based tx helpers, and `runInSqliteTx` on checkins |
| `F-10` | `MEDIUM` | `CalendarView.tsx` + `LifeRingsOverlay.tsx` | Missing `role="dialog"` / `aria-modal="true"` / Escape / `aria-label` on modal controls | Added `role="dialog"`, `aria-modal="true"`, Escape close, and `aria-label` |

## 3. Verified Dead / Unused Files (Left Untouched for Safety)

Zero-import components identified during scan (not deleted to preserve history and avoid breaking docs/forks):
`AmbientCosmosShader.tsx`, `AndromedaOnboarding.tsx`, `AntinomiesView.tsx`, `ConstellationMap.tsx`, `CosmicCard.tsx`, `OrbitWavesShader.tsx`.
Unused Android stock drawable: `android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml`.

## 4. Notable Non-Defect Verifications

- `initNativeBackHandler` (`src/App.tsx:868`) was already wired (subagent false positive disproved directly in source).
- `CARE_MINORS_ENABLED=false` default enforced on backend (`middleware.ts`, `index.ts`, `duoCareBridgeV2.ts`).
- DUO strictly enforces `romance`/`friendship` only with zero compatibility scores/percentages.
- PHQ-9 (14d, 0–27), GAD-7 (14d, 0–21), PCL-5 (1mo, 0–80), DES-II (mean 0–100) match standard scoring with non-diagnostic wording.
