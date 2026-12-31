# PHASE 11 — SMTP Reliability & Retry Safety

Modules: `server/modules/smtpClient.ts`, `server/modules/emailOtp.ts`.

## Fix Applied (`P11-06`)

- Tracked `dataSent` boolean immediately before transmitting the `DATA` body + terminating `.`.
- `sendSmtpMail()` now retries ambiguous `SMTP_CONNECTION_CLOSED` **ONLY when `!dataSent`**, eliminating duplicate emails if a remote SMTP server accepts the message and drops the TCP connection before returning `250`. Explicit transient `421`/`450`/`451`/`452` refusals (server explicitly stated message was NOT accepted) still retry once.

## Verified Scenarios

- Mock TCP drop **after** `DATA`: `delivered: false`, `conns === 1` (no duplicate resend) — PASS (`tests/phase11_security_integration_hardening.test.mjs`).
- Transient `451`, `AUTH PLAIN`/`LOGIN`, `535` redaction, `550` no-retry, timeout, unreachable, CRLF rejection, non-loopback TLS block, concurrent OTP double-verify `[401, 403]`, `/revoke`, and TTL purge — all PASS across Phase 9–11 suites.
- Live SMTP inbox delivery remains `BLOCKED_BY_EXTERNAL_DEPENDENCY` (`SMTP_*` missing).
