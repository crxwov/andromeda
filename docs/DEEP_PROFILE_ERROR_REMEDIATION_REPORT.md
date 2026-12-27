# DEEP PROFILE — Error Remediation Report

## 1. Prior Security Hotfix Items (Re-verified via `npm test`)
Items 1–10 from earlier security audit remain green across `tests/security.test.mjs` and `tests/integration.test.mjs` (CARE RBAC isolation, DUO Private vs Shared Companion separation, invite expiration, Safety Boundary mediation halt, prompt-injection delimiters, production demo-mode block, push binding, and `SAVEPOINT` nested transaction handling in `server/security/core.ts`).

## 2. Issues Remediated During Universe Restructuring
1. **Legacy `DEEP VOICE` in active nav & consent description** (`Header.tsx`, `server/modules/governance.ts`): Removed `DEEP VOICE` from active top-level tabs and cleaned `media_vault` description; added read-only JSON export in `MemoryView.tsx` without deleting `voice_entries`.
2. **Oversized 5-space header & light-mode default** (`Header.tsx`, `public/theme-init.js`, `src/utils/theme.ts`, `index.html`): Streamlined to strictly 3 top-level spaces (`DEEP SOLO`, `DEEP DUO`, conditional `DEEP CARE`) and Graphite-First dark default with Light Theme parity.
3. **`AuditLogEntry.at` type mismatch** (`server/modules/insights.ts:315`): Replaced nonexistent `l.at` with `l.createdAt` (resolved `tsc --noEmit` to 0 errors).
4. **Invalid `domainId` / `verificationStatus` in Dialogue-to-Star** (`src/components/AssistantView.tsx`): Fixed `'thoughts_beliefs'` -> `'deep_mind'` and `'hypothesis'` -> `'reported'` / `'hypothesized'` to match `SOLO_DOMAINS_18` and `UniverseVerificationStatus`.
5. **Test contract alignment** (`tests/universe.test.mjs`): Verified exact API contracts (`x-auth-token`, `migration_history (id, applied_at, notes)`, `/api/universe/graph`, `/api/consents/granular/:scope`, `/api/data/export`, `{ synced }`, `{ text }`, real `SOLO_DOMAINS_18` & `PERSONALITY_LAYERS_9` IDs).
6. **Live Browser QA polish** (`src/components/UniverseCanvas.tsx`, `src/styles/global.css`): Switched wheel zoom to native `{ passive: false }` listener, deferred `ResizeObserver` via `requestAnimationFrame` (console errors reduced `2 -> 0`), replaced solid white galaxy cores with translucent radial astronomical orbs + hairline rings + label backdrop pills and overview LOD (`zoom >= 0.98`), and enabled wrapping in `.header-inner` / `.header-actions` at `<= 640px` (zero clipping at `390x844`).

## 3. Remaining Open Items (Production Gates — Not Fixed Locally)
- External KMS / Vault for encryption key rotation (currently local env/file key management).
- HTTPS / TLS / HSTS reverse proxy termination.
- Automated encrypted off-host backup rotation and restore drills.
- Independent third-party security audit & external penetration test.
- Legal, clinical, and technical certification before setting `CARE_MINORS_ENABLED=true`.
- Local `server/data/deep-profile.sqlite` still contains 0 user rows; real-user multi-account UX beyond synthetic tests awaits live pilot.
