# ANDROMEDA — Data Integrity Report

## 1. SQLite & Encryption Posture
- Engine: `node:sqlite` (`WAL`, `synchronous = NORMAL`, `busy_timeout = 5000`, `foreign_keys = ON`).
- Sensitive payloads encrypted with AES-256-GCM using `DEEP_PROFILE_ENCRYPTION_KEY` (unchanged; validated at boot by `server/startupGuard.ts` before migrations run).
- `npm audit --omit=dev`: **0 vulnerabilities**.

## 2. Additive Migration `guide_state_v1`
- File: `server/migrations/guideState.ts`.
- Executed atomically via `BEGIN IMMEDIATE ... COMMIT` with `ROLLBACK` on error.
- Idempotent (verified by running twice in `tests/total_hardening.test.mjs`).
- Rollback SQL verified to leave unrelated user tables intact.
- Strict allowlist prevents storing personal diary text, passwords, messages, or unknown keys in `guide_state_sync`.

## 3. Cross-Device Conflict Resolution
| Surface | Merge Rule | Data-Loss Protection |
|---|---|---|
| Life Rings & Bucket Notes (`src/utils/lifeRingsSync.ts`) | Tombstone-aware per-bucket union merge keyed by normalized note text | Concurrent 1-vs-1 edits from two devices keep **both** notes; local deletions record tombstones (`deletedNoteKeys`, capped 120/bucket) blocking stale server resurrection; explicit re-add clears tombstone; pending server ring `DELETE`s persist in `:deleted` and retry on reconnect; null/corrupted payloads never throw |
| `ANDROMEDA GUIDE` (`server/modules/guideSync.ts`, `src/utils/andromedaGuide.ts`) | Atomic `BEGIN IMMEDIATE` transaction; logical OR union for `hintsDismissed`, `milestonesCompleted`, `featuresVisited`; timestamp LWW for `status`, `tourStep`, `hintsEnabled` | New-device default state uses epoch zero (`1970-01-01T00:00:00.000Z`); `clientOpId` makes retries idempotent; parallel `PUT`s preserve both disjoint updates; `wipeProfileDataInTx` clears `profile:<pid>` and `deleteAccountInTx` clears `account:<id>` |
| DUO / BRIDGE (`server/modules/duoCareBridgeV2.ts`) | `consentEpoch` verified on `preview`, `approve`, and `execute` | Revoking consent immediately invalidates stale transfer contracts |

## 4. Remaining Data Gaps
- Full 3-way interactive diff UI for editing the same Life Ring note text differently offline on two devices simultaneously is not yet implemented (union merge preserves both variants so nothing is silently dropped).
- Server-side `guide_state_sync` tombstones are metadata-only (zero diary text) and are cleared on both `profile:<pid>` wipe and `account:<id>` deletion (verified in `tests/total_hardening.test.mjs`).
