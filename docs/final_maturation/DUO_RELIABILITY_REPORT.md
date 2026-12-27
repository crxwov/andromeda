# DUO_RELIABILITY_REPORT

- **Date**: `2026-12-24`
- **Test Suites**:
  - Real two-browser E2E: [duo_realworld_e2e.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/duo_realworld_e2e.test.mjs) (`artifacts/plan_audit/duo_e2e/`)
  - Reliability & session lifecycle: [duo_reliability.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/duo_reliability.test.mjs)

## Verified Scenarios

| Scenario | Evidence | Result |
| --- | --- | --- |
| Two isolated Chrome browser contexts (separate storage & tokens) | `duo_realworld_e2e.test.mjs` | PASS (`consoleErrors: [] / []`) |
| Invite -> accept -> simultaneous `confirm` race | `duo_realworld_e2e.test.mjs` | PASS (1 winner, 1 rejected) |
| Duplicate `Idempotency-Key` thread replay across Device 1 & Device 2 | `duo_reliability.test.mjs` | PASS (1 thread ID, `COUNT(*) = 1`) |
| Multi-device independent sessions (logout Device 1 leaves Device 2 active) | `duo_reliability.test.mjs` | PASS (`401` on Device 1, `200` on Device 2) |
| Re-authentication after session loss | `duo_reliability.test.mjs` | PASS (`200` restored) |
| Consent revocation blocks pending Bridge transfer execution | `duo_reliability.test.mjs` | PASS (`403` / `409`) |
| Expired session (`auth_sessions.expires_at` in past) | `duo_reliability.test.mjs` | PASS (`401`) |
| Server restart persistence (SQLite reload on fresh port) | `duo_reliability.test.mjs` | PASS (`200`, 1 thread, `integrity_check=ok`) |
| Long-idle partner B (no punitive status or failure) | `duo_reliability.test.mjs` | PASS (`pair.status === 'active'`) |
| Simultaneous replies & `confirm_reconciled` lost-update fix (`DEF-3A-04`) | `duo_realworld_e2e.test.mjs` | PASS (atomic `runInSqliteTx`) |
| Agreement edit resets `partnerConsented=false` | `duo_realworld_e2e.test.mjs` | PASS |
| Simultaneous terminate race preserves private SOLO memory & isolation | `duo_realworld_e2e.test.mjs` | PASS |

## Security Finding Uncovered (`DEF-HW-01`, P1 — Open)

- **Location**: [auth.ts](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/server/auth.ts#L240-L247)
- **Finding**: `createAuthSessionForAccount()` stores the raw 32-byte hex session `token` in `auth_sessions.token` rather than a SHA-256 hash (`token_hash`).
- **Impact**: If a backup or read-only copy of SQLite is exposed while sessions are active, raw bearer tokens could be replayed until expiry. Live DB currently has `0` active sessions (`SESSIONS=0`), so no live secret is exposed today.
- **Recommended Follow-Up**: Hash session tokens with `SHA-256` before DB insert and lookup (with safe migration/session-invalidation notice). Not altered in this validation pass to avoid unrequested schema/auth churn.

## Remaining Gaps

- Two physical mobile/desktop devices over real WAN/flaky cellular networks not tested.
- Live LLM-powered mediation (`operationalState: NOT_CONFIGURED`).
- Recall of content already viewed or copied outside the application is technically impossible and documented as a product limitation.
- Automated `duo_realworld_e2e.test.mjs` benefits from `--test-concurrency=1` when run alongside other headless Chrome suites to prevent CPU contention.
