# FINAL FUNCTIONAL MATRIX — ANDROMEDA

Status vocabulary: `COMPLETE` (implemented + verified by test/E2E), `PARTIAL` (implemented with noted limitations), `MANUAL_ONLY` (no live external sensor/mic), `ARCHIVE_ONLY` (read/note archive), `BLOCKED_BY_EXTERNAL_DEPENDENCY` (code ready, requires external keys/hardware), `DISABLED_BY_SAFETY_FLAG`.

| Module | Status | Access Path | Notes |
| --- | --- | --- | --- |
| Auth (register/login/logout/sessions/invites) | `COMPLETE` | AuthGate / Memory | Rate-limited, hashed sessions, owner setup token, `401` draft retention |
| Personal Universe (CENTER -> AXIS -> STAR -> ENTRY) | `COMPLETE` | Header `Вселенная` | Search (>2,500 encrypted nodes fixed), Archive/Restore, List mode, Undo/Redo, AI proposal prompt body |
| Universe 3D WebGL (`Universe3DCanvas`) | `PARTIAL` | UniverseView | Works & disposes cleanly; `useEffect` still rebuilds context on graph/highlight updates (GPU visual verification pending) |
| Dashboard & FUX (`WelcomeExperience`) | `COMPLETE` | Header `Профиль` | 5 starting directions, calm FUX strip, `/api/bootstrap` single-call hydration |
| Assessment Studio (PHQ-9, GAD-7, PCL-5, DES-II, 154 Qs) | `COMPLETE` | Header `Ещё -> Исследование` | Standard scoring & timeframes, 154/154 tailored guidance, non-diagnostic copy; safety-jump warning remains a future UX polish |
| AI Companion (`AssistantView`) | `BLOCKED_BY_EXTERNAL_DEPENDENCY` | Header `Диалог` | Full orchestration, atomic message tx (no duplicate on retry), FACT vs HYPOTHESIS rules; needs live Gemini/OpenAI API key |
| Memory 2.0 & Digital Twin | `COMPLETE` | Header `Настройки` / `Экосистема 2.0` | Encrypted, versioned, provenance & consent gated, composite index added |
| Goals / Habits / Tracker / Calendar / Analytics / Reports | `COMPLETE` | Header / `Ещё` | Full CRUD, optional `?limit=&offset=` pagination, CSV/ICS/PDF print, transactional checkins |
| Guidance System (Phase 6 & 6.1) | `COMPLETE` | Inline + HelpCenter | 12 5-part scenarios, 3 levels (`BEGINNER`/`STANDARD`/`ADVANCED`), `ecosystem` mapped, duplicate legacy banners suppressed |
| Ecosystem 2.0 (Time Machine, What-If, Self Lab, Simulator, Creative, Research, Agent) | `COMPLETE` | Header `Ещё -> Экосистема 2.0` | Real `/v2/*` CRUD; newly exposed in `Header.tsx` |
| MIND / LIFE / SKILLS / Studio | `COMPLETE` | Header `Ещё` | Real CRUD; newly exposed in `Header.tsx` |
| WEAR | `MANUAL_ONLY` | Header `Ещё -> Биометрия` | Consent-gated manual entry / Health Connect wrapper (no live web wearable API) |
| VOICE | `ARCHIVE_ONLY` | Header `Ещё -> Голос (архив)` | Live mic capture disabled by Permissions-Policy; text notes & existing audio playback |
| DUO (romance/friendship only) | `COMPLETE` | Header `Для двоих` | Strict privacy, no compatibility scores, cross-rel IDOR `409` fixed, `terminatePairTx` cascade |
| BRIDGE | `COMPLETE` | Relationships / V2 | Explicit approval + consent epoch revocation; atomic `execute` prevents double-run |
| CARE (adults) | `COMPLETE` | Header `Со специалистом` | RBAC, AI draft separated from clinician conclusion |
| CARE (minors) | `DISABLED_BY_SAFETY_FLAG` | Blocked server-side | `CARE_MINORS_ENABLED=false` enforced until formal clinical verification |
| Offline Sync & Draft Store | `COMPLETE` | `draftStore.ts` / `v2Api.ts` | Profile-keyed mounts, `401` preserves drafts, logout wipes drafts, `clientOpId` idempotency |
| Email OTP (SMTP) | `SIMULATED` | `/v1/auth/otp/*` | Real zero-dep TLS/STARTTLS SMTP client verified on local TCP mock SMTP server; needs live SMTP credentials |
| Telegram Bot | `BLOCKED_BY_EXTERNAL_DEPENDENCY` | Reminders | Hardened (`403` unlink, `401` stop, tx `/link`, per-update isolation, `ANDROMEDA` copy); needs live Bot Token |
| Web Push (VAPID) | `BLOCKED_BY_EXTERNAL_DEPENDENCY` | Reminders | `.unref()` added, `404/410` cleanup, `tickInFlight` guard; needs live browser/device delivery test |
| Android FCM Push | `NOT_IMPLEMENTED` | Capacitor plugin only | Client plugin installed, no server-side FCM/APNs sender (`google-services.json` absent) |
| PWA / Service Worker | `COMPLETE` | `public/sw.js` | v3 excludes private APIs; verified in Chromium; physical iOS Safari install unverified |
| Android App (Capacitor 9.2.1) | `PARTIAL` | `android/` | Debug APK passes CI; `initNativeBackHandler` active; signed Release APK/AAB requires owner keystore + JDK |
