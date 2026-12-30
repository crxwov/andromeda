# Production Deployment Guide (`https://yayca.duckdns.org/`)

## Current Status
- Live site `https://yayca.duckdns.org/` responds HTTP `200` over HTTPS (`Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `server: nginx`).
- Live `Last-Modified` observed before this task: `Tue, 29 Dec 2026 08:18:51 GMT` (pre-PR #11).
- Automated GitHub Actions `Deploy Production` workflow is **BLOCKED** because repository secrets are empty (`DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_APP_DIR`, `DEPLOY_STOP_CMD`, `DEPLOY_START_CMD`).
- Local machine has no `~/.ssh` directory / deploy key configured.
- Production server was **not** modified by this session.

## Required Environment Variables (Preserve Existing Values)
- `DEEP_PROFILE_ENCRYPTION_KEY` — **do not rotate** or lose.
- `DEEP_PROFILE_DB_PATH` — keep pointing at existing production SQLite DB.
- `CARE_MINORS_ENABLED=false` — keep disabled.
- Optional: `DEEP_PROFILE_SETUP_TOKEN` (only for empty DB), `GEMINI_API_KEY` / `OPENAI_API_KEY`, `AI_ALLOWED_BASE_URLS`, `DEEP_PROFILE_TRUST_PROXY`.

## Safe Rollout Steps (Owner / Configured CI)
1. Stop the running app process (`DEPLOY_STOP_CMD`) so SQLite has no concurrent writes.
2. Record current deployed commit SHA (`git rev-parse HEAD`).
3. Create quiesced SQLite backup outside the repo (`VACUUM INTO '/safe-backup-dir/andromeda-pre-mobile.sqlite'`).
4. Back up the encryption key separately to an encrypted off-host vault.
5. Verify read-only decryption (positional arguments, no `--db`/`--key` flags):
   `node ./node_modules/tsx/dist/cli.mjs tools/verify_backup_decrypt.mjs --check /safe-backup-dir/andromeda-pre-mobile.sqlite /path/to/.encryption.key`
   (Or omit the key file path when `DEEP_PROFILE_ENCRYPTION_KEY` is exported in the environment.)
6. Check disk space, permissions, Node.js version, nginx TLS cert validity.
7. Pull target `main` SHA, run `npm ci && npm run build`.
8. Start the server (`DEPLOY_START_CMD`); additive idempotent migrations (`guide_state_v1`, etc.) run on startup after `startupGuard.ts`.
9. Verify post-deployment:
   - `GET https://yayca.duckdns.org/api/health` (`Cache-Control: no-store`, expected `schemaVersion`)
   - `GET https://yayca.duckdns.org/manifest.webmanifest` (`Content-Type: application/manifest+json`, `Cache-Control: no-cache`)
   - `GET https://yayca.duckdns.org/sw.js` (`Cache-Control: no-cache`, `andromeda-shell-v3`)
   - `GET https://yayca.duckdns.org/offline.html` (`Cache-Control: no-cache`)
   - `GET https://yayca.duckdns.org/apple-touch-icon.png` (200 OK)
   - `Permissions-Policy: microphone=()`
   - Existing accounts, SOLO nodes, DUO isolation, Calendar, Analytics, AI honesty, Universe WebGL, zero server decrypt errors.

## Safe Optional APK Hosting (`/downloads/`)
Do **not** host APKs in a writable or script-executable directory. If publishing on nginx instead of GitHub Actions/Releases:
- Serve strictly read-only (`root /var/www/andromeda-downloads; autoindex off;`).
- Force `Content-Type application/vnd.android.package-archive;`, `Content-Disposition attachment;`, and `X-Content-Type-Options nosniff;`.
- Restrict allowed extensions to `.apk` / `.sha256` only, and publish the matching SHA-256 checksum alongside the file.
