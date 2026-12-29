# Phase 11 — Master Plan

1. **11.1 Safety & Baseline**: Verified backup (`deep-profile-pre-phase11.sqlite`), Git inspection, DB checks, baseline `27/27`, control docs.
2. **11.2 Original 27 Tests Audit**: Individual audit in `TEST_COVERAGE_AUDIT.md`, noting real gaps (concurrency, payload tamper, approval expiry, CARE multi-client/multi-specialist, account deletion, real browser & 3D FPS).
3. **11.3–11.6 Deep Adversarial & Lifecycle Suite**: Implement `tests/phase11_validation.test.mjs` covering:
   - Deep Agent adversarial matrix (replay, payload substitution in SQLite, target substitution, action substitution, user substitution, expired approval, simultaneous concurrent execute race, extension privilege escalation).
   - DUO 2.0 full scenarios A–F (private isolation, controlled disclosure, approval invalidation, two-sided actions, termination revocation, forged pair ID, expired/revoked invite).
   - CARE multi-role / multi-client (Client A, Client B, Spec A delegated to A only, Spec B undelegated, `care_admin`, external user, delegation revocation, internal notes isolation, `<18` blocked).
   - Offline recovery & Data lifecycle (idempotent replay, interrupted retry, cross-session conflict, soft/hard delete across Memory/Media/Digital Twin/Revisions, consent revocation blocking downstream execution, disposable account deletion).
4. **11.7–11.8 Real Browser & 3D Universe QA**: Drive locally installed headless Chrome over raw CDP (`WebSocket` native in Node 26) at `390×844`, `768×1024`, `1366×768`, `1920×1080` against live app; capture real PNG screenshots in `artifacts/phase11/browser/`; verify console errors, network status, navigation, form interaction, `Universe3DCanvas` WebGL render + 2D fallback + resize.
5. **11.9–11.10 Defect Fix Loop, Regression & Security Audit**: Fix every real defect found, re-run full test suite + `tsc --noEmit` + `vite build`, verify DB integrity & profile preservation.
6. **11.11 Final Report**: Populate `docs/phase11/FINAL_REPORT.md` and companion reports honestly with exact evidence.
