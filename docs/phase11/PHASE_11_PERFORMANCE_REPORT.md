# PHASE 11 — Performance & Concurrency Checks

- **FCM Single-Flight OAuth2 Burst**: 10 concurrent cold-cache `sendFcmV1Message()` calls executed exactly **1** OAuth token exchange and **10** sends (`inFlightTokenFetches` deduplication verified).
- **Device Push Token Upsert Concurrency**: 6 parallel identical `POST /api/push/devices` calls returned `6/6` HTTP `201`, zero SQLite constraint `500` errors, resolving to `1` canonical row.
- **AI Schema Validator DoS Bounds**: Depth cap `12` and array validation cap `500` prevent stack overflow and unbounded CPU loops on adversarial inputs.
- **Telegram Dedup Retention**: Automatic pruning caps `telegram_processed_updates` at 7 days / 5,000 rows via indexed `idx_tg_processed_at`.
- **SMTP/AI/FCM Retry Caps**: Strictly bounded (`SMTP`: 1 retry before `DATA`; `FCM`: 1 `401` refresh + 1 `429`/`503`; `AI OpenAI`: max 2 transient retries) — zero infinite loops or hung timers.
- **Honesty Note**: Local single-host mock benchmarks only; no distributed cluster load testing executed.
