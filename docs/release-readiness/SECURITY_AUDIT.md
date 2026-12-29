# Security Audit

> Scope note: This is a targeted code audit + automated HTTP/E2E verification — **not** a third-party penetration test.

## Verified Controls
- **Dependencies:** `npm audit --omit=dev` → **0 vulnerabilities**.
- **Secrets hygiene:** `git ls-files` → 0 `.env`, `.encryption.key`, `.sqlite`, `artifacts/`, `.jks`, or `keystore.properties`; regex scan over `2d08c1e..HEAD` → 0 secret hits.
- **Cryptography (`server/crypto.ts`):** AES-256-GCM with fresh `crypto.randomBytes(12)` IV per encryption call, 16-byte auth tag verified on decrypt, supports `DEEP_PROFILE_PREVIOUS_KEYS` rotation, `startupGuard.ts` validates key integrity before DB open/migrations. (Note: `crypto.ts` alone would regenerate a missing/invalid key file if imported outside `server/index.ts`.)
- **Session & Auth:** Closed by default even with `NODE_ENV` unset; requires `DEEP_PROFILE_SETUP_TOKEN` on empty DB; single-use invites; SHA-256 hashed session tokens; `401` on unauthenticated private APIs; `403` on foreign `x-profile-id` spoofing.
- **RBAC & Ops:** `/v1/ops/backup` and `/v1/ops/workers-status` return `403` for non-owner accounts; delegated specialists cannot wipe ward profiles; `CARE_MINORS_ENABLED=false` returns `403` for teen/child CARE profiles.
- **DUO Isolation:** Self-accept blocked (`422`), partner confirmation blocked (`404`), unconsented `shared_scenario` description redacted, `compatibilityScoresProvided: false`, pair termination immediately revokes partner access (`404`) while preserving SOLO nodes (`200`).
- **Headers & CORS:** `Cache-Control: no-store` on `/api/*`, `/v1/*`, `/v2/*`; `X-Frame-Options: DENY`; `X-Content-Type-Options: nosniff`; `Referrer-Policy: no-referrer`; HSTS in production; strict Capacitor CORS allowlist (`https://localhost`, `capacitor://localhost`, `ionic://localhost`).
- **Android Hardening:** `allowBackup="false"`, `fullBackupContent="false"`, `usesCleartextTraffic="false"`, `dataExtractionRules`, `FLAG_SECURE`, Keystore AES-256-GCM, synchronous `.commit()` wipe, ProGuard `-keep`.

## Remediations Applied in This Audit
| ID | Severity | Component | Risk | Remediation | Regression Test |
|---|---|---|---|---|---|
| SEC-RRA-01 | P1 | `server/index.ts` JSON parser | Global `express.json({ limit: '15mb' })` exposed auth/standard endpoints to 15 MB DoS payloads | Scoped default parser to `512kb`; kept `15mb` only on `POST` `/v2/memory/upload`, `/v1/pairs/:id/moments`, `/api/voice`, `/v1/solo/restore` | `tests/release_readiness.test.mjs` (`413` on `/api/auth/login` >512 KB, upload allowed) |
| SEC-RRA-02 | P2 | `server/index.ts` security headers | CSP lacked `form-action 'self'`; missing `Permissions-Policy` header | Added `form-action 'self'` and `Permissions-Policy: camera=(), geolocation=(), microphone=(self), payment=()` | `tests/release_readiness.test.mjs` |
| SEC-RRA-03 | P1 | `src/components/MemoryView.tsx:353` | Overstated AI privacy («обезличенного контекста») | Corrected to explicitly state text may include names and personal details | `tests/release_readiness.test.mjs` |

## Residual Security Risks
- CSP keeps `style-src 'self' 'unsafe-inline'` (React inline style props). Hardening to strict nonces requires larger refactor (P3).
- Rate limiting is in-memory per process (resets on restart; suitable for single-instance hosting, move to Redis/DB if horizontally scaled).
- No third-party external pen-test performed (**NOT VERIFIED**).
