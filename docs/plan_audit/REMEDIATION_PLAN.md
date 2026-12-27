# REMEDIATION_PLAN — DEEP PROFILE 2.0 (PROMPT 11)

## Closed in This Mission
- `DEF-P01-02`: JSON `404 ROUTE_NOT_FOUND` for unknown `/api/*`, `/v1/*`, `/v2/*`.
- `DEF-P01-06`: Owner-scoped `DELETE /:id` added to all 8 missing v2 routers.
- `DEF-P01-01` (app-level): `wipeProfileData` extended to `v2_duo_initiatives`, `v2_care_cases`, `v1_pair_invites`.
- Digital Twin AI self-promotion blocked on `PATCH` as well as `POST`.
- `v1/hypotheses` gained `GET` and `DELETE` and integrates into `aggregateKnowledge`.
- Universe `merge` deduplicates edges and removes self-edge remnants.
- `v2/duo` added `DELETE /:pairId/initiatives/:id` (terminate mutually agreed / delete own draft).
- `v2/bridge` supports all 6 canonical directions (`SOLO->DUO`, `SOLO->CARE`, `DUO->CARE`, `CARE->SOLO`, `DUO->SOLO_LEGACY`, `SOLO/CARE->EXTERNAL`) and checks `consent_epoch` on `approve` as well as `execute`.
- `v2/agent` rejects `POST /approve` on `cancelled`/`completed` tasks (`409 TASK_NOT_APPROVABLE`).

## External Production Gates (Open / BLOCKED)
1. Provision external KMS/Vault & rotate off local `.encryption.key`.
2. Provision production TLS, reverse proxy, off-host encrypted backups & restore drill.
3. Configure live LLM provider + run prompt-injection red-team.
4. Configure SMTP/FCM push/email delivery if remote notifications are required.
5. Complete independent third-party penetration test & legal/clinical review before enabling `CARE_MINORS_ENABLED`.
