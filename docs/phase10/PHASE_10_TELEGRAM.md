# PHASE 10 — Telegram Bot Integration

Module: `server/telegramBot.ts`, route `server/index.ts` (`/api/settings/telegram`, `/api/telegram/*`).

## Changes Made in Phase 10

- Added bounded HTTP `429` `retry_after` sleep (`2–15 s`) in `pollLoop()` instead of tight looping.
- Added bounded `update_id` deduplication ring (`rememberUpdateId`, max 256 IDs) preventing duplicate update execution across re-deliveries.
- Added `authRateLimit` to `POST /api/settings/telegram`.
- Retained Phase 9 hardening: `tgCall()` checks `!res.ok`/`!data.ok`, HTTP `403` unlinks stale `telegram_links` (`TG_UNLINKED_BLOCKED`), HTTP `401` stops `pollLoop()` cleanly, per-update `try/catch` isolates failures, transactional `/link` code consume + upsert, `ANDROMEDA` neutral messages only.

## Verification Status

- Code & security invariants: `IMPLEMENTED` / `INTEGRATED` / `VERIFIED` (`tests/phase10_external_integrations.test.mjs`).
- Live Bot API call: `BLOCKED_BY_EXTERNAL_DEPENDENCY` (`TELEGRAM_BOT_TOKEN` is missing in environment; no bot created).

## Manual Smoke Check When Token Is Ready

1. Configure `TELEGRAM_BOT_TOKEN` in owner settings or `.env`.
2. Call `/api/telegram/link-code`, send `/link <CODE>` from a test Telegram account.
3. Verify neutral reminder delivery (no diary text).
4. Call `DELETE /api/telegram/link` or block the bot -> confirm reminders stop and link is removed.
