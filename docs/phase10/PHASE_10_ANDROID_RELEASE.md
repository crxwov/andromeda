# PHASE 10 — Android Release Readiness

## Local Toolchain Check

- `java`: `MISSING`
- `javac`: `MISSING`
- `adb`: `MISSING`
- `emulator`: `MISSING`
- `ANDROID_HOME`: `MISSING`
- Release keystore: `MISSING` (no random/fake keystore created).

## Gradle & Workflow Audit (`.github/workflows/android-build.yml`, `android/app/build.gradle`)

- `applicationId`: `app.deepprofile.support`, `versionCode 2`, `versionName "1.0.0"`.
- Security invariants enforced automatically before Gradle build: `allowBackup="false"`, `usesCleartextTraffic="false"`, `cleartextTrafficPermitted="false"`, `FLAG_SECURE`, `OnBackPressedCallback`, `AES/GCM/NoPadding` (`AndromedaSecurePlugin`), R8 keep rules, no `RECORD_AUDIO`/location/`CAMERA`.
- Release build type enables `minifyEnabled true` and `shrinkResources true`.
- Optional signed Release APK + AAB job activates ONLY when all 4 GitHub Secrets exist (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`), verifies with `apksigner`, emits SHA-256 checksums, and always deletes the temporary keystore file (`if: always()`).
- Optional `google-services.json` is safely skipped when absent (FCM plugin not applied until added).

## Owner Steps to Build Signed Release APK/AAB

1. Generate upload keystore locally (store offline, never commit):
   `keytool -genkey -v -keystore andromeda-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias andromeda`
2. Base64-encode it and add all 4 GitHub Actions secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`).
3. Re-run `Android APK Build` workflow (`workflow_dispatch`) -> download `andromeda-signed-release` artifact (APK + AAB + SHA-256).
4. Keep Debug APK separate from Release builds; never publish unverified builds to Google Play.
