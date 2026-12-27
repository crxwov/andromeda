# RELEASE_NOTES & OPS_GUIDE — DEEP PROFILE 2.0 RC2 (PROMPT 19/20)

## Release Status: `RELEASE BLOCKED` (Local RC2 Verified — Do NOT Deploy Publicly Yet)

### User Guide Summary
- **DEEP SOLO**: 18 personal psychological domains, Digital Twin (`17` revisable models, never auto-confirmed by AI), Memory 2.0 (encrypted text + safe JPEG/PNG/WebP/PDF/TXT/MP3/WAV/WebM uploads `<= 10 MB`), Knowledge Engine, Hypotheses (`7` canonical statuses), Time Machine, Scenarios/Dreams/Self Lab.
- **ASTROCORTEX (Universe)**: 15 star types, 3D WebGL + automatic 2D map & accessible list fallbacks, merge/move/archive/restore/delete, semantic edges with non-causal notice.
- **DEEP DUO**: Pair invite/confirm, isolated Private vs Shared Companion, 5-level disclosure, mutual agreements (editing resets partner consent), termination, end-pair revokes access without restoring old history on re-invite.
- **DEEP CARE**: Isolated adult clinical workspace (`CARE_MINORS_ENABLED=false`), `care_admin` denied clinical records, active unexpired `CareDelegation` required per specialist data type.
- **DEEP BRIDGE** (internal mechanism): Purpose-limited transfer contracts across 6 directions with exact content IDs and `consent_epoch` revocation.

### Legal Document Requirements (Draft Checklists — Legal Review Required)
- `PRIVACY_POLICY_REQUIREMENTS`: Data categories encrypted at rest, local storage disclosure, AI processing explicit opt-in, export/erasure mechanics, third-party LLM transfer notice once enabled, minors policy (`<18` disabled).
- `TERMS_REQUIREMENTS`: Non-medical/non-diagnostic disclaimer, crisis support guidance, acceptable use (zero abuse/coercion), user responsibility for exported copies outside the app.

### Backup, Recovery, Incident Response & Deployment Plan
- **Backup**: SQLite snapshot (`server/backups/deep-profile-pre-rc2.sqlite`, SHA-256 verified) + source backup; copy encrypted backups off-site before production.
- **Restore Drill**: Copy backup to target `DEEP_PROFILE_DB_PATH`, run `PRAGMA integrity_check` (`ok`), verify `foreign_key_check` (`0`), verify profile count, start server with matching `.encryption.key` / `DEEP_PROFILE_PREVIOUS_KEYS`.
- **Incident Response**: (1) Rotate/revoke compromised tokens & bump `consent_epoch`; (2) Isolate host/disable external routes; (3) Restore verified snapshot if integrity impacted; (4) Record metadata-only audit entry without sensitive plaintext.
- **Deployment Gate**: Do NOT execute public deployment until `PROMPT 14`, `15`, `18`, external pentest, legal sign-off, and explicit owner authorization are complete.
- **Post-Release Monitoring Plan (when authorized)**: First 24h (health/5xx/DB locks/auth errors every 15m), Days 1–7 (backup SHA-256 verification, latency p95, privacy feedback triage), Days 8–30 (capacity review, AI cost review, dependency audit).
