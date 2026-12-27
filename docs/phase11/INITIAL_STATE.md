# Phase 11 — Initial State

- **Timestamp**: `2026-12-24T00:25+03:00`
- **Repository**: `C:\Users\user\.gemini\antigravity\scratch\deep-profile`
- **Git Branch / HEAD**: `main` @ `753753a feat: upload DEEP PROFILE ecosystem (Phase A + Security Hotfix v4.1.1)`
- **Git Working Tree**: `97` modified/untracked entries preserved (no reset/clean/push).
- **Runtime**: Node `v26.15.1`, local Chrome & Edge detected, Playwright/Puppeteer NOT installed (raw CDP WebSocket viable).
- **Live Server**: `http://127.0.0.1:3005` (`task-2993`).
- **Database**: `server/data/deep-profile.sqlite`, `93` tables, `6` migrations (`phaseA_v5`, `universe_v1`, `core_v1`, `core_v2`, `ecosystem_v20`, `phase10_hardening`), `5` profiles (`care-adult-default`, `care-demo-child`, `care-demo-teen`, `clinical-sandbox`, `personal-default`), `universe_nodes=33`, `universe_edges=32`, `voice_entries=0`, `PRAGMA integrity_check = ok`, `foreign_key_check = 0 errors`.
- **Baseline Checks**: `tsc --noEmit` -> exit `0`; `npm test` -> `27/27 PASS` (`3285.46 ms`); `npm audit` (all & prod) -> `0` vulnerabilities.
