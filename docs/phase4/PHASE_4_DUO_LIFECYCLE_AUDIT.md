# PHASE 4 — DUO Lifecycle Audit (SOLO -> DUO -> SOLO)

Date: 2026-12-30
Environment: Isolated temporary SQLite database, 3 independent accounts (User A, User B, User C).
Production untouched.

## 1. Verified Lifecycle Flow

| Stage | Scenario Tested | Result |
| --- | --- | --- |
| SOLO baseline | A, B, C hold separate profiles, goals, calendar events, Universe nodes, check-ins, and AI chats | VERIFIED |
| Invite creation | `POST /v1/pair-invites` issues SHA-256-hashed single-use token | VERIFIED (`201`) |
| Self-accept blocked | A attempts to accept own invite | VERIFIED (`422 SELF_INVITE`) |
| Concurrent accept race | B and C call `POST /v1/pair-invites/accept` in parallel with identical token | VERIFIED (exactly 1 succeeded `200`, loser rejected `409`) |
| Non-creator confirm blocked | Accepted partner tries to call `POST /v1/pair-invites/:id/confirm` | VERIFIED (`404`) |
| Double-confirm race | Creator fires two parallel confirm requests | VERIFIED (exactly 1 pair created `201`) |
| Outsider isolation | Third user C attempts to post thread on A+B pair | VERIFIED (`404`) |
| Private SOLO boundary | Checked `GET /v1/pairs/current` for partner; zero leakage of A's private goals, diary, or Universe notes | VERIFIED |
| No compatibility scoring | Codebase check confirms zero compatibility scores or relationship percentage metrics | VERIFIED |
| Concurrent terminate vs write | A calls `DELETE /v1/pairs/:id` concurrently with partner posting thread | VERIFIED (`term: 200`, `raceThr: 404`) |
| Post-termination access | Partner tries to post thread after termination | VERIFIED (`404`) |
| Cross-table cascade (Phase 4 fix) | `v2_duo_initiatives` marked `terminated` (`partner_consented = 0`); `v2_bridge_transfers` targeting `pair:<id>` marked `revoked` with `revoked_at` | VERIFIED in DB |
| SOLO preservation | Alice's SOLO goal and Universe nodes remain intact after pair termination | VERIFIED |
| Re-pairing A+B | New invite -> accept -> confirm creates a fresh pair ID (`201`); writes to old terminated pair ID remain rejected (`404`) | VERIFIED |

## 2. Phase 4 Hardening Applied

- `server/modules/apiV1.ts` (`terminatePairTx`): Explicitly terminates active/proposed `v2_duo_initiatives` and revokes active/approved `v2_bridge_transfers` scoped to `pair:${pairId}` inside the termination transaction alongside `v1_pairs`, `v1_pair_invites`, `notification_outbox`, `v1_moments`, `v1_consent_grants`, `pair_deletion_jobs`, and `bumpConsentEpoch`.

## 3. Remaining Verification Gaps

- Multi-device real-time race testing across two physical phones (Android + iOS) on unstable cellular networks: **NOT VERIFIED**.
- Live push delivery notification when a partner revokes consent or closes a pair: **NOT VERIFIED** (no production VAPID/FCM/SMTP credentials configured locally).
