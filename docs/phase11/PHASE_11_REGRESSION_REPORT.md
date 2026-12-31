# PHASE 11 — Regression Verification Report

Date: 2026-12-31

## Two Consecutive Full Green Runs

| Command | Run | Result | Duration / Notes |
| --- | --- | --- | --- |
| `npm run build` (`vite build && tsc --noEmit`) | Final | `PASS` (`0`) | `2.13s`, `0` TS errors |
| `CARE_MINORS_ENABLED=false npm test` | **Run 1** | **`129 / 129 PASS`** | `fail 0`, `cancelled 0`, `skipped 0`, `44.36s` |
| `CARE_MINORS_ENABLED=false npm test` | **Run 2 (repeat)** | **`129 / 129 PASS`** | `fail 0`, `cancelled 0`, `skipped 0`, `45.28s` |
| `npm audit --omit=dev` | Final | `PASS` (`0`) | `found 0 vulnerabilities` |
| `npm audit` (incl. dev) | Final | `1 low` (dev-only) | `glob` `9.2.0 - 15.0.13`, `GHSA-w4g8-mp59-hhc3`, `fixAvailable: true` |
| `git diff --check` | Final | `PASS` (`0`) | `0` issues |
| `node tools/check_env_config.mjs` | Final | `PASS` (`0`) | 5-state tags only, `prod_unsafe_flags configured`, zero secret leakage |

## Regressions Caught During Phase 11 & Resolved Before Final Runs

1. **`smtpClient.ts` `451` retry**: Initial `dataSent` guard accidentally blocked retrying explicit server `451` refusals; narrowed guard to block retry on ambiguous `SMTP_CONNECTION_CLOSED` after `DATA` while preserving 1 retry on explicit `421`/`450`/`451`/`452`.
2. **`phase10_external_integrations.test.mjs`**: Updated static invariant from in-memory `rememberUpdateId` to persistent SQLite `claimTelegramUpdate`.
3. **`backgroundWorkers.ts` outbox pre-check**: Confirmed `backgroundWorkers.ts` already cancels rows immediately when `sendPushToProfile()` returns `{ suppressed: true }`; removed redundant pre-check that broke injected-`deliverFn` retry test in `v45_mission.test.mjs`.
