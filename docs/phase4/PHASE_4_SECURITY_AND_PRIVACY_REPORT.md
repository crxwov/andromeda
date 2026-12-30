# PHASE 4 — Security & Privacy Report

Date: 2026-12-30
Scope: Multi-user isolation, IDOR, auth/session hygiene, AI provider SSRF/error leaks, offline sync isolation, push privacy, dependency audit.

## 1. Multi-User IDOR & Broken Access Control Matrix

Tested with 3 independent users (Alice, Bob, Charlie) on isolated SQLite DB: **18/18 BLOCKED_AND_INTACT**, `parallelIsolation: PASS`.

| Attack Vector | Result |
| --- | --- |
| Cross-user reads (`goals`, `checkins`, `calendar`, `universe/graph`, `universe/nodes/:id`, `assistant/conversations/:id/messages`, `export`) | BLOCKED (0 bytes leaked) |
| Cross-user deletes/restores (`goals/:id`, `calendar/:id`, `checkins/:id`, `universe/nodes/:id?hard=true`, `restore`, `conversations/:id`) | BLOCKED (Alice's rows survived) |
| Auth token in query string (`?authToken=...`) | REJECTED |
| Missing token / forged token | REJECTED |
| Non-owner calling `/v1/ops/backup`, `/v1/ops/workers-status` | REJECTED |
| Reused single-use registration invite code | REJECTED |
| Cross-user offline sync mutation (`POST /v2/offline/enqueue` targeting Alice's `entityId` as Bob) | BLOCKED (`409 conflict` after Phase 4 fix; zero mutation, zero queue leak) |
| Production `server-ai` `http://127.0.0.1` SSRF attempt (`DEEP_PROFILE_DEV_MODE=0`) | REJECTED (`400`) |

## 2. Privacy & Consent Boundaries

- `CARE_MINORS_ENABLED` remains `false` (confirmed locally and on live prod `/api/health`).
- AI dialogue requires granted `ai_dialogue` consent; revoking consent mid-flight causes `403 CONSENT_EPOCH_STALE` (reply discarded, never persisted); subsequent requests return `403 CONSENT_REQUIRED`.
- Push/Telegram reminder payloads use strictly neutral text (`ANDROMEDA · Напоминание`), containing zero diary entries, counts, or diagnoses.
- Service Worker (`public/sw.js` `andromeda-shell-v3`) skips `/api/`, `/v1/`, `/v2/`, `/downloads/`, `Range`, auth headers, and `no-store`/`private` responses.
- Logout and `401` expiry clear private React state, active profile storage, and halt `syncLocalOfflineDrafts()` immediately.
- Zero `innerHTML`, `dangerouslySetInnerHTML`, `eval`, or `window.alert/confirm/prompt` in `src/`.
- Upstream AI provider 401/429/5xx bodies are sanitized/redacted; provider API keys never appear in client responses.

## 3. Dependency & Git Hygiene Audits

- `npm audit` and `npm audit --omit=dev`: reported in `PHASE_4_FINAL_READINESS_REPORT.md` after final verification run.
- `git diff --check`: verified clean.
- No secrets, `.env`, `.sqlite`, `.key`, `.jks`/`.keystore`, or `artifacts/` staged or committed.

## 4. Known Non-Blocking Security Notes

- Production `https://yayca.duckdns.org/api/auth/status` still reports `hasAccount: false` on the old deployment; `DEEP_PROFILE_SETUP_TOKEN` is mandatory when the owner's friend deploys.
- Signed Android Release APK/AAB requires an owner-controlled keystore configured via GitHub Secrets (current published pre-release APK is debug-signed for testing only).
