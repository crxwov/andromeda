# Phase 12 — Release Candidate Checklist & Notes

- **Candidate Build ID**: `deep-profile-2.0.0-rc1` (local reproducible build; NOT published, NOT pushed, NOT externally certified)
- **Git Branch / HEAD**: `main` @ `753753a` (`101` local entries preserved)
- **DB Migration State**: `phaseA_v5`, `universe_v1`, `core_v1`, `core_v2`, `ecosystem_v20`, `phase10_hardening` (`93` tables)
- **Source Backup**: `server/backups/source-pre-phase12.tar.gz` (`3045490` bytes, `379` files, SHA-256 `f78c891f0daa435eccf409d6cc10b094f86b010de609f39c3df4238fd4b94b81`)
- **DB Backup**: `server/backups/deep-profile-pre-phase12.sqlite` (`1118208` bytes, SHA-256 `abfe562251c7751d910a34be3cdb2bf19782f722bd5c8ab4d0d11bcaba07c35c`)

## Quality Gates
- **GATE A — Preservation**: PASS (source archive + DB backup verified, 5 profiles preserved).
- **GATE B — Core Functionality**: PASS (`DUO`, `CARE`, `Deep Agent`, Data Lifecycle verified).
- **GATE C — Privacy & Security**: PASS (cross-account/role/expiry/replay/tamper/prod-mode blocked, `0` npm audit vulns).
- **GATE D — Integration**: PASS (all 7 journeys verified in `INTEGRATION_MATRIX.md`).
- **GATE E — Frontend**: PASS (`DEF-P11-01..04` all CLOSED, 0 console/network errors, 4 viewports verified).
- **GATE F — Regression**: PASS (`31/31 PASS`, legacy `/api` + `/v1` + `/v2` coexistence verified).
- **GATE G — Release Candidate**: PASS (local RC ready; public production **BLOCKED** pending external KMS/TLS/SMTP/FCM/off-host backup/audit/pentest/`<18` review).
