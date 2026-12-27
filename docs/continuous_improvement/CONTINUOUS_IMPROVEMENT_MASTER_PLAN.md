# CONTINUOUS_IMPROVEMENT_MASTER_PLAN — DEEP PROFILE 2.0

Baseline: Local RC2 (`deep-profile-pre-ci-v1.sqlite`, SHA-256 `abfe562251c7751d910a34be3cdb2bf19782f722bd5c8ab4d0d11bcaba07c35c`, `93` tables, `5` profiles; `source-pre-ci-v1.tar.gz`, SHA-256 `7564e23e8e0ee3116e1b480646738576b2f337b8aee491ef1598cfb0c39e31ba`).

## Cycle 1 Priorities (Real Source Audit Findings)
| ID | Priority | Scope | Target Files | Goal |
| --- | --- | --- | --- | --- |
| DEF-CI-01 | P1 | Global Resilience & Offline UI | `src/components/ErrorBoundary.tsx`, `src/App.tsx` | Catch render/chunk crashes safely + show live `navigator.onLine` status banner |
| DEF-CI-02 | P1 | Offline Conflict Detection | `server/modules/agentAndPlatform.ts` | Add optimistic version conflict checks for `universe_node` and `digital_twin` + `DELETE /v2/offline/queue/:id` |
| DEF-CI-03 | P1 | ASTROCORTEX Reduced Motion | `src/components/Universe3DCanvas.tsx` | Honor `prefers-reduced-motion: reduce` and `dataset.uiMotion === 'reduced'` in 3D render loop |
| DEF-CI-04 | P1 | DEEP CARE & DUO/BRIDGE Parity | `server/modules/duoCareBridgeV2.ts`, `src/components/ecosystem/BridgeCareDuoV2Panels.tsx` | Add `PATCH/DELETE /v2/care/cases/:id` (optimistic version + ward AI-draft redaction); wire UI for DUO agreement termination, BRIDGE 6 directions, CARE case status/close/delete, and inline errors |
| DEF-CI-05 | P2 | Deep Agent Recovery & Hygiene | `server/modules/agentAndPlatform.ts` | Startup `recoverInterruptedAgentTasks()`, `DELETE /v2/agent/tasks/:id`, `DELETE /v2/extensions/:id` |
| DEF-CI-06 | P2 | AI Core Epistemic Typing | `server/aiOrchestrator.ts` | Canonical `EPISTEMIC_TYPES` (`FACT`..`PREDICTION`), `buildHypothesisPassport()`, per-profile hourly request guard |
| DEF-CI-08 | P2 | v2 CRUD Symmetry | `server/modules/creativeResearchSocial.ts`, `server/modules/developmentLab.ts` | Add `PATCH /:id` on `research` and `social` routers |
| DEF-CI-07 | P3 | Verification & Evidence | `tests/ci_maturation.test.mjs`, Chrome CDP QA | Automated API/security/recovery tests + live browser check of ErrorBoundary/offline/reduced-motion/panels |

## Preserved External Blockers (Not Faked)
- Live LLM provider key & live intelligence evaluation (`PROMPT 14`)
- Production hosting, TLS/DNS, KMS/Vault, off-site backups, SMTP/OTP, FCM push (`PROMPT 15`)
- Real closed-beta human cohort (`PROMPT 18`)
- Third-party pentest, legal docs sign-off, `CARE_MINORS_ENABLED=false` certification (`PROMPT 20`)
- Video/OCR/ASR pipelines (`DEF-P01-04`)
