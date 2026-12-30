# Production Deployment Readiness Report (`yayca.duckdns.org`)

> **Status:** Production was **NOT** touched or deployed. This document describes the exact manual rollout steps to execute only after explicit owner confirmation.

## 1. What Changes Land on Production
- Web bundle + API server updates from PR #6–#11 (ANDROMEDA GUIDE + `guide_state_v1` sync, hardened Capacitor 9 config, Life Rings tombstone union sync, Ecosystem `ConfirmDeleteButton` & error banners, `512kb`/`15mb` post-auth JSON limits, `413`/`400` JSON errors, `Permissions-Policy: microphone=()`, `form-action 'self'`, `2 MB` sync gzip cap, sanitized OpenAI error text, bounded rate-limiter pruning, honest AI privacy copy, `320×568` Universe CTA fix).
- **Zero production UI breaking changes**; existing voice records and `/api/voice` history remain readable (live mic capture disabled in `VoiceView.tsx`).

## 2. Database Migrations
- Additive, idempotent migration `guide_state_v1` (`server/migrations/guideState.ts`, creates `guide_state_sync` table only).
- All prior migrations (`core_v1`, `core_v2`, `phaseA`, `universe_v1`, `ecosystem_v20`, `phase10_hardening`, `auth_session_hashing_v1`, `auth_invites_v1`, `data_hygiene_v1`) run idempotently on startup **after** `startupGuard.ts` validates the DB path and encryption key.

## 3. Configuration, Environment & Dependencies
- Run `npm ci --omit=dev` (or `npm ci` + `npm run build` on host): `@capacitor/cli` is now in `devDependencies`; `minimatch@11.0.31` and `tar@8.2.3` resolve the two audit advisories (`0` vulnerabilities).
- **Required `.env` variables** (do **not** commit or rotate existing key):
  - `DEEP_PROFILE_ENCRYPTION_KEY` (keep existing 64-hex key unchanged!).
  - `DEEP_PROFILE_DB_PATH` (exact path to existing prod SQLite).
  - `DEEP_PROFILE_SETUP_TOKEN` (if DB has zero accounts; registration stays closed otherwise).
  - `CARE_MINORS_ENABLED=false` (keep disabled).
  - Optional: `GEMINI_API_KEY` / `OPENAI_API_KEY`, `AI_ALLOWED_BASE_URLS`, `TRUST_PROXY`.

## 4. Backup, Key Preservation & Restore Verification
1. Stop the running app process **before** taking the backup so no writes race the snapshot.
2. Back up SQLite via `VACUUM INTO '/safe-backup-dir/andromeda-pre-update.sqlite'` (outside repo!).
3. Back up `.encryption.key` / `DEEP_PROFILE_ENCRYPTION_KEY` separately to an encrypted off-host vault.
4. Verify decryption read-only:
   `node tools/verify_backup_decrypt.mjs --check --db /safe-backup-dir/andromeda-pre-update.sqlite --key /safe-backup-dir/.encryption.key`
5. Record the current deployed commit SHA (`git rev-parse --short HEAD`).

## 5. Safe Deployment Sequence
1. Pull updated `main`, run `npm ci && npm run build`.
2. Start the server (verify `startupGuard` passes cleanly with zero key/path errors).
3. Smoke-check: `GET /api/health` (`schemaVersion: 'guide_state_v1'`), auth login, existing SOLO nodes, DUO isolation, `Permissions-Policy: microphone=()`, `Cache-Control: no-store`.
4. Confirm logs show zero decrypt errors or unhandled exceptions.

## 6. Rollback Procedure
1. Stop the new app process.
2. Restore the saved git commit (`git checkout <previous-sha>`), `npm ci && npm run build`.
3. If reverting `guide_state_v1` schema is needed (optional — table is harmless/additive):
   ```sql
   DROP TABLE IF EXISTS guide_state_sync;
   DELETE FROM migration_history WHERE id = 'guide_state_v1';
   ```
4. If restoring SQLite from `/safe-backup-dir/andromeda-pre-update.sqlite`, keep the same encryption key and replay `deletion-journal.jsonl` so user-deleted items never resurrect.
5. Restart service and verify `GET /api/health`.
