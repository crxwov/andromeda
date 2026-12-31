# PHASE 11 — Database Integrity & Migrations

## Additive Tables Preserving `schemaVersion = guide_state_v2`

- `device_push_tokens` (Phase 10, hardened Phase 11): encrypted `token_enc` (`enc:v1:...`), `UNIQUE(profile_id, token_hmac)`, `ON DELETE CASCADE` to `profiles(id)`, registered in `server/dataRegistry.ts` as `personal`.
- `telegram_processed_updates` (Phase 11): `update_id INTEGER PRIMARY KEY`, `status IN ('processing', 'done')`, `processed_at`, indexed by `idx_tg_processed_at`, registered in `server/dataRegistry.ts` as `excluded` (never exported, never wiped by profile delete; TTL 7d / 5,000-row cap).

## Verification Results

- `PRAGMA integrity_check`: `ok` (live test DB & `VACUUM INTO` restored backup).
- `PRAGMA foreign_key_check`: `0` violations.
- All tables registered in `DATA_TABLE_REGISTRY` (verified by `stage2_security_data.test.mjs`).
- Restart recovery: `telegram_processed_updates` persisted intact across full server stop/start.
- Production DB: **UNTOUCHED**.
