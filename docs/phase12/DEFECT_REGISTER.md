# Phase 12 — Defect Register

| ID | Severity | Subsystem | Description | Fix & Verification | Status |
| --- | --- | --- | --- | --- | --- |
| DEF-P11-01 | HIGH | Deep Agent | Cancelled task previously executable via pre-issued `approvalId` | Re-verified in `tests/phase11_validation.test.mjs` (`409 TASK_NOT_EXECUTABLE`) | CLOSED |
| DEF-P11-02 | MEDIUM | EcosystemHubView UI | Unstyled inline inputs & missing page padding | Re-verified via `global.css` rules & CDP screenshots | CLOSED |
| DEF-P11-03 | LOW | AgentPlatformPanel UI | Sub-tab buttons stacked vertically full-width | Replaced wrapper with `.eco-subtabs` flex row (`global.css`, `AgentPlatformPanel.tsx`); visually confirmed horizontal single row in `artifacts/phase12/browser/01_agent_subtabs_fixed_1366x768.png` | CLOSED |
| DEF-P11-04 | LOW | Universe 3D HUD | Bottom stats pill slightly clipped on un-scrolled viewport | Adjusted `.universe-shell` to `block-size: calc(100dvh - 156px)` (mobile `auto`), `.universe-stage` `flex: 1 1 0`, safe-area `inset-block-end` (`universe.css`); visually confirmed unclipped inside `1366×768` (`745/768`), `1920×1080` (`1057/1080`), `768×1024` (`1001/1024`) | CLOSED |
