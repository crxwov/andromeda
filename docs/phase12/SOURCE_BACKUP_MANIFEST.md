# Phase 12 — Source Backup Manifest

- **Timestamp**: `2026-12-24T00:38+03:00`
- **Archive Path**: `server/backups/source-pre-phase12.tar.gz`
- **Sidecar Checksum**: `server/backups/source-pre-phase12.tar.gz.sha256`
- **Git Branch / HEAD**: `main` @ `753753a`
- **File Count**: `379` files (verified readable via `tar.exe -tzf`)
- **Size**: `3045490` bytes
- **SHA-256**: `f78c891f0daa435eccf409d6cc10b094f86b010de609f39c3df4238fd4b94b81`
- **Included**: full `server/`, `src/`, `shared/`, `tests/`, `docs/`, `public/`, configs, `package.json`, `package-lock.json`, all modified & untracked source files.
- **Excluded**: `node_modules`, `dist`, `.git`, binary SQLite backups/live DB/key file (backed up separately).
- **Verification**: PASS (`tar.exe -tzf` listed all `379` entries cleanly).
