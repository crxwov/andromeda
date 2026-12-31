# PHASE 11 — Telegram Reliability & Persistent Deduplication

Module: `server/telegramBot.ts`, table `telegram_processed_updates`.

## Fixes Applied (`P11-04`)

- Replaced volatile in-memory 256-entry ring buffer with persistent SQLite table `telegram_processed_updates(update_id INTEGER PRIMARY KEY, status TEXT CHECK (status IN ('processing', 'done')), processed_at TEXT NOT NULL)` with `idx_tg_processed_at`.
- Registered in `server/dataRegistry.ts` as `excluded` (never exported, never wiped by profile delete; `schemaVersion` preserved as `guide_state_v2`).
- Atomic lifecycle: `claimTelegramUpdate()` (`INSERT OR IGNORE` `'processing'`) -> process -> `completeTelegramUpdate()` (`'done'` + prune > 7 days or > 5,000 rows) OR `releaseTelegramUpdateClaim()` on unexpected throw so Telegram can redeliver transient failures.
- Persisted `updateOffset` in `server_settings` (`telegram_update_offset`) across restarts.
- Preserved `429 retry_after` bounded sleep (2–15 s), `401` poll stop, `403` stale-link unlink, transactional `/link`, and `authRateLimit` on `/api/settings/telegram`.

## Verification

- Verified `telegram_processed_updates` survives full server restart and `VACUUM INTO` backup/restore in `tests/phase11_security_integration_hardening.test.mjs`.
- Live Bot API remains `BLOCKED_BY_EXTERNAL_DEPENDENCY` (`TELEGRAM_BOT_TOKEN` missing).
