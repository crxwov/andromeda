# Phase 12 — Database Backup Manifest

- **Timestamp**: `2026-12-24T00:38+03:00`
- **Backup Path**: `server/backups/deep-profile-pre-phase12.sqlite`
- **Sidecar Checksum**: `server/backups/deep-profile-pre-phase12.sqlite.sha256`
- **Size**: `1118208` bytes
- **SHA-256**: `abfe562251c7751d910a34be3cdb2bf19782f722bd5c8ab4d0d11bcaba07c35c`
- **Isolated Restore Drill**: Restored into OS temp dir -> `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0 errors`, `tables = 93`, `profiles = 5` (`care-adult-default`, `care-demo-child`, `care-demo-teen`, `clinical-sandbox`, `personal-default`), `universe_nodes = 33`, `universe_edges = 32`, `voice_entries = 0`.
- **Migrations**: `phaseA_v5`, `universe_v1`, `core_v1`, `core_v2`, `ecosystem_v20`, `phase10_hardening`.
