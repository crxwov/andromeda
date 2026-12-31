# PHASE 11 — FCM HTTP v1 Security Review

Module: `server/modules/fcmAdapter.ts`.

## Lifecycle Verified

1. **Credentials**: Requires `FCM_PROJECT_ID` (`/^[a-z0-9-]+$/i`), `FCM_CLIENT_EMAIL` (valid email), and PKCS#8/RSA PEM parsed via `crypto.createPrivateKey()`. Corrupt PEM throws immediately before signing.
2. **JWT**: `RS256`, `scope = https://www.googleapis.com/auth/firebase.messaging`, `aud = tokenUrl`, `exp = iat + 3600` (capped).
3. **Endpoints / SSRF**: `isSafeEndpoint()` enforces HTTPS outside loopback (`localhost`/`127.0.0.1`/`::1`) and rejects embedded URL credentials (`user:pass@host`).
4. **OAuth2 Cache & Single-Flight**: `inFlightTokenFetches` deduplicates concurrent cold-cache exchanges (10 parallel sends -> exactly 1 OAuth call); cache respects `-60 s` margin.
5. **Error Handling & Retry**:
   - `401` mid-flight: clears cache, executes **1** refreshed token retry.
   - `429` / `503`: executes **1** retry (150 ms backoff).
   - `403`: permanent failure, **0** retries.
   - `404` / `UNREGISTERED`: returns `unregistered` so caller deletes stale token.
   - `INVALID_ARGUMENT` (HTTP `400`): returns `failed` (does **NOT** delete valid device tokens on payload bugs).
6. **Privacy & Logging**: Android payload sets `visibility: 'private'` with strictly neutral title/body/url/tag. Zero private keys, OAuth tokens, or raw FCM tokens appear in errors or logs.
7. **Status**: `SIMULATED` (all unit/mock checks pass). Live delivery `BLOCKED_BY_EXTERNAL_DEPENDENCY` (`FCM_*` + `google-services.json`).
