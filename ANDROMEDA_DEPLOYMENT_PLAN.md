# ANDROMEDA — Safe Production Deployment Plan

Target URL: `https://yayca.duckdns.org/`
Status: **DEPLOY WORKFLOW COMMITTED (`deploy.yml`), PRODUCTION DEPLOYMENT NOT YET EXECUTED**
Last updated: 2026-12-29 (`fix/audit-remediation`, backup `backup/pre-final-remediation` at `2187c0b`; runbook: `docs/FIRST_SERVER_UPDATE.md`, friend runbook: `docs/FOR_FRIEND.md`)

> Current branch/PR state (2026-12-29):
> - **PR #3** (`fix/audit-remediation` -> `integrate/master-upgrade`, head `20a7c25`) was **MERGED** into `integrate/master-upgrade` at `2026-12-29T08:01:23Z` as `3de1922`.
> - **PR #2** (`integrate/master-upgrade` -> `main`, head `3de1922`) remains **OPEN** (`MERGEABLE`, **NOT** merged).
> - New final remediation commits on `fix/audit-remediation` (on top of `20a7c25`, including `830b4ae`, `3270c50`, `d69444b`, `2187c0b`, and Stages B–L) are being pushed to trigger CI on a follow-up PR into `integrate/master-upgrade`.
> - `.github/workflows/ci.yml` now runs on `push` / `pull_request` to both `main` and `integrate/master-upgrade`. `.github/workflows/deploy.yml` stays strictly bound to `main` + `workflow_dispatch`.
> - `DEPLOYED: NO`, `VERIFIED_IN_PRODUCTION: NO`. No production DB, env, or encryption key was touched.

> Note: Sections below originally documented the `2026-12-28` baseline (`2d08c1e`). Current `fix/audit-remediation` state supersedes the old `ci.yml ONLY` and key-co-location notes:
> - `.github/workflows/deploy.yml` now exists (`main` push / `workflow_dispatch`), requires `DEPLOY_STOP_CMD` + `DEPLOY_START_CMD`, quiesces writes before `VACUUM INTO` + `PRAGMA integrity_check`, reads `.env` safely via Node `process.loadEnvFile`, restores DB + replays `deletion-journal.jsonl` on rollback, and **NEVER** copies `.encryption.key` next to DB backups.
> - Detailed step-by-step first-time update and manual rollback runbook: `docs/FIRST_SERVER_UPDATE.md`.
> - Local vs GitHub vs Production: audit fixes are local + being pushed via PR; `MERGED: NO`, `DEPLOYED: NO`, `VERIFIED_IN_PRODUCTION: NO`.

## 1. Observed Production Infrastructure
- Public endpoint: `https://yayca.duckdns.org/` returns `HTTP 200`, `Server: nginx`.
- Currently served bundle: `assets/main-NO3Fl7Bi.js`, `assets/main-BN5Vy13r.css` (exact match to commit `2d08c1e` / `origin/webgl-life-rings`).
- Health endpoint `/api/health`: `storageReady: true`, `encryptionEnabled: true`, `minorsCareEnabled: false`, `singleUserDemoMode: false`, `schemaVersion: auth_session_hashing_v1`.
- Existing GitHub Actions: `.github/workflows/ci.yml` ONLY (runs `npm ci`, `npm run build`, `npm test` on Node 24 for `push`/`pull_request` to `main`).
- Missing infrastructure in repo/local env (historical note from `2026-12-28` — `.github/workflows/deploy.yml` is now added, secrets/access still missing):
  - No GitHub Secrets / Variables / Environments (`0` configured)
  - No local `~/.ssh` config or private key
  - No server deployment scripts (`systemd`, `pm2`, `nginx`, or `docker` configs) in git
  - Required GitHub Secrets for current `deploy.yml`: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PORT` (optional, default 22), `DEPLOY_SSH_KEY`, `DEPLOY_APP_DIR`, `DEPLOY_STOP_CMD`, `DEPLOY_START_CMD`, `DEPLOY_BACKUP_DIR` (optional).

## 2. Required GitHub Secrets (to add before enabling automated deploy)
Never store values in git. Configure in GitHub -> Settings -> Secrets and variables -> Actions (preferably scoped to a `production` Environment with manual approval):
- `DEPLOY_HOST`: server hostname or address
- `DEPLOY_USER`: non-root deploy user
- `DEPLOY_PORT`: SSH port (if non-default)
- `DEPLOY_SSH_KEY`: dedicated Ed25519 deploy private key
- `DEPLOY_KNOWN_HOSTS`: pinned host key from `ssh-keyscan`
- `DEPLOY_APP_DIR`: absolute path to app checkout on server
- `DEPLOY_RESTART_CMD`: exact service restart command (e.g., `sudo systemctl restart andromeda` or `pm2 reload andromeda`)

## 3. Proposed Safe Deployment Workflow (Draft — Not Committed Yet)
Trigger: `workflow_dispatch` or `push` to `main` after `ci.yml` passes (`needs: build-and-test`).
Steps on the server over SSH:
1. Verify disk space and current running service health (`curl -sf http://127.0.0.1:<port>/api/health`).
2. **Mandatory pre-deploy backup** (outside repo):
   - Copy `server/data/deep-profile.sqlite` (+ `-wal`/`-shm` or via SQLite `.backup`) to a timestamped backup directory with `sha256sum`.
   - Back up `server/data/.encryption.key` (or `DEEP_PROFILE_ENCRYPTION_KEY`) in a **separate** encrypted store with `chmod 600` (never place it beside DB backups, never overwrite or regenerate!).
   - Record current commit hash (`git rev-parse HEAD > last_good_commit.txt`).
3. Fetch and check out target commit (`git fetch origin main && git checkout --detach <SHA>`).
4. Run reproducible install & build: `npm ci --no-audit --no-fund && npm run build`.
5. Run database-safe check (`npm test` already passed in CI; never run destructive schema resets).
6. Restart the app service (`$DEPLOY_RESTART_CMD`) without touching `nginx` config unless explicitly changed.
7. Run post-deploy checks (fail & auto-rollback if any check fails!).

## 4. Rollback Procedure
If any post-deploy check fails:
1. `git checkout --detach 2d08c1e` (or `$(cat last_good_commit.txt)`).
2. `npm ci --no-audit --no-fund && npm run build`.
3. Restart service (`$DEPLOY_RESTART_CMD`).
4. Only restore SQLite backup if a schema change occurred (this release adds **zero** DB migrations, so code rollback alone is instantaneous and keeps all user data!).
5. Confirm `curl -sf https://yayca.duckdns.org/api/health` returns `storageReady: true` and `encryptionEnabled: true`.

## 5. Post-Deployment Verification Checklist
- `curl -I https://yayca.duckdns.org/` returns `HTTP 200` over HTTPS with valid cert.
- HTML references the new hashed bundle (not `assets/main-NO3Fl7Bi.js`).
- `GET /api/health` confirms `storageReady: true`, `encryptionEnabled: true`, `minorsCareEnabled: false`, `singleUserDemoMode: false`.
- Smoke-test auth login, viewing existing records, adding/editing a Life Ring note, reload persistence, mobile `390px` bottom navigation + Bottom Sheets, and `0` console/network errors.
