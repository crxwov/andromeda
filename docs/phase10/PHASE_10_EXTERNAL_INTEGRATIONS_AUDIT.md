# PHASE 10 — External Integrations Audit Matrix

Date: 2026-12-31
Branch: `feature/phase-10-real-world-integrations` (stacked on Draft PR #23 `050c98c`)
Backup: `backup/pre-phase-10-integrations` (`050c98c`)
Production (`https://yayca.duckdns.org/`): **UNTOUCHED**.

Status definitions: `IMPLEMENTED` (code exists), `INTEGRATED` (wired into app), `CONFIGURED` (ENV present), `LIVE-VERIFIED` (real service call succeeded), `SIMULATED` (mock/protocol verified), `NOT_IMPLEMENTED`, `BLOCKED_BY_EXTERNAL_DEPENDENCY`.

| Integration | Code | Wired | ENV Present | Verification | Exact Blocker |
| --- | --- | --- | --- | --- | --- |
| SMTP / Email OTP | `IMPLEMENTED` | `INTEGRATED` | Missing | `SIMULATED` | Live `SMTP_*` credentials required |
| Gemini (`@google/genai`) | `IMPLEMENTED` | `INTEGRATED` | Missing | `SIMULATED` (schema/missing-key) / `BLOCKED_BY_EXTERNAL_DEPENDENCY` | Live `GEMINI_API_KEY` required |
| OpenAI-compatible HTTP | `IMPLEMENTED` | `INTEGRATED` | Missing | `SIMULATED` (full HTTP matrix) | Live `OPENAI_API_KEY` / endpoint required |
| Telegram Bot API | `IMPLEMENTED` | `INTEGRATED` | Missing | `SIMULATED` (invariants + hardening) | Live `TELEGRAM_BOT_TOKEN` required |
| Web Push (VAPID) | `IMPLEMENTED` | `INTEGRATED` | Auto-gen per DB | `SIMULATED` (route/consent/404/410) | Live HTTPS browser push test required |
| Android FCM HTTP v1 | `IMPLEMENTED` | `INTEGRATED` | Missing | `SIMULATED` (RS256 JWT + OAuth cache + `UNREGISTERED`) | `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`, `google-services.json` |
| iOS APNs (native) | `NOT_IMPLEMENTED` | Token slot honest (`apnsSupported: false`) | Missing | `NOT_IMPLEMENTED` | No `ios/` native target exists (Safari PWA uses Web Push) |
| Android Release APK/AAB | `IMPLEMENTED` (CI) | `INTEGRATED` | Missing keystore | `BLOCKED_BY_EXTERNAL_DEPENDENCY` | Owner keystore + CI signing secrets + local JDK missing |
| iOS Safari PWA | `IMPLEMENTED` | `INTEGRATED` | N/A | `BROWSER_E2E_VERIFIED` (Chromium) | Physical iPhone Safari verification pending |
| Env Diagnostics Tool | `IMPLEMENTED` | CLI `tools/check_env_config.mjs` | N/A | `VERIFIED` | Prints only `configured`/`missing`/`invalid` |
