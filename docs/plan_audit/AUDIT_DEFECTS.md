# AUDIT_DEFECTS — DEEP PROFILE 2.0 (PROMPT 01 Findings)

| ID | Severity | Area | Finding | Planned Fix (PROMPT 02) |
| --- | --- | --- | --- | --- |
| DEF-P01-01 | P2 | DB Schema | `48` newer v1/v2 tables omit explicit SQL `FOREIGN KEY` constraints (app-level wipe/delete used) | Document invariant + verify no orphan rows created during wipe/delete |
| DEF-P01-02 | P1 | Express Routing | Need to verify unknown `/api/*`, `/v1/*`, `/v2/*` paths return JSON `404`, NOT `index.html` (`200`) | Inspect `server/index.ts:1162` & add JSON 404 handler + test |
| DEF-P01-03 | P2 | Security Ops | Local `.encryption.key` used without KMS/Vault (manual rotation supported via `DEEP_PROFILE_PREVIOUS_KEYS`) | External production blocker |
| DEF-P01-04 | P2 | Multimodal | Video, OCR, and ASR pipelines not implemented | Document honestly (external dependency) |
| DEF-P01-05 | P2 | Legacy UI | `AssistantView.tsx` still targets `/api/assistant/*`; `RelationshipsView` defaults legacy `bridge` tab | Preserve compatibility; verify regression |
| DEF-P01-06 | P1 | v2 Data Lifecycle | Several v2 modules (`scenarios`, `dreams`, `experiments`, `simulations`, `narratives`, `creative`, `research`, `anticipations`) lack `DELETE /:id` endpoints for user-controlled erasure | Add owner-scoped `DELETE /:id` routes + tests in PROMPT 02 |
