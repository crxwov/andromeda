# Phase 11 — Backup Manifest

- **Timestamp**: `2026-12-24T00:25+03:00`
- **Source DB**: `server/data/deep-profile.sqlite`
- **Backup Path**: `server/backups/deep-profile-pre-phase11.sqlite`
- **Sidecar Checksum**: `server/backups/deep-profile-pre-phase11.sqlite.sha256`
- **File Size**: `1118208` bytes
- **SHA-256**: `abfe562251c7751d910a34be3cdb2bf19782f722bd5c8ab4d0d11bcaba07c35c`
- **Isolated Restore Drill**: Restored to OS temp dir, opened read-only -> `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0 errors`, `tables = 93`, `profiles = 5`.
- **Migrations**: `phaseA_v5`, `universe_v1`, `core_v1`, `core_v2`, `ecosystem_v20`, `phase10_hardening`.
- **Record Counts**: `universe_nodes: 33`, `universe_edges: 32`, `assessment_answers: 0`, `goals: 0`, `voice_entries: 0`, `dt_dimensions: 0`, `v2_scenarios: 0`, `v2_agent_tasks: 0`, `v2_memory_items: 0`, `v2_care_cases: 0`, `v2_bridge_transfers: 0`.
- **Source Branch / HEAD**: `main` @ `753753a` (`97` uncommitted entries untouched).
