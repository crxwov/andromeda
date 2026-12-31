# PHASE 11 — Device Push Token Security

Table: `device_push_tokens` (additive `CREATE TABLE IF NOT EXISTS`, registered in `server/dataRegistry.ts`; `schemaVersion` remains `guide_state_v2`).
Routes: `GET /api/push/devices`, `POST /api/push/devices`, `DELETE /api/push/devices/:id`.

## Hardening & Verifications

- **Concurrent Upsert Fix (`P11-02`)**: `saveDevicePushToken()` executes atomically inside `runInSqliteTx` with `ON CONFLICT(profile_id, token_hmac) DO UPDATE`. Tested with 6 parallel identical registrations -> all `201`, exactly `1` canonical row, `0` HTTP 500s.
- **Encryption at Rest**: Raw tokens are AES-256-GCM encrypted (`enc:v1:...`); verified directly in SQLite that no plaintext token is stored. Deduplication uses HMAC `blindIndex`.
- **Masking & Isolation**: `GET /api/push/devices` returns masked `xxxx...yyyy` only (never raw token). All queries are parameterized and scoped by `profile_id`; cross-profile `DELETE` returns `404` (verified in Phase 10 tests).
- **Wipe on Profile Delete**: Registered under `personal` category in `server/dataRegistry.ts` (metadata-only export rule, `DELETE WHERE profile_id = ?` on wipe).
- **Backup/Restore**: Verified in `tests/phase11_security_integration_hardening.test.mjs` (`PRAGMA integrity_check = ok`, `device_push_tokens` row preserved).
- **Status**: Automatically verified on isolated SQLite.
