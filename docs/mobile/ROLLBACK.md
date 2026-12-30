# Rollback Procedure (`ANDROMEDA`)

## Code Rollback
1. Stop the running backend service (`DEPLOY_STOP_CMD`).
2. Check out the previous confirmed production SHA (or `rollback-prev` tag if deployed via `deploy.yml`):
   ```sh
   git checkout <previous-sha>
   npm ci
   npm run build
   ```
3. Restart the service (`DEPLOY_START_CMD`).
4. Verify `GET /api/health` and existing user login/data.

## Database & Key Rollback
- **Never** change `DEEP_PROFILE_ENCRYPTION_KEY` during rollback.
- Additive migrations (`guide_state_v1`, etc.) are backward-compatible and harmless to leave in place. If explicitly removing `guide_state_v1`:
  ```sql
  DROP TABLE IF EXISTS guide_state_sync;
  DELETE FROM migration_history WHERE id = 'guide_state_v1';
  ```
- If restoring SQLite from `/safe-backup-dir/andromeda-pre-mobile.sqlite`:
  1. Keep service stopped.
  2. Move current SQLite + `-wal`/`-shm` aside for forensics (do not delete immediately).
  3. Copy verified backup into `DEEP_PROFILE_DB_PATH`.
  4. Replay `deletion-journal.jsonl` so user-deleted items are never resurrected.
  5. Start service and run `verify_backup_decrypt.mjs --check` plus `/api/health`.

## Client / PWA Rollback
- Because `sw.js`, `manifest.webmanifest`, `offline.html`, and `index.html` are served with `Cache-Control: no-cache`, rolling back the server and bumping `CACHE_NAME` (or serving the prior `sw.js`) updates browser clients automatically on their next visit/visibility change.
- Legacy `deep-profile-shell-v2` cache is already purged by `andromeda-shell-v3` on activation.

## Git Branch Safety
- Backup branch `backup/pre-mobile-platform-completion` points to pre-change `main` (`591abb859f5b13c25c418b72735c7f96db274544`).
- Do not delete backup branches or force-push `main`.
