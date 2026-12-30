# PHASE 5 — Final Deployment Handoff

Date: 2026-12-30
Status: **NO DEPLOYMENT PERFORMED.** Production (`https://yayca.duckdns.org/`) remains untouched (`Last-Modified: Tue, 29 Dec 2026 08:18:51 GMT`, `schemaVersion: data_hygiene_v1`, `encryptionEnabled: true`, `minorsCareEnabled: false`, `hasAccount: false`).

## 1. Exact Merge Sequence Before Deploying

All PRs are verified `MERGEABLE` with zero conflicts (do NOT auto-merge; owner reviews first):
1. Merge **PR #14** (`feature/final-product-readiness` @ `779db4c`) -> `main` (`c222f2d`)
2. Merge **PR #15** (`feature/deep-functional-completion` @ `97270e7`) -> `main` (re-target base if needed after #14 merges)
3. Merge **PR #16** (`feature/product-experience-completion` @ `81e74bb`) -> `main`
4. Merge **PR #17** (`feature/phase-4-real-world-integration` @ `f17f6b5`) -> `main`
5. Merge **PR #18** (`feature/phase-5-release-candidate`) -> `main`

After merging, record the exact deploy SHA: `git rev-parse main`.

## 2. Critical First-Run Setup (`DEEP_PROFILE_SETUP_TOKEN`)

Live read-only probe confirms `/api/auth/status` returns `hasAccount: false, accountCount: 0`.
Because `DEEP_PROFILE_PRODUCTION=1` forbids unauthenticated demo mode and unauthenticated owner signup:
1. On the server (never in Git/chat), generate a one-time token:
   `node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"`
2. Set `DEEP_PROFILE_SETUP_TOKEN=<token>` in server `.env`.
3. Do NOT set `DEEP_PROFILE_DEV_MODE=1`, `DEEP_PROFILE_ALLOW_NEW_DB=1`, `DEEP_PROFILE_SKIP_STARTUP_GUARD=1`, `DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP=true`, or `REGISTRATION_OPEN=true`.
4. Keep `CARE_MINORS_ENABLED=false`.
5. Keep existing `DEEP_PROFILE_ENCRYPTION_KEY` / `server/data/.encryption.key` and `DEEP_PROFILE_DB_PATH` completely untouched.
6. After starting the updated server, open `https://yayca.duckdns.org/`, create the owner account using the setup token (enter it in the first-run form), then immediately remove or rotate `DEEP_PROFILE_SETUP_TOKEN` once `accountCount >= 1`.

## 3. Verification Package & Artifact Manifest (Current Local Build `f17f6b5`)

| Artifact | Size (bytes) | SHA-256 | Build Type / Notes |
| --- | ---: | --- | --- |
| `dist/index.html` | 1,907 | `ba5e0954aaaff36e6149fbb94c3ef2d7c6a546d0640fe0c477dc65fdc6503463` | Web / PWA prod build (`f17f6b5`) |
| `dist/sw.js` | 6,309 | `62d116cd8bd7a338770456a72d2fd798b382cf308dce350e931145caf283a620` | Service Worker `andromeda-shell-v3` |
| `dist/manifest.webmanifest` | 958 | `bc3ca00b2379a16b99615d7658a938879a6b1da7ca19cb2940264e6c98bdc989` | PWA manifest |
| `dist/offline.html` | 2,599 | `95ee1d460fbdaa847ec4df9fa5117e439d5817b955507d78b9d34e7cba2f5e9f` | Offline navigation fallback |
| `dist/apple-touch-icon.png` | 5,499 | `ccfe57c02143fa645f070afe8933d3fd1045d78efb511f05c332eac9d95c44f` | iOS 180x180 icon |
| `dist/icon-192.png` | 6,118 | `4bdb83fbea8a82cec8d1648eb0715dc06040e199d074243818083ee319a97bd9` | PWA icon |
| `dist/icon-512.png` | 18,077 | `3755b9b433e4335f8d78a05063253833aca419bf32d33dfef03229b312b85cc5` | PWA icon |
| `dist/icon-maskable-512.png` | 14,601 | `e7220707a8aeacac6d16f063aef861ae837d0a48a9c8025c6a21499f640b1fd4` | PWA maskable icon |
| `andromeda-handoff-v1.0.0.zip` | 8,335,551 | `25fc3c0a3529016f7b931ee163e4fbb2e87d19eaf2a5cd038c1027543ca2b95f` | Prior handoff bundle from `c222f2d` (re-pack after merging #14-#18 if needed) |
| `andromeda-1.0.0-debug-32d4289.apk` | 7,696,761 | `fee74caffbaa197cb3b3e000149f9b779471893f456cfcae877f35c83a1e1518` | GitHub Pre-release debug APK (testing only, NOT signed release; download fresher CI artifact from PR #18 or merged `main`) |

Signed Release APK / AAB: **NOT BUILT** (owner release keystore required).

## 4. Operational Runbooks Verified

- Step-by-step deploy guide: [FRIEND_DEPLOYMENT_GUIDE.md](../mobile/FRIEND_DEPLOYMENT_GUIDE.md) (updated header note for RC stack)
- Env template: `.env.example` (matches `loadEnv.ts`, `startupGuard.ts`, `CARE_MINORS_ENABLED=false`, no secrets)
- Backup decrypt verifier (positional args!): `node tools/verify_backup_decrypt.mjs --check <backup.sqlite> [keyFile]`
- Deletion-journal replay check: `node tools/verify_backup_decrypt.mjs --replay-only <dbPath> <journalPath>`
- Rollback runbook: [ROLLBACK.md](../mobile/ROLLBACK.md)
- Real-device acceptance checklist: [PHASE_5_REAL_DEVICE_TEST_PLAN.md](./PHASE_5_REAL_DEVICE_TEST_PLAN.md)
- External credentials checklist: [PHASE_5_EXTERNAL_INTEGRATION_READINESS.md](./PHASE_5_EXTERNAL_INTEGRATION_READINESS.md)

## 5. Post-Deploy Smoke Check (Manual, By Server Admin)

1. `curl -sf https://yayca.duckdns.org/api/health` -> verify `storageReady: true`, `encryptionEnabled: true`, `minorsCareEnabled: false`, `singleUserDemoMode: false`.
2. `curl -sfI https://yayca.duckdns.org/manifest.webmanifest` -> verify `200`, `application/manifest+json`, `Cache-Control: no-cache`.
3. `curl -sfI https://yayca.duckdns.org/sw.js` -> verify `200`, `Cache-Control: no-cache`.
4. Confirm owner login works, private tabs load, `offline.html` works, and backup cron/snapshot completes cleanly.
5. Do NOT share `.env`, keys, DB files, or setup tokens over chat or Git.
