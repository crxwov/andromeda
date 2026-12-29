# ANDROMEDA — Release Readiness Checklist

## 1. PR Stack (Do NOT merge out of order)
1. **PR #6:** `feat/andromeda-guide` (`6948df5`) → `main` (`MERGEABLE`, CI pass).
2. **PR #7:** `feat/android-v1` (`991fef2`) → `feat/andromeda-guide` (`MERGEABLE`, CI pass).
3. **PR #8:** `feature/total-ecosystem-overhaul` (`9bcc6e9`) → `feat/android-v1` (`MERGEABLE`, CI pass `#52599750983`).
4. **PR #9:** `feature/total-hardening` → `feature/total-ecosystem-overhaul` (includes `guide_state_v1` additive migration, atomic `BEGIN IMMEDIATE` guide sync, account/profile wipe cleanup, tombstone-aware Life Rings merge, mobile Universe toolbar wrap fix, random port test-flake fix, ecosystem/DUO `ConfirmDeleteButton` & error banners, `setup-java@v5`).

All 6 historical backup branches plus `backup/pre-total-hardening` (`9bcc6e9`) are preserved. Local verification before PR #9: `npm run build` PASS, `npm test` **87 passed / 0 failed / 0 skipped**, Chromium E2E `verify_hardening.mjs` **15/15 PASS** (10 widths `320–1920 px`) + `verify_ecosystem_e2e.mjs` **13/13 PASS** (2-tab Life Rings, Agent/Memory/Offline/Adaptive UI, Bridge 2.0, real V1+V2 DUO; `0` console/JS/native-dialog errors). All workflow actions upgraded to Node 24 (`checkout@v7`, `setup-node@v7`, `upload-artifact@v7`, `setup-java@v5`).

## 2. Release Signing & Identifiers
- `applicationId`: `app.deepprofile.support` (recommend choosing final permanent reverse-domain ID before Play Store upload).
- `versionCode`: `1`, `versionName`: `1.0.0-demo`.
- `minSdk`: `26`, `compileSdk` / `targetSdk`: `37`.
- **Keystore status:** NOT created in Git (by policy). To build signed Release APK/AAB, create `~/andromeda-release.jks` outside Git and configure gitignored `android/keystore.properties`, then run `./gradlew assembleRelease bundleRelease`.
- **ProGuard / R8:** `-keep` rules protect `AndromedaSecurePlugin`, `@CapacitorPlugin`, and `@PluginMethod`.

## 3. Production Database Migration Safety
- New migration `guide_state_v1` is strictly **additive** (`CREATE TABLE IF NOT EXISTS guide_state_sync`).
- Existing tables, encrypted payloads, `DEEP_PROFILE_ENCRYPTION_KEY`, and user data are untouched.
- Required before updating prod: follow `docs/FOR_FRIEND.md` (`VACUUM INTO` backup outside repo + separate encryption key backup + `tools/verify_backup_decrypt.mjs --check`).
- Rollback SQL:
  ```sql
  DROP TABLE IF EXISTS guide_state_sync;
  DELETE FROM migration_history WHERE id = 'guide_state_v1';
  ```

## 4. Open External Blockers
- Physical Android & iOS Safari device testing.
- External release keystore & Play Store package ID decision.
- External `google-services.json` for FCM Push (optional).
- Clinical/legal sign-off before changing `CARE_MINORS_ENABLED=false`.
- Manual server rollout on `yayca.duckdns.org` (`docs/FOR_FRIEND.md`).
