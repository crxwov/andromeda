# DEFECT_REGISTER (Continuous Improvement Cycle 1)

| ID | Priority | Area | Description | Status |
| --- | --- | --- | --- | --- |
| DEF-CI-01 | P1 | Frontend Resilience | Missing React `ErrorBoundary` and global offline status indicator in `src/App.tsx` | FIXED & VERIFIED (`ErrorBoundary.tsx`, `App.tsx`, `vite build` exit `0`) |
| DEF-CI-02 | P1 | Offline Sync | Missing optimistic conflict checks for `universe_node` and `digital_twin` + missing `DELETE /v2/offline/queue/:id` | FIXED & VERIFIED (`ci_maturation.test.mjs`) |
| DEF-CI-03 | P1 | ASTROCORTEX A11y | `Universe3DCanvas.tsx` ignores `prefers-reduced-motion: reduce` / `dataset.uiMotion === 'reduced'` | FIXED & VERIFIED (`ci_cycle1_cdp.mjs`) |
| DEF-CI-04 | P1 | DEEP CARE / DUO / BRIDGE | Missing `PATCH/DELETE /v2/care/cases/:id` (version check + ward draft redaction); `BridgeCareDuoV2Panels.tsx` missing delete/terminate/6-direction UI & inline error handling | FIXED & VERIFIED (`ci_maturation.test.mjs`, `ci_cycle1_cdp.mjs`) |
| DEF-CI-05 | P2 | Deep Agent / Extensions | Missing startup recovery for interrupted tasks, `DELETE /v2/agent/tasks/:id`, `DELETE /v2/extensions/:id` | FIXED & VERIFIED (restart recovery tested in `ci_maturation.test.mjs`) |
| DEF-CI-06 | P2 | AI Core | Missing canonical `EPISTEMIC_TYPES` helper, `buildHypothesisPassport()`, and per-profile hourly request guard | FIXED & VERIFIED (`ci_maturation.test.mjs`; live LLM `BLOCKED`) |
| DEF-CI-08 | P2 | v2 CRUD Parity | Missing `PATCH /:id` on `researchLabRouter` and `socialIntelRouter` | FIXED & VERIFIED (`ci_maturation.test.mjs`) |
| DEF-P01-03 | P2 | Security Ops | Local `.encryption.key` without KMS/Vault | BLOCKED (external KMS) |
| DEF-P01-04 | P2 | Multimodal | Video, OCR, ASR missing | BLOCKED (external deps) |
| DEF-CI-09 | P2 | Test Infrastructure | Parallel `node --test` port collision (`7600 + rand*400`) across 10 suites | FIXED & VERIFIED (OS ephemeral `node:net` port allocation) |
| DEF-CI-10 | P2 | Ecosystem UI CRUD | Missing Delete/Cancel buttons across `CreativeResearch`, `Development`, `FuturesTime`, and `AgentPlatform` panels; Approve/Execute shown on cancelled tasks | FIXED & VERIFIED (`tsc`, `vite build`, `npm test`) |
| DEF-CI-11 | P1 | Offline Privacy | `localStorage` offline queue key wasn't scoped by `profileId` (cross-profile draft leak) | FIXED & VERIFIED (`dp_v2_offline_drafts:<profileId>`, `syncLocalOfflineDrafts` keeps conflicts locally) |
| DEF-CI-12 | P1 | Digital Twin Epistemic Integrity | `POST /v2/twin/dimensions` with `origin: 'ai'` and omitted `verificationStatus` defaulted to `USER_REPORTED` instead of `HYPOTHESIS` | FIXED & VERIFIED (`ci_c3_to_c8.test.mjs`) |
| DEF-CI-13 | P2 | Ecosystem Edit Workflows | Missing `PATCH` UI forms on `CreativeResearchPanel`, `DuoV2InitiativesPanel`, `CareV2CasesPanel` and missing `PATCH` routes on `simulations`/`narratives` | FIXED & VERIFIED (`ci_c3_to_c8.test.mjs`, `ci_c9_ux_cdp.mjs`) |
| DEF-CI-14 | P2 | Modularity | `server/modules/universe.ts` (`1559` LOC) extracted pure mappers to `universeMappers.ts` (-194 LOC) | FIXED & VERIFIED (`tsc=0`, `p04`, `ci_c3_to_c8`) |
| DEF-CI-15 | P2 | Pagination / Preview / Registry | Added Knowledge Engine pagination, Hypotheses expiry/status filter, Bridge `GET /:id/preview`, `getAiProviderRegistry()`, Agent `GET /tasks/:id` | FIXED & VERIFIED (`ci_c3_to_c8.test.mjs`) |
| DEF-CI-16 | P3 | Test Stability | Replaced fixed `900ms` restart sleep in `ci_maturation.test.mjs` with `/api/health` polling | FIXED & VERIFIED (`44/44 PASS`) |
