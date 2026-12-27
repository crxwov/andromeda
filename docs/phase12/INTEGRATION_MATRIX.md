# Phase 12 — Cross-Module Integration Matrix

| Journey | Preconditions & Accounts | Verified Behavior | Evidence | Result |
| --- | --- | --- | --- | --- |
| 1. SOLO -> Digital Twin -> Knowledge -> Astrocortex | Owner A | AI hypothesis downgraded, revision history stored, hard delete removes `dt_revisions`, Universe node indexed in `/v2/knowledge/search` | `phase10_acceptance.test.mjs`, `phase12_rc.test.mjs` | VERIFIED |
| 2. Memory -> AI Core -> Insights | Owner A | Unconsented memory (`aiProcessingConsent=0`) returns `assembledFragmentsCount=0`; soft-delete excluded from Knowledge Engine | `phase12_rc.test.mjs`, `v20_ecosystem.test.mjs` | VERIFIED |
| 3. SOLO -> DUO -> BRIDGE | Owner A, Bob B, Outsider C | Private data isolated, preview locked before partner consent, edit resets approval, termination blocks B (`404`), safety boundary halts reconciliation | `security.test.mjs`, `phase10_acceptance.test.mjs`, `phase11_validation.test.mjs` | VERIFIED |
| 4. CARE -> BRIDGE -> Personal | Client A/B, Spec A/B, `care_admin`, `<18` | Delegated Spec A allowed on Client A only; Spec B / `care_admin` / `<18` / expired / revoked delegation blocked (`403`) | `phase11_validation.test.mjs`, `phase12_rc.test.mjs` | VERIFIED |
| 5. Deep Agent -> Approval -> Execution | Owner A, User B | One-time `approvalId` + `payloadSha256`; race `[200,409,409]`; tamper/target/action/expiry/cancel/replay all rejected; UI displays action, target, scope & reversibility | `phase11_validation.test.mjs`, `01_agent_subtabs_fixed_1366x768.png` | VERIFIED |
| 6. Multiverse -> Time Machine -> Universe | Owner A | Hypothetical branches separated from real history, rendered as amber trajectories inside 3D WebGL2 `Universe3DCanvas` across 4 viewports | `v20_ecosystem.test.mjs`, `artifacts/phase12/browser/universe_rc_*.png` | VERIFIED |
| 7. Offline -> Local Data -> Server Sync | Owner A + restart | Local draft survives Chrome `Page.reload`, server queue survives process crash/restart, duplicate replay returns `idempotentReplay: true`, stale conflict returns `409` | `phase12_rc.test.mjs`, `cdp_rc_qa.mjs` (`offlineDraftSurvivedReload: true`) | VERIFIED |
