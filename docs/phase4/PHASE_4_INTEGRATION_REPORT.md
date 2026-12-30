# PHASE 4 — External Integration Report

Date: 2026-12-30

**Strict honesty rule**: Local HTTP stubs and unit checks are explicitly marked `SIMULATED`, never claimed as live third-party provider verification.

## 1. AI Provider Integration (`server/aiClient.ts`, `server/aiServices.ts`)

| Scenario | Classification | Observed Result |
| --- | --- | --- |
| SSRF guard on `http://127.0.0.1` in prod mode | VERIFIED | `400` rejected cleanly |
| `401` Invalid API key | SIMULATED (local HTTP stub, dev mode) | `401 AI_AUTH_ERROR`, zero secret leak |
| `429` Rate limit | SIMULATED (local HTTP stub, dev mode) | `429 AI_RATE_LIMIT` |
| `500` Internal provider error | SIMULATED (local HTTP stub, dev mode) | `502 AI_PROVIDER_ERROR`, upstream 5xx body redacted (Phase 4 fix) |
| Malformed JSON body (`{broken-json`) | SIMULATED (local HTTP stub, dev mode) | `502 AI_INVALID_JSON` (Phase 4 fix; previously leaked raw `SyntaxError` as `500`) |
| Valid JSON missing required `replyText` | SIMULATED (local HTTP stub, dev mode) | `502 AI_INVALID_JSON` (Phase 4 fix) |
| Empty completion content | SIMULATED (local HTTP stub, dev mode) | `502 AI_EMPTY_RESPONSE` |
| Dropped TCP connection | SIMULATED (local HTTP stub, dev mode) | `504 AI_UNREACHABLE` |
| Valid JSON response (`replyText` + `evidenceBasis`) | SIMULATED (local HTTP stub, dev mode) | `200`, persisted `assistantMsg.content` |
| Huge 100k-char user input | SIMULATED (local HTTP stub, dev mode) | Handled cleanly (`200`, no crash) |
| Consent revoked mid-flight | SIMULATED (local HTTP stub, dev mode) | `403 CONSENT_EPOCH_STALE`, late reply discarded |
| Request after consent revocation | VERIFIED | `403 CONSENT_REQUIRED` |
| Real external LLM call (Gemini / OpenAI API) | NOT VERIFIED | No live API credentials configured locally |

## 2. Push Notifications & Telegram (`server/pushService.ts`, `server/telegramBot.ts`)

| Scenario | Classification | Observed Result |
| --- | --- | --- |
| Neutral payload text & branding | VERIFIED | `ANDROMEDA · Напоминание` (zero diary data) |
| Overlapping 30s scheduler tick race | VERIFIED (code + static check) | Protected by `tickInFlight` guard (Phase 4 fix) |
| Telegram link code rotation atomicity | VERIFIED (code + static check) | Wrapped in `runInSqliteTx` (Phase 4 fix) |
| Live Web Push (VAPID/FCM/APNs) delivery | NOT VERIFIED | No real push endpoints / production credentials locally |
| Live Telegram Bot API polling & delivery | NOT VERIFIED | No bot token configured locally |
| Live SMTP / Email delivery | NOT VERIFIED | No SMTP credentials configured locally |

## 3. Offline Sync (`src/utils/v2Api.ts`, `server/modules/agentAndPlatform.ts`)

| Scenario | Classification | Observed Result |
| --- | --- | --- |
| Duplicate `clientOpId` replay | VERIFIED | `200 { idempotentReplay: true }` |
| Stale `baseVersion` conflict | VERIFIED | `409 conflict` (no silent overwrite) |
| Deleted target (`entityId` missing on server) | VERIFIED | `409 conflict` (Phase 4 fix) |
| Cross-user `entityId` mutation attempt | VERIFIED | `409 conflict`, zero leak, zero mutation |
| Client `401` halt & `409` typed error check | VERIFIED (static + unit) | Checks `ApiClientError.status`, halts loop preserving remaining drafts |
| Multi-device real-world offline reconnect | PARTIALLY VERIFIED | Backend queue verified; physical device reconnect loop not tested |

## 4. Production Read-Only Probe

- Target: `https://yayca.duckdns.org/` (read-only HEAD + `GET /api/health`)
- `Last-Modified`: `Tue, 29 Dec 2026 08:18:51 GMT` (UNCHANGED)
- `schemaVersion`: `data_hygiene_v1`
- `encryptionEnabled`: `true`
- `minorsCareEnabled`: `false`
- Deployment: **NOT PERFORMED** (strictly forbidden pending owner approval).
