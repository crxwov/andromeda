# PHASE 11 — AI JSON Schema Validation & Retry Safety

Module: `server/aiClient.ts`.

## Hardening Applied (`P11-05`)

- `MAX_SCHEMA_DEPTH = 12` prevents stack overflow / DoS on deeply nested objects or schemas.
- `Object.hasOwn()` replaces `k in obj`, blocking prototype-property spoofing (`toString`, `constructor`, etc.).
- Added `minLength`, `maxLength`, `minimum`, `maximum`, finite-number check, and `additionalProperties: false`.
- Raised array validation cap from `50` to `MAX_ARRAY_VALIDATE_ITEMS = 500` and validated all items up to that bound (catches invalid element at index `55` cleanly).
- Preserved `nullable: true`, `integer`, and canonical error code `AI_INVALID_JSON`.

## Retry Safety Verified

- OpenAI-compatible retries (max 2) apply ONLY to HTTP `429`/`502`/`503`/`504` and transient non-timeout network errors.
- `400`, `401`, `403`, `TimeoutError`, `AbortError`, `AI_INVALID_JSON`, `AI_EMPTY_RESPONSE`, and `AI_CONTEXT_TOO_LARGE` NEVER retry.
- Post-reply transactional persistence (`userMsg + assistantMsg + idempotency_keys`) prevents duplicate messages; frontend `loadEpochRef` discards stale responses after profile switch or logout.
- Live Gemini / OpenAI calls remain `BLOCKED_BY_EXTERNAL_DEPENDENCY`.
