# PHASE 11 — Security Audit Summary

Date: 2026-12-31
Branch: `feature/phase-11-security-integration-hardening` (stacked on Draft PR #24 `7d6fdcc`)
Backup: `backup/pre-phase-11-hardening` (`7d6fdcc`)
Production (`https://yayca.duckdns.org/`): **UNTOUCHED**.

## Verified Real Defects Found & Fixed

| ID | Priority | File | Root Cause | Resolution |
| --- | --- | --- | --- | --- |
| `P11-01` | `P1` | `server/modules/fcmAdapter.ts` | Cold-cache concurrent OAuth2 token exchanges lacked single-flight dedup; HTTP `401` did not refresh once; HTTP `429`/`503` lacked bounded retry; URL credentials not rejected; `projectId` unvalidated in send path; `INVALID_ARGUMENT` could wrongly delete valid tokens | Added `inFlightTokenFetches` single-flight map, 1 `401` token-refresh retry, 1 bounded `429`/`503` retry (150 ms), URL credential rejection, `VALID_PROJECT_ID` check, `crypto.createPrivateKey`, and restricted deletion strictly to `404`/`UNREGISTERED` |
| `P11-02` | `P1` | `server/pushService.ts` | `saveDevicePushToken()` performed `SELECT` then `INSERT ... ON CONFLICT(id)` outside a transaction; concurrent identical registrations raised `SQLITE_CONSTRAINT_UNIQUE` (`500`) | Wrapped inside `runInSqliteTx` using `ON CONFLICT(profile_id, token_hmac) DO UPDATE` |
| `P11-03` | `P1` | `server/pushService.ts` | `runReminderSchedulerTick()` evaluated `now` in server-local TZ and `lastNotifiedAt.slice(0, 10)` in UTC, allowing duplicate reminders across midnight/DST | Evaluated both `now` and `lastNotifiedAt` through `resolveZonedDayAndMinutes(d, tz)` with midnight wrap guard |
| `P11-04` | `P1` | `server/telegramBot.ts`, `server/index.ts`, `server/dataRegistry.ts` | In-memory 256-entry `update_id` ring and `updateOffset` were lost on server restart | Added persistent `telegram_processed_updates` SQLite table (registered as `excluded` in `dataRegistry.ts`; `schemaVersion` stays `guide_state_v2`), atomic claim/complete/release-on-error, 7d/5000-row pruning, and persisted `telegram_update_offset` |
| `P11-05` | `P1` | `server/aiClient.ts` | `validateJsonAgainstSchema()` lacked depth cap, `Object.hasOwn` prototype safety, `minimum`/`maximum`/`minLength`/`maxLength`/`additionalProperties: false`, and skipped array items past index 50 | Implemented all bounds (`MAX_SCHEMA_DEPTH = 12`, `MAX_ARRAY_VALIDATE_ITEMS = 500`, `Object.hasOwn`, full keyword checks) while keeping canonical `AI_INVALID_JSON` |
| `P11-06` | `P1` | `server/modules/smtpClient.ts` | Retried `SMTP_CONNECTION_CLOSED` even after `DATA` bytes were transmitted, risking duplicate email delivery | Added `dataSent` flag; ambiguous `SMTP_CONNECTION_CLOSED` retries only when `!dataSent` (explicit transient `421`/`450`/`451`/`452` refusals still retry once) |
| `P11-07` | `P2` | `server/workers/backgroundWorkers.ts` | Verified outbox revocation cancellation path | Confirmed `sendPushToProfile()` returns `{ suppressed: true }` when `proactive_checkin` is revoked, and `backgroundWorkers.ts` immediately marks the outbox row `cancelled` without retrying (keeping `event_kind` delivery compatible with injected test `deliverFn`) |
| `P11-08` | `P2` | `tools/check_env_config.mjs` | Lacked explicit `unsafe` and `not_applicable` states | Upgraded to full 5-state classification: `missing`, `configured`, `invalid`, `unsafe`, `not_applicable` |

## Git History Secret Scan

`git log --all -G ...` across known API-key, token, AWS, and PEM private-key patterns returned **0 matches**. No secrets leaked in current tree or history.
