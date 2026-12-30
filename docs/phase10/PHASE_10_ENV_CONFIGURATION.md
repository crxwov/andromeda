# PHASE 10 — Environment Configuration & Diagnostics

## Diagnostics Tool

Run `node tools/check_env_config.mjs` (or add `--strict` in CI/deploy checks to exit `1` on invalid values or unsafe production flags).
- Prints **only** `configured`, `missing`, or `invalid` per variable.
- Never prints secret values, hashes, prefixes, or lengths.
- Flags `prod_unsafe_flags invalid` if `DEEP_PROFILE_DEV_MODE=1`, `DEEP_PROFILE_ALLOW_NEW_DB=1`, or `DEEP_PROFILE_DISABLE_RATE_LIMIT=1` are active alongside `NODE_ENV=production` / `DEEP_PROFILE_PRODUCTION=1`.

## Key Variables (Documented in `.env.example`)

- **Core**: `HOST`, `PORT`, `NODE_ENV`, `DEEP_PROFILE_PUBLIC_URL`, `DEEP_PROFILE_TRUST_PROXY`.
- **Storage/Crypto**: `DEEP_PROFILE_DB_PATH`, `DEEP_PROFILE_DELETION_JOURNAL_PATH`, `DEEP_PROFILE_ENCRYPTION_KEY` (64 hex, never rotate existing prod key!), `DEEP_PROFILE_PREVIOUS_KEYS`, `DEEP_PROFILE_VOICE_DIR`.
- **Auth**: `DEEP_PROFILE_SETUP_TOKEN` (mandatory when `auth_accounts` is empty).
- **AI**: `GEMINI_API_KEY`, `OPENAI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`.
- **SMTP/OTP**: `EMAIL_OTP_ENABLED`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_STARTTLS`, `SMTP_REQUIRE_TLS`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_TIMEOUT_MS` (loopback-only test flag: `SMTP_ALLOW_INSECURE_LOCALHOST`).
- **Telegram / Web Push**: `TELEGRAM_BOT_TOKEN`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`.
- **Android FCM HTTP v1**: `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` (loopback mock overrides: `FCM_TOKEN_URL`, `FCM_API_BASE_URL`).
- **Android Release Signing**: `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
- **Safety Flags**: `DEEP_PROFILE_PRODUCTION`, `CARE_MINORS_ENABLED=false`, `DISABLE_BG_WORKERS`.

## Current Local Environment Snapshot (Presence Only)

All external integration keys (`SMTP_*`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `TELEGRAM_BOT_TOKEN`, `VAPID_PUBLIC_KEY`, `FCM_*`, `ANDROID_KEYSTORE_PATH`) are `missing`; `prod_unsafe_flags` is `configured` (safe).
