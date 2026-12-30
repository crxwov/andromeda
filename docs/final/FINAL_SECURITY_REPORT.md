# FINAL SECURITY REPORT — ANDROMEDA

Date: 2026-12-31

## 1. Key Security Fixes Verified

1. **Cross-Relationship IDOR Overwrite Closed (`server/modules/relationshipsBridge.ts`)**: `POST /api/relationships/:relId/items` rejects reused global IDs belonging to another relationship with `409 ITEM_ID_CONFLICT` and scopes `DO UPDATE` with `WHERE relationship_id = excluded.relationship_id`. Verified by `tests/final_product_engineering.test.mjs`.
2. **Atomic Email OTP Verification & Safe SMTP (`server/modules/emailOtp.ts`, `smtpClient.ts`)**:
   - `POST /v1/auth/otp/verify` runs inside `runInSqliteTx` with conditional `AND status = 'active'`. Concurrent double-verify race produces strictly `[401, 403]` (exactly one consume).
   - `smtpClient.ts` rejects CRLF header injection (`INVALID_EMAIL_HEADER`), refuses plaintext non-loopback SMTP (`SMTP_TLS_REQUIRED`), enforces socket timeouts, and never leaks `SMTP_PASS` or OTP codes in errors.
   - `POST /v1/auth/otp/revoke` revokes active challenges with uniform anti-enumeration response.
3. **Draft Isolation & Session Safety (`src/App.tsx`)**:
   - `401` session expiration clears private React state and token while preserving unsaved `dp:draft:v1:*` drafts (`clearPrivateReactState(true)`).
   - Explicit logout still wipes all client cache and drafts (`clearPrivateReactState(false)`).
   - `key={activeProfile.id}` on `AssessmentView`, `AssistantView`, and `GoalsView` prevents cross-profile state bleed into draft storage.
4. **Rate Limiting & Crash Resilience (`server/index.ts`)**:
   - Added `authRateLimit` to `/api/auth/disable` and `/api/settings/server-ai`.
   - Added `process.on('unhandledRejection')` logging without exposing secrets.
5. **Encryption At Rest (AES-256-GCM)**:
   - 12-byte CSPRNG IV + GCM auth tag verified in `server/crypto.ts`.
   - Wrong-key decrypt and corrupted auth-tag decrypt both return `null` (fail closed), verified in `tests/final_product_engineering.test.mjs`.
6. **Prior Phase Hardening Preserved**:
   - 18/18 IDOR scenarios blocked (Phase 4).
   - `terminatePairTx` cascade revokes `v2_duo_initiatives` + `v2_bridge_transfers` (Phase 4).
   - `loadEpochRef` discards late responses after profile switch/logout (Phase 8).
   - Atomic `execute` on `v2_bridge_transfers` prevents double execution (Phase 8).
   - `public/sw.js` excludes `/api/`, `/v1/`, `/v2/`, `Authorization`, `no-store`/`private`.
   - `CARE_MINORS_ENABLED=false` enforced across backend routes.
   - Zero `npm audit` and `npm audit --omit=dev` vulnerabilities.

## 2. Residual Security Backlog (Documented Honestly)

- **Plaintext non-primary DB columns (`MEDIUM`)**: `habits_answers.choice_label`, `ai_messages.suggested_goal_title`, `ai_messages.evidence_basis`, `assessment_answers.question_prompt`, and `reminder_settings`/`push_subscriptions` metadata remain plaintext for compatibility with existing schema/queries. Primary user narratives, messages, notes, memories, goals, calendar titles, checkins, and Universe payloads are AES-256-GCM encrypted.
- **Silent decrypt fallback (`MEDIUM`)**: `server/crypto.ts` passes through legacy strings lacking `enc:v1:` and callers fall back to `''` on corrupt ciphertext; a strict corruption alert/audit counter can be added post-launch.
- **External secret hygiene**: No secrets, `.env`, keys, SQLite DBs, `artifacts/`, or `ROADMAP*.md` committed.
- **V2 Bridge metadata ledger**: `duoCareBridgeV2.ts` stores owner-scoped transfer contracts/execution metadata; actual cross-space data sharing occurs strictly through `relationshipsBridge.ts` and `apiV1.ts` with `validateBridgeDirection` and explicit consents.
- **Email OTP account lookup**: `/v1/auth/otp/verify` looks up synthetic `email_${hmac.slice(0,16)}` usernames and never auto-provisions accounts when registration is closed or no owner exists.
