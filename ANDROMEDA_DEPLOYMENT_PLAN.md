# ANDROMEDA — Safe Production Deployment Plan

Target URL: `https://yayca.duckdns.org/`
Target commit on `main`: **`0a16040`** (PR #4 `fa0e12e` + PR #2 `0a16040`, both merged via regular merge; all 6 backup branches intact)
Status: **GITHUB INTEGRATION COMPLETE, PRODUCTION DEPLOYMENT NOT YET EXECUTED (`DEPLOYED: NO`, `VERIFIED_IN_PRODUCTION: NO`)**

Runbooks:
- Пошаговая инструкция для владельца сервера: [docs/FOR_FRIEND.md](./docs/FOR_FRIEND.md)
- Технический runbook и откат: [docs/FIRST_SERVER_UPDATE.md](./docs/FIRST_SERVER_UPDATE.md)
- Краткий чеклист проверки PASS/FAIL: [docs/OWNER_UPDATE_CHECKLIST.md](./docs/OWNER_UPDATE_CHECKLIST.md)

## 1. Observed Live Production Snapshot (read-only HTTPS, 2026-12-29)
- Endpoint: `https://yayca.duckdns.org/` (`HTTP 200`, `Server: nginx`), bundle **`main-BApOnAuY.js`**.
- `/api/health`: `storageReady: true`, `encryptionEnabled: true`, `minorsCareEnabled: false`, `singleUserDemoMode: false`, `schemaVersion: "data_hygiene_v1"`.
- `/api/auth/status`: **`hasAccount: false, accountCount: 0`** (without `setupTokenRequired` field — server runs code older than `830b4ae` / `0a16040`).
- **Critical implication:** `accountCount: 0` does **NOT** guarantee an empty DB (existing non-minor profiles may exist and automatically attach to the first `owner`). `DEEP_PROFILE_SETUP_TOKEN` **must** be set before booting `0a16040`.
- SSH access: **not available** in this environment (`HAS_SSH_CONFIG=False`); internal server state (`HEAD`, `.env`, process manager, disk, row counts) is **NOT VERIFIED**.

## 2. Automated CI/CD State (GitHub Actions)
- **`.github/workflows/ci.yml`**: runs on `push` and `pull_request` for both `main` and `integrate/master-upgrade` (`permissions: contents: read`). Latest `main` (`0a16040`) run `#52524560643`: **SUCCESS**.
- **`.github/workflows/deploy.yml`**: already committed; triggers strictly on `push` to `main` and `workflow_dispatch`.
  - Requires secrets: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_APP_DIR`, `DEPLOY_STOP_CMD`, `DEPLOY_START_CMD` (optional: `DEPLOY_PORT` default `22`, `DEPLOY_BACKUP_DIR`).
  - Current `gh secret list`: **EMPTY** (no automated deploy executed; run `#52524560571` stopped safely at `Check required deploy secrets`).
  - Reads `DEEP_PROFILE_DB_PATH`, `DEEP_PROFILE_DELETION_JOURNAL_PATH`, and key-presence flag from `.env` via Node `process.loadEnvFile` without printing secrets.
  - Quiesces writes (`DEPLOY_STOP_CMD`) before `VACUUM INTO` + `PRAGMA integrity_check`, stores DB backups outside repo, **never** copies `.encryption.key` beside DB backups, rolls back DB + replays `deletion-journal.jsonl` + checks out `.last_good_commit` + restarts service on failure.

## 3. Pre-Deployment Checklist (for Server Owner)
- [ ] Confirm actual `git rev-parse --short HEAD`, process manager (`pm2`/`systemctl`/`docker`/`supervisorctl`/`screen`/`tmux`/manual), and free disk (`df -h`).
- [ ] Inspect `.env` **variable names only** (never share values); ensure no `DEEP_PROFILE_DEV_MODE=1`, `DEEP_PROFILE_ALLOW_NEW_DB=1`, `DEEP_PROFILE_SKIP_STARTUP_GUARD=1`, `DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP=true`, `REGISTRATION_OPEN=true`.
- [ ] Resolve exact `$DB_FILE` (`DEEP_PROFILE_DB_PATH` or `server/data/deep-profile.sqlite`) and `$JOURNAL_FILE` (`DEEP_PROFILE_DELETION_JOURNAL_PATH` or `<dirname(DB_FILE)>/deletion-journal.jsonl`) and inspect read-only row counts.
- [ ] Verify encryption key exists (64 hex chars in `DEEP_PROFILE_ENCRYPTION_KEY` or `server/data/.encryption.key`) — never regenerate/replace it.
- [ ] Record `.last_good_commit` and **stop writes** before backup.
- [ ] Take `VACUUM INTO` SQLite backup **outside** repo (`chmod 700` dir, `chmod 600` file, `.sha256` checksum).
- [ ] Save encryption key backup **separately** from DB backup directory.
- [ ] Set `DEEP_PROFILE_SETUP_TOKEN` (32+ random chars) in `.env` (`chmod 600`) since live `accountCount: 0`.
- [ ] Checkout `0a16040` (without starting yet) and run read-only `tools/verify_backup_decrypt.mjs --check` (`"ok":true` mandatory before start).
- [ ] Run `npm ci --no-audit --no-fund && npm run build`, start service, verify `migration_history` (`auth_session_hashing_v1`, `auth_invites_v1`, `data_hygiene_v1`) and `PRAGMA integrity_check: ok`.
- [ ] Register first `owner` with `DEEP_PROFILE_SETUP_TOKEN`, then complete [docs/OWNER_UPDATE_CHECKLIST.md](./docs/OWNER_UPDATE_CHECKLIST.md).

## 4. Rollback & Recovery Policy
- **Config-only fix (no DB rollback needed):** `startupGuard.ts` refused to boot *before* migrations/writes (wrong `DEEP_PROFILE_DB_PATH`, mismatched `DEEP_PROFILE_ENCRYPTION_KEY`, missing `DEEP_PROFILE_SETUP_TOKEN`). Fix `.env` and restart.
- **Full rollback (code + DB + journal replay):** runtime migration/SQLite/decryption/auth errors after startup. Stop service → preserve broken DB (`mv` to `.failed-<ts>`) → restore `$BK_DIR/deep-profile.sqlite` → replay `$JOURNAL_FILE` via `verify_backup_decrypt.mjs --replay-only` if present → verify `--check` → checkout `.last_good_commit` → `npm ci && npm run build` → start service.

## 5. Remaining Decisions / Non-Code Blockers
- **Visual design (`V1`/`V2`/`V3`/`V2.5`):** `src/` was NOT restyled. `V2.5` («Тёплый графит») is documented as a preliminary recommendation in [docs/VISUAL_VARIANTS_COMPARISON.md](./docs/VISUAL_VARIANTS_COMPARISON.md) awaiting user approval.
- **CARE-01 clinical validation:** [docs/CARE_SAFETY_CLINICAL_REVIEW.md](./docs/CARE_SAFETY_CLINICAL_REVIEW.md) must be reviewed by a qualified specialist before public CARE release.
- **Physical mobile hardware:** iOS Safari & Android Chrome physical device checks remain `NOT VERIFIED` (only Chromium emulation passed).
