# PHASE 10 — SMTP & Email OTP

Modules: `server/modules/smtpClient.ts`, `server/modules/emailOtp.ts`.

## Changes Made in Phase 10

- Added bounded **1 retry** (250 ms backoff) strictly on transient SMTP codes (`421`/`450`/`451`/`452`) and `SMTP_CONNECTION_CLOSED`. Permanent failures (`535` auth, `550` recipient unknown, `INVALID_EMAIL_HEADER`, `SMTP_TLS_REQUIRED`) fail immediately without retrying.
- Preserved implicit TLS (`465`), STARTTLS upgrade (`587`) with `servername` verification, `AUTH PLAIN` & `AUTH LOGIN`, dot-stuffing, CRLF injection rejection, socket timeouts, and password/OTP redaction.

## Verified Matrix (`tests/phase10_external_integrations.test.mjs` + `final_product_engineering.test.mjs`)

- Valid send (`AUTH LOGIN` and `AUTH PLAIN`): `SIMULATED` PASS
- Dot-stuffing round-trip: `SIMULATED` PASS
- Transient `451` triggers exactly 1 retry and succeeds: `SIMULATED` PASS
- Wrong SMTP password (`535`) fails with redacted code (no secret leak): `SIMULATED` PASS
- Permanent recipient error (`550`) does NOT retry (`conns === 1`): `SIMULATED` PASS
- Unreachable port / hung socket timeout: `SIMULATED` PASS
- CRLF header injection blocked (`INVALID_EMAIL_HEADER`): `SIMULATED` PASS
- Non-loopback plaintext blocked (`SMTP_TLS_REQUIRED`): `SIMULATED` PASS
- Concurrent double-verify OTP race: strictly `[401, 403]` (`final_product_engineering.test.mjs`): `VERIFIED`
- `POST /v1/auth/otp/revoke` & `purgeExpiredEmailOtpChallenges()`: `VERIFIED`
- Live inbox delivery: `BLOCKED_BY_EXTERNAL_DEPENDENCY` (no `SMTP_*` env configured).

## Production Env Checklist

Set `EMAIL_OTP_ENABLED=true`, `SMTP_HOST`, `SMTP_PORT` (`587` or `465`), `SMTP_SECURE`, `SMTP_STARTTLS`, `SMTP_REQUIRE_TLS=true`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_TIMEOUT_MS=10000`. Verify safely with `node tools/check_env_config.mjs`.
