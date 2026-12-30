# Security Audit

> Scope note: This is a targeted code audit + automated HTTP/E2E verification — **not** a third-party penetration test.

## Verified Controls
- **Dependencies:** `npm audit` & `npm audit --omit=dev` → **0 vulnerabilities** (`@capacitor/cli` moved to `devDependencies`; `minimatch` patched `11.0.22 → 11.0.31` for `GHSA-p9q2-3w37-w9wr`, `tar` patched `8.1.12 → 8.2.3` for `GHSA-q375-c72j-q2hj`).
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
| SEC-RRA-02 | P2 | `server/index.ts` security headers, `VoiceView.tsx` | CSP lacked `form-action 'self'`; missing `Permissions-Policy`; live mic APIs callable via `?tab=voice` | Added `form-action 'self'` and `Permissions-Policy: camera=(), geolocation=(), microphone=(), payment=()`; disabled live `getUserMedia`/`MediaRecorder`/`SpeechRecognition` in `VoiceView.tsx` (historical entries/API intact) | `tests/release_readiness.test.mjs` |
| SEC-RRA-03 | P1 | `src/components/MemoryView.tsx:353` | Overstated AI privacy («обезличенного контекста») | Corrected to explicitly state text may include names and personal details | `tests/release_readiness.test.mjs` |
| SEC-RRA-04 | P1 | `server/index.ts`, `server/aiClient.ts` | 15 MB parser ran before auth; OpenAI-compatible error body lacked `sanitizeSensitiveText()` | Moved JSON parser dispatch after `requireAuthIfEnabled` + `authorizeAndResolveProfile`; added `/i` flag & `Buffer.byteLength` gzip pre-check; sanitized `errText` in `aiClient.ts` | `tests/release_readiness.test.mjs` |
| SEC-RRA-05 | P2 | `package.json`, `package-lock.json` | `@capacitor/cli` listed in runtime `dependencies`; `minimatch@11.0.22` & `tar@8.1.12` advisories | Moved `@capacitor/cli` to `devDependencies`; same-major patch update via `npm audit fix --package-lock-only` (`minimatch@11.0.31`, `tar@8.2.3`) | `npm audit`, `npm audit --omit=dev`, Android CI |
| SEC-RRA-06 | P2 | `server/middleware.ts` | In-memory rate-limiter `buckets` Map never pruned expired entries | Added bounded pruning (`>5000` prune expired, `>10000` clear) | `npm test` |

## Residual Security Risks
- CSP keeps `style-src 'self' 'unsafe-inline'` (863 React inline style props across `src/`, client-rendered Vite SPA with no SSR nonce injector). `script-src 'self'` has zero `'unsafe-inline'`. Planned next step: migrate static inline styles to CSS classes, then tighten via `style-src-attr` or SSR nonces.
- Rate limiting (`createRateLimiter`: `auth` 40/60s, `ai` 90/60s, `otp` 20/60s, `duo_invite` 12/60s) is in-memory per process (resets on restart; bounded via expired-bucket pruning). Suitable for single-instance hosting; Redis/shared store required before horizontal scaling.
- No third-party external pen-test performed (**NOT VERIFIED**).
