# FINAL DATABASE REPORT — ANDROMEDA

Date: 2026-12-31
Engine: `node:sqlite` (`DatabaseSync`), SQLite WAL mode, `schemaVersion`: `guide_state_v2`.

## 1. Additive Performance Indexes Added

All created via `CREATE INDEX IF NOT EXISTS` (zero destructive migrations; deterministic `schemaVersion` preserved as `guide_state_v2`):
- `idx_calendar_events_profile_goal` on `calendar_events(profile_id, goal_id)`
- `idx_reports_profile_created` on `reports(profile_id, created_at DESC)`
- `idx_habit_cravings_profile_date` on `habit_cravings(profile_id, date DESC)`
- `idx_period_reviews_profile_created` on `period_reviews(profile_id, created_at DESC)`
- `idx_universe_nodes_prof_arch_updated` on `universe_nodes(profile_id, archived, updated_at DESC)`
- `idx_universe_nodes_prof_arch_kind` on `universe_nodes(profile_id, archived, node_kind)`
- `idx_v2_memory_prof_del_updated` on `v2_memory_items(profile_id, deleted_at, updated_at DESC)`
- `idx_otp_expires` on `email_otp_challenges(expires_at)`

## 2. Transaction Hardening Added

- `server/db.ts`: `withSavepoint()` wraps `saveFears()` (`DELETE` + `INSERT` loop) and `appendMessage()` (`INSERT` + `UPDATE ai_conversations.updated_at`).
- `server/index.ts`: `runInSqliteTx` wraps `POST /api/checkins` (checkin + calendar marker + alert) and post-reply assistant message persistence (`userMsg` + `assistantMsg` + `idempotency_keys`).
- `server/modules/emailOtp.ts`: `runInSqliteTx` wraps both `issueEmailOtpChallenge()` and `POST /v1/auth/otp/verify`.
- `server/telegramBot.ts`: `runInSqliteTx` wraps `/link` code consumption and `telegram_links` upsert.

## 3. Verified Integrity & Backup/Restore Lifecycle

Executed on isolated temp SQLite databases (`tests/final_product_engineering.test.mjs` and `phase_final_scale_and_e2e.mjs`):
- `PRAGMA integrity_check`: `ok` (both primary DB and `VACUUM INTO` restored backup).
- `PRAGMA foreign_key_check`: `0` violations.
- Restored backup row count matches source (`>= 2,700` encrypted `universe_nodes`).
- AES-256-GCM decryption verified with real key, fails closed (`null`) with wrong key and with flipped GCM auth-tag byte.
- Expired OTP cleanup helper `purgeExpiredEmailOtpChallenges()` runs cleanly on `/v1/auth/otp/request`.

## 4. Unused Tables & Schema Notes

- No dead tables detected across core, v1, v2, guide, or hygiene migrations (`pending_file_deletions` and `deletion_tombstones` actively used via `dataRegistry.ts`).
- Production database was **never** opened, modified, or backed up.
