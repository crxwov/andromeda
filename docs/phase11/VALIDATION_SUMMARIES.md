# Phase 11 — Deep Agent Security, DUO, CARE, Offline, Data Lifecycle, Integration & Regression Evidence

## Deep Agent Adversarial Validation (`AGENT_SECURITY_VALIDATION.md` summary)
Tested in `tests/phase11_validation.test.mjs` (`2/2 PASS`):
- Replay & Concurrent 3-way race: `[200, 409, 409]`, exactly **1** goal persisted in SQLite.
- Payload substitution (tampered `title` in SQLite post-approval): `403 APPROVAL_PAYLOAD_MISMATCH`.
- Target substitution (tampered `target_module`): `403`.
- Action substitution (tampered `action_type`): `403`.
- User substitution (User B executing User A task): `404`.
- Expired approval (`expires_at` past): `403 APPROVAL_EXPIRED`.
- Cancel invalidation (`DEF-P11-01` fix): `409 TASK_NOT_EXECUTABLE`.
- All 6 forbidden extension permissions (`bypass_consent`, `read_care_clinical`, `read_partner_private`, `unrestricted_shell`, `disable_safety_boundary`, `silent_gallery_scan`): `403 PRIVILEGE_ESCALATION_BLOCKED`.

## DUO Two-Account & Outsider Validation (`DUO_VALIDATION.md` summary)
- Private isolation, dual consent for `shared_scenario`, self-consent blocked (`409`), edit invalidates prior approval (`partnerConsented: false`), outsider C gets `404`, forged pair ID gets `404`, revoked/expired invite rejected, pair termination immediately blocks partner (`404`) while preserving `SOLO`.

## CARE Multi-Client & Multi-Role Validation (`CARE_VALIDATION.md` summary)
- Independent Client A & Client B adult CARE profiles, Specialist A (delegated ONLY to Client A), Specialist B (undelegated), `care_admin`, external user, and `<18` (`care-demo-teen`).
- Spec A creates case on Client A (`201`), denied Client B (`403`); Spec B denied Client A (`403`); `care_admin` denied clinical (`403`); external denied (`403`); `<18` denied (`403`). Delegation revocation (`DELETE /api/care/delegations/:id`) immediately blocks Spec A (`403`).

## Offline Recovery & Data Lifecycle (`OFFLINE_RECOVERY_VALIDATION.md` / `DATA_LIFECYCLE_VALIDATION.md` summary)
- Idempotent sync replay verified (`idempotentReplay: true`); stale `baseVersion < serverVersion` rejected with `409 conflict` (manual resolution required).
- Soft-delete of `v2_memory_items` immediately hides record from `Knowledge Engine` (`GET /v2/knowledge/search`) and media binary endpoint (`404`).
- `DELETE /api/data/wipe` clears disposable account records (`0` remaining) while leaving other accounts' records intact (`1` remaining).
- `BRIDGE 2.0` revoke bumps `consentEpoch`, appends `cancelled_by_revocation` audit entry, and explicitly notes external copies cannot be remotely erased.
- Honest limits: no background Service Worker sync, no offline LLM, no audio/video/OCR pipeline.
