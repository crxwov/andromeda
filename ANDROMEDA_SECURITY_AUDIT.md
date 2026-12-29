# ANDROMEDA — Security & Privacy Audit

Date: 2026-12-29 (Final Remediation Pass, Stages B, C, H, K)
Scope: Auth, RBAC, invites, profile bind consents, CI least privilege, DUO/CARE separation, consent gating, media metadata stripping, headers, secret scan.

## Controls Added / Verified in Final Remediation (2026-12-29)

| Area | Evidence / File | Status |
|---|---|---|
| CI PR trigger & least privilege | `.github/workflows/ci.yml`: added `integrate/master-upgrade` to `push`/`pull_request` with `permissions: contents: read`. `deploy.yml` remains strictly isolated to `main` + `workflow_dispatch`. | IMPLEMENTED |
| Bind-consent list & revoke endpoints | `server/auth.ts` (`listProfileBindConsents`, `revokeProfileBindConsent`) + `server/index.ts` (`GET/DELETE /api/auth/bind-consents`). Strictly scoped to `allowedProfileIds`; foreign profile returns `403 PROFILE_OWNER_REQUIRED`; consumed consent cannot be revoked or reused. | TESTED (`tests/final_remediation.test.mjs`) |
| Owner invites & bind-consent UI | `src/components/OwnerAccessPanel.tsx` wired into `src/components/MemoryView.tsx`. One-time invite creation/list/revoke (`owner` only), one-time bind-consent grant/list/revoke (profile owner), account-bind form enforcing server-side `owner` + consent checks (`care_admin` blocked). | IMPLEMENTED / BUILD VERIFIED |
| CARE-01 clinical review packet | `docs/CARE_SAFETY_CLINICAL_REVIEW.md` documents `server/safety.ts`, phrase table, limitations, FP/FN risks, non-anonymized LLM warning, and clinical review questions. `server/safety.ts` was NOT weakened. | READY FOR SPECIALIST REVIEW |
| Secret / DB hygiene | Verified `.env`, keys, SQLite backups, and untracked `artifacts/` are excluded from git commits. | VERIFIED |

> Note: Clinical accuracy of `CARE-01` is **NOT** claimed from automated tests; independent clinical specialist review is required. Production server (`yayca.duckdns.org`) was NOT touched.

## Earlier Baseline (2026-12-28)
Date: 2026-12-28
Scope: Auth, RBAC, profile isolation, DUO/CARE separation, consent gating, media metadata stripping, headers, secret scan.

## Controls Verified

| Area | Evidence / File | Status |
|---|---|---|
| Header-only auth tokens | `server/middleware.ts:35,66` rejects `?authToken=` query parameter with `401 TOKEN_IN_QUERY_FORBIDDEN`. | VERIFIED |
| Production demo lockout | `server/middleware.ts:87` returns `403 DEMO_MODE_DISABLED_IN_PRODUCTION` when no owner account exists in production. | VERIFIED |
| Rate limiting | `server/middleware.ts:40` enforces per-IP rate buckets with `Retry-After` header. | VERIFIED |
| Profile / IDOR isolation | `server/middleware.ts:109` (`isProfileAccessPermitted`) + `universe.ts` queries enforce `AND profile_id = ?` across inspected routes. | VERIFIED |
| CARE isolation & minors guard | `server/middleware.ts:154,162` blocks `care_admin` from clinical records and enforces `CARE_MINORS_ENABLED=false` + `CareDelegation` + `solo_to_care_bridge` consent. | VERIFIED |
| HTTP security headers | `server/index.ts:176-183` sets `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, HSTS, and CSP. | VERIFIED |
| Encrypted sensitive payloads | `server/modules/universe.ts` encrypts node/edge payloads using `encryptSensitive`/`decryptSensitive` (`server/crypto.ts`). | VERIFIED |
| EXIF / GPS stripping | `server/security/mediaMetadata.ts` strips JPEG APP1–APP15/COM and PNG `eXIf`/`tEXt`/`iTXt`/`zTXt`/`tIME` chunks in pure Node. | VERIFIED |
| Secret & PII scan | PowerShell scan across `src/`, `server/`, `shared/`, `tests/`, `docs/`, root `*.md`: 0 matches for API keys, private keys, or personal emails. | VERIFIED |
| Automated security tests | `npm test` executed `tests/*.test.mjs` including `p11_adversarial_security.test.mjs`, `auth_session_hashing.test.mjs`, `p06_care_isolation.test.mjs`, `p07_bridge_governance.test.mjs`: **51/51 passed**. | VERIFIED |

## Remaining / Not Verified
- Live external AI provider telemetry & production TLS terminator config: `NOT VERIFIED` (no production host configured in this workspace).
- `server/backups/*.sqlite` and `server/data/.encryption.key` remain strictly `.gitignore`-excluded and never committed.
- `.git/hooks/pre-commit` (`tools/check_public_safety.py`) is not present in this repo checkout (`False`); manual secret & forbidden-file checks were executed before committing `2d08c1e`.
