# AUDIT_MODULE_MATRIX — DEEP PROFILE 2.0

| Module | Status | Evidence / Gap |
| --- | --- | --- |
| SOLO (18 domains, Universe, Insights) | VERIFIED | `universe_v1`, `33` live nodes, CDP E2E + Light/Dark 4 viewports |
| DUO (`v1` + `v2` UI) | VERIFIED | Two/three-account E2E, edit invalidates approval, safety halt, termination |
| CARE (`v2` + RBAC + `<18` disabled) | VERIFIED | Client A/B, Spec A/B, `care_admin`, expire/revoke `403`, `CARE_MINORS_ENABLED=false` |
| BRIDGE (`v1` + `v2`) | VERIFIED | `create -> approve -> execute -> revoke`, `consentEpoch`, `v2_bridge_executions` |
| ASTROCORTEX & Universe 3D | VERIFIED | Real WebGL2 + Multiverse amber branch + `1k–50k` alg bench (no HW GPU 60 FPS test) |
| Digital Twin (`dt_dimensions` + `dt_revisions`) | VERIFIED | Browser create+reload, AI downgrade, expiry, revisions, hard delete |
| Knowledge Engine | VERIFIED | Unified search over `universe_nodes` + v2 entities, excludes soft-deleted memory |
| Memory 2.0 & Multimodal | PARTIAL | JPEG/PNG/WebP/PDF/TXT/MP3/WAV/WebM work; **no video, OCR, or ASR** |
| Deep Agent (`L0–L5`) | VERIFIED | One-time `approvalId`/`payloadSha256`, race `[200,409,409]`, cancel `409` |
| Time Machine / What-If / Multiverse | VERIFIED | Real separation, branching, compare, outcome review, 3D amber projection |
| Dreams / Self Lab / Simulator / Narrative / Creative / Research / Social / Anticipation | PARTIAL | CRUD + ethical/approval guards pass; check missing `DELETE` routes (`DEF-P01-07`) |
| Offline Sync | PARTIAL | Local drafts reload + server queue restart + `409` conflict; **no SW bg sync / offline AI** |
| Adaptive UI | VERIFIED | Persisted `/v2/ui-prefs` + startup load + CSS density/motion/contrast |
| AI Core (live LLM) | BLOCKED | Honest `401 AI_NOT_CONFIGURED` without provider API key |
| Email OTP / Push / KMS / TLS / Off-host backup | BLOCKED / MISSING | Local logic & workers exist; external infra absent |
