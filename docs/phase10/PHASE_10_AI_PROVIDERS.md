# PHASE 10 — AI Providers (Gemini & OpenAI-Compatible)

Modules: `server/aiClient.ts`, `server/aiServices.ts`, `server/aiOrchestrator.ts`.

## Changes Made in Phase 10

- Added `validateJsonAgainstSchema()` runtime validator (checks `type`, `integer`, `nullable`, `enum`, `required`, nested `properties`, array `items`) throwing canonical `502 AI_INVALID_JSON` (with clear schema-validation message) on malformed LLM output shapes for both Gemini and OpenAI-compatible paths.
- Added bounded transient HTTP retry (`maxRetries = 2`, backoff `150ms * attempt`) strictly for HTTP `429`, `502`, `503`, `504` and transient network failures. Never retries `400`, `401`, `403`, `TimeoutError`, or `AbortError`.
- Added explicit prompt size guard (`MAX_PROMPT_CHARS = 120_000` -> `413 AI_CONTEXT_TOO_LARGE`).
- Added injectable `fetchImpl` parameter on `generateStructuredJson()` for deterministic offline HTTP matrix testing.
- Preserved Phase 9 atomic message persistence (no duplicate `userMsg` on failure) and orphaned `v1_consent_grants` cleanup.

## Verified Matrix (`tests/phase10_external_integrations.test.mjs`)

- Valid JSON passing schema: `SIMULATED` PASS
- Empty response -> `502 AI_EMPTY_RESPONSE`: `SIMULATED` PASS
- Malformed JSON -> `502 AI_INVALID_JSON`: `SIMULATED` PASS
- Missing required field / wrong type -> `502 AI_INVALID_JSON` (schema message; `nullable: true` accepted): `SIMULATED` PASS
- `401` and `403` -> `401 AI_AUTH_ERROR`, 1 attempt (no retry), secret redacted: `SIMULATED` PASS
- `429` transient -> retried & succeeded on attempt 2: `SIMULATED` PASS
- `503` transient -> retried & succeeded on attempt 2: `SIMULATED` PASS
- `500` -> `502 AI_PROVIDER_ERROR`, `sk-*` secret redacted: `SIMULATED` PASS
- Timeout / Abort -> `504 AI_UNREACHABLE`: `SIMULATED` PASS
- Missing Gemini API key -> `401 AI_NOT_CONFIGURED`: `SIMULATED` PASS
- Oversized context (`>120k` chars) -> `413 AI_CONTEXT_TOO_LARGE`: `SIMULATED` PASS
- Live Gemini / OpenAI API calls: `BLOCKED_BY_EXTERNAL_DEPENDENCY` (neither `GEMINI_API_KEY` nor `OPENAI_API_KEY` is set in environment).
