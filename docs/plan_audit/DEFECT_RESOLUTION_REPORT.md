# DEFECT_RESOLUTION_REPORT — DEEP PROFILE 2.0 (PROMPT 02)

Date: 2026-12-24

## Dependency Map & Priority Resolution

| ID | Severity | Subsystem | Root Cause | Resolution | Verification | Status |
| --- | --- | --- | --- | --- | --- | --- |
| DEF-P01-02 | P1 | Express Routing (`server/index.ts`) | SPA fallback `app.get('*')` intercepted unknown `/api/*`, `/v1/*`, `/v2/*` paths and returned `index.html` (`200`). | Added `app.all(['/api/*', '/v1/*', '/v2/*'], ...)` JSON `404 ROUTE_NOT_FOUND` handler ahead of SPA fallback (`server/index.ts:1158-1163`). | `tests/p02_defects.test.mjs` PASS + live HTTP smoke test against `127.0.0.1:3005`. | FIXED |
| DEF-P01-06 | P1 | v2 Data Lifecycle (`timeAndFutures.ts`, `developmentLab.ts`, `creativeResearchSocial.ts`) | Eight v2 CRUD routers (`scenarios`, `anticipations`, `dreams`, `experiments`, `simulations`, `narratives`, `creative`, `research`) lacked owner-scoped `DELETE /:id` routes. | Added owner-scoped `DELETE /:id` handlers returning `404` when missing or owned by another profile. | `tests/p02_defects.test.mjs` PASS + full `npm test` `34/34 PASS`. | FIXED |
| DEF-P01-01 | P2 | DB Schema & Profile Wipe (`server/db.ts`) | `48` newer v1/v2 tables omit explicit SQL `FOREIGN KEY` constraints; `wipeProfileData` also missed `v2_duo_initiatives`, `v2_care_cases`, and `v1_pair_invites` cleanup. | Added owner-scoped deletions for `v2_duo_initiatives` (`proposer_profile_id`), `v2_care_cases` (`ward_profile_id`), and `v1_pair_invites` (`creator_profile_id`) without touching partner independent DUO history. Did not destructively recreate live tables. | `server/db.ts` updated; regression check follows. | FIXED (APP-LEVEL) |
| DEF-P01-03 | P2 | Security Ops (`server/crypto.ts`) | Local `.encryption.key` used without external KMS/Vault. | Rotation fallback (`DEEP_PROFILE_PREVIOUS_KEYS`), `rotateCiphertext()`, and `getEncryptionKeyStatus()` already implemented without key leakage. External KMS/Vault provisioning remains an infrastructure blocker. | Verified in `tests/goal_hardening.test.mjs`. | BLOCKED (EXTERNAL KMS) |
| DEF-P01-04 | P2 | Multimodal Pipelines | Video processing, OCR, and ASR transcription require external binaries/APIs not present in host environment. | Honest capability boundary preserved; safe JPEG/PNG/WebP/PDF/TXT/MP3/WAV/WebM encrypted upload (`<=10 MB`, magic-byte check, image metadata strip) remains active. | Verified in `tests/goal_hardening.test.mjs`. | BLOCKED (EXTERNAL DEPS) |
| DEF-P01-05 | P2 | Legacy UI Compatibility | `AssistantView.tsx` calls legacy `/api/assistant/*`; `RelationshipsView.tsx` keeps legacy `bridge` tab alongside `DuoV1WorkspacePanel`. | Preserved compatibility; no broken routes or data loss. Migration optional in later UX consolidation. | `npm test` `34/34` + `vite build` exit `0`. | DOCUMENTED |
| DEF-P11-01..04 | P1-P3 | Deep Agent / Ecosystem UI / Universe HUD | Previously tracked in `docs/phase12/DEFECT_REGISTER.md`. | Re-confirmed closed (cancelled agent task returns `409 TASK_NOT_EXECUTABLE`, `.eco-subtabs`, HUD safe-area). | `tests/phase11_validation.test.mjs`, `tests/phase12_rc.test.mjs`. | CLOSED |

## Regression Summary
- `tsc --noEmit`: exit `0`
- `vite build`: exit `0` (`1.62s`)
- `npm test`: `34/34 PASS` (`3783.95 ms`)
- Live server health & JSON 404 smoke test: executed on `http://127.0.0.1:3005`.
- Existing 5 profiles, 9 backups, and `CARE_MINORS_ENABLED=false` preserved.
