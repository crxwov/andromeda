# PHASE 11 — API Security Verification

Endpoints reviewed:
- `GET /api/push/devices`, `POST /api/push/devices`, `DELETE /api/push/devices/:id`
- `POST /api/push/test`
- `POST /api/settings/telegram`
- `/v1/auth/otp/*`
- AI-backed `/api/assistant/conversations/:id/messages`, `/api/universe/proposals/generate`

## Controls Verified

- **Auth & Rate Limiting**: `authRateLimit` enforced on `POST /api/push/devices`, `POST /api/settings/telegram`, `/api/auth/disable`, `/api/settings/server-ai`, and OTP routes.
- **Consent Gate**: `POST /api/push/devices` requires `proactive_checkin` (`403 CONSENT_REQUIRED`); revoking immediately suppresses `POST /api/push/test` and cancels queued `notification_outbox` items.
- **IDOR & Cross-Profile Isolation**: Device queries parameterized and scoped to `profile_id`; cross-profile `DELETE` returns `404`.
- **Masking & Encryption**: Raw tokens never stored in plaintext or returned by `GET /api/push/devices`.
- **ENV 5-State Diagnostics**: `tools/check_env_config.mjs` distinguishes `missing`, `configured`, `invalid`, `unsafe`, and `not_applicable` without printing secret values.
- **Git History Secret Scan**: `0` leaked API keys, tokens, or PEM private keys across entire Git history.
- **Dependencies**: `npm audit --omit=dev` = **`0` vulnerabilities**; full `npm audit` = `1` transitive **dev-only** `low` advisory (`glob` `9.2.0 - 15.0.13`, `GHSA-w4g8-mp59-hhc3`, `fixAvailable: true`). Left `package-lock.json` untouched in Phase 11 to avoid unnecessary lockfile churn across stacked PRs.
