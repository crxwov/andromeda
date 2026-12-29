# AUDIT_DATABASE_REPORT — DEEP PROFILE 2.0

- **Path**: `server/data/deep-profile.sqlite`
- **Tables**: `93` (excluding internal `sqlite_*`)
- **Indexes**: `50`
- **Tables with explicit SQL Foreign Keys**: `45` (`48` newer tables rely on transactional app cleanup in `wipeProfileData` and `PairDeletionWorker` — logged as `DEF-P01-01`).
- **PRAGMA integrity_check**: `ok`
- **PRAGMA foreign_key_check**: `0` errors
- **Migrations**: `phaseA_v5`, `universe_v1`, `core_v1`, `core_v2`, `ecosystem_v20`, `phase10_hardening`.
- **Non-empty tables**: `audit_logs (1)`, `migration_history (6)`, `profiles (5)`, `server_settings (3)`, `universe_edges (32)`, `universe_nodes (33)`, `universe_preferences (1)`.
- **Preserved Profiles**: `care-adult-default`, `care-demo-child`, `care-demo-teen`, `clinical-sandbox`, `personal-default`.
