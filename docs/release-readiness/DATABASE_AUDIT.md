# Database Audit (`node:sqlite`)

- **Engine:** `node:sqlite` (`WAL`, `synchronous = NORMAL`, `busy_timeout = 5000`, `foreign_keys = ON`).
- **Schema Registry:** **98 tables** classified in `server/dataRegistry.ts` (`DATA-01` schema invariant enforced in `tests/stage2_security_data.test.mjs`).
- **Encryption at Rest:** Sensitive payloads stored with `enc:v1:` AES-256-GCM prefix; validated at startup by `server/startupGuard.ts` before migrations run.

## Migration Safety Matrix
| Migration | Idempotent | Rollback Verified | Data Loss Risk | Status |
|---|---|---|---|---|
| `core_v1` | Yes | Yes (`v1_mission.test.mjs`) | Low | VERIFIED |
| `core_v2` | Yes | Yes (`v20_ecosystem.test.mjs` / core test) | Low | VERIFIED |
| `phaseA` | Yes | Yes (`unit.test.mjs`) | Low | VERIFIED |
| `universe_v1` | Yes | Yes (`universe.test.mjs`) | Low | VERIFIED |
| `ecosystem_v20` (20 tables) | Yes | Yes (synthetic baseline + canary in `v20_ecosystem.test.mjs`) | Low (additive) | VERIFIED |
| `phase10_hardening` (4 tables) | Yes | Yes (synthetic baseline + canary in `phase10_acceptance.test.mjs`) | Low (additive) | VERIFIED |
| `auth_session_hashing_v1` | Yes | Yes (`auth_session_hashing.test.mjs`) | Low | VERIFIED |
| `guide_state_v1` | Yes | Yes (`total_hardening.test.mjs`) | Low (additive, allowlist only) | VERIFIED |

## Data Isolation & Wipe Verification
- `wipeProfileDataInTx` clears personal data, own DUO rows (preserving partner rows), and `guide_state_sync` (`profile:<pid>`).
- `deleteAccountInTx` blocks deleting last owner while other members exist, revokes sessions/invites/consents, and deletes `guide_state_sync` (`account:<id>`).
- File unlink executes post-`COMMIT` via `pending_file_deletions`.
- Deletion replay ledger (`deletion_tombstones`) prevents restored backups from resurrecting wiped records.

## Limitations
- Production database on `yayca.duckdns.org` was **not** accessed or inspected (**BLOCKED**).
- Single-node SQLite suits current scale; multi-instance horizontal scaling would require migrating to PostgreSQL (ADR required before scaling).
