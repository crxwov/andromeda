# PHASE 8 — Database Integrity Report

Date: 2026-12-31
Database: Temporary isolated SQLite files only (production DB untouched).

## Verified Checks

- **Schema version**: `guide_state_v2` (deterministic `ORDER BY applied_at DESC, rowid DESC LIMIT 1`).
- **`PRAGMA integrity_check`**: `ok` across API CRUD DB and bulk 29k-row stress DB.
- **`PRAGMA foreign_key_check`**: `0` violations.
- **Transactional multi-table operations verified**:
  - `deleteGoal` clears `calendar_events.goal_id = NULL` inside `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`.
  - Universe hard-delete clears `universe_antinomies` refs and incident edges inside `runInSqliteTx`.
  - `terminatePairTx` revokes `v1_pairs`, `v1_pair_invites`, `notification_outbox`, `v1_moments`, `v1_consent_grants`, `v2_duo_initiatives`, `v2_bridge_transfers`, schedules deletion job, bumps consent epochs.
  - `DELETE /v2/agent/tasks/:id` deletes task + approvals atomically (`Phase 4`).
  - Owner registration (`server/auth.ts`) and Telegram link code rotation (`server/telegramBot.ts`) transactional (`Phase 4`).
  - `POST /v2/bridge/transfers/:id/execute` wrapped in `runInSqliteTx` with `AND status = 'approved'` (`Phase 8 P8-02`).
  - `issueEmailOtpChallenge` wrapped in `runInSqliteTx` (`Phase 8 P8-03`).
- **`VACUUM INTO` snapshot**: 56 ms on full 29k-row stress DB.
- **Encrypted-at-rest check**: API-written `v2_memory_items` row scanned in raw SQLite bytes -> `hasPlaintextMem: false`.
- **Encrypted backup/restore & deletion-journal replay**: Verified in PR #14 (`BACKUP_RESTORE_DRILL_PASS`, wrong key rejected without leak).
