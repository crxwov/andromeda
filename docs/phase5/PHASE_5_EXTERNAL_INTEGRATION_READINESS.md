# PHASE 5 — External Integration Readiness

Date: 2026-12-30
Strict rule: No fake credentials, no live external messages sent without owner approval.

## 1. AI Providers (Gemini / OpenAI-Compatible)

- **Required env vars** (server-only, never exposed to client/APK): `GEMINI_API_KEY` **OR** `OPENAI_API_KEY` + optional `AI_BASE_URL` (HTTPS only in prod; allowlist enforced by `validateAiBaseUrl`) + `AI_MODEL`. Extra custom hosts require `AI_ALLOWED_BASE_URLS`.
- **Safe unconfigured behavior**: Returns explicit `401 AI_NOT_CONFIGURED`; zero fake replies.
- **Verified failure handling (SIMULATED local dev stub)**: `401 AI_AUTH_ERROR`, `429 AI_RATE_LIMIT`, `502 AI_PROVIDER_ERROR` (5xx body redacted), `502 AI_INVALID_JSON` (malformed JSON or missing `replyText`), `502 AI_EMPTY_RESPONSE`, `504 AI_UNREACHABLE`, `403 CONSENT_EPOCH_STALE` (mid-flight revoke), `403 CONSENT_REQUIRED`.
- **Owner smoke test (after deploy)**:
  1. Log in as owner, grant `ai_dialogue` consent, configure provider via Server AI Settings (requires `currentPassword`) or `.env`.
  2. Send 1 benign message in `AssistantView` -> confirm `200`, non-empty reply, evidence basis shown.
  3. Revoke `ai_dialogue` -> confirm next send fails with `CONSENT_REQUIRED`.
  4. Temporarily set invalid key -> confirm `401 AI_AUTH_ERROR` with no key echoed -> restore key.

## 2. Telegram Bot

- **Required env vars**: `TELEGRAM_BOT_TOKEN`, `DEEP_PROFILE_PUBLIC_URL=https://yayca.duckdns.org`.
- **Safe unconfigured behavior**: `botConfigured: false`; linking controls disabled; zero crash on startup.
- **Transactional link safety**: `createTelegramLinkCode` wrapped in `runInSqliteTx` (Phase 4); polling uses `AbortSignal.timeout(10000/35000)` and clean shutdown.
- **Privacy**: Strictly neutral reminders (`ANDROMEDA: спокойное напоминание для личной отметки.`).
- **Owner smoke test**: Set `TELEGRAM_BOT_TOKEN` -> generate link code in UI -> send `/start <CODE>` from owner test Telegram account -> send test reminder -> revoke/unlink.

## 3. Web Push (PWA) & Native Android Push (FCM)

- **Web Push env vars**: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (auto-generated into SQLite if omitted).
- **Android Native FCM**: Requires owner-supplied `android/app/google-services.json` (currently absent; `build.gradle` skips plugin cleanly with log notice).
- **Safe unconfigured behavior**: `tickInFlight` prevents overlapping 30s ticks; 404/410 expired subscriptions deleted automatically.
- **Owner smoke test**: Enable reminders on desktop Chrome + iOS Home Screen PWA (iOS 16.4+) -> confirm neutral push title `ANDROMEDA · Напоминание` -> revoke `proactive_checkin` consent -> verify delivery stops.

## 4. Email OTP / SMTP (`server/modules/emailOtp.ts`)

- **Required env vars**: `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` (+ transport package such as `nodemailer` / SES / Resend **not yet installed**).
- **Honest status**: **NOT IMPLEMENTED** for live transport. Even if `SMTP_*` variables are supplied, `sendOtp()` returns `{ delivered: false, status: 'adapter_unconfigured' }` and fails closed without faking delivery.
- **Action needed if email login is desired**: Install a TLS SMTP/email SDK, plug into `resolveEmailAdapter()`, and test against a real mailbox. Not required if password + invite-code auth is used.

## 5. Android PWA, Service Worker, Backup & Export

- **Service Worker (`andromeda-shell-v3`)**: Static shell only; strictly excludes `/api/`, `/v1/`, `/v2/`, `/downloads/`, auth headers, and `no-store`/`private`. Serves `/offline.html` for offline navigations.
- **Backup**: `VACUUM INTO` verified (83 ms on 9.2 MB DB), AES-256-GCM decryption check via `node tools/verify_backup_decrypt.mjs --check <backup.sqlite> [keyFile]`, deletion-journal replay verified in PR #14.
- **Export**: `GET /api/export` and `GET /v2/knowledge/export` (includes SHA-256 integrity hash).
