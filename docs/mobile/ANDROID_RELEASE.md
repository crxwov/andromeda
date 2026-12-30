# Android Release & Signing Guide (`ANDROMEDA`)

## Project Coordinates
- Framework: Capacitor 9 (`@capacitor/core`, `@capacitor/android`, `@capacitor/local-notifications`, `@capacitor/push-notifications`)
- `applicationId`: `app.deepprofile.support` (unchanged)
- `versionCode`: `2`
- `versionName`: `1.0.0`
- `minSdkVersion`: `26`
- `compileSdkVersion` / `targetSdkVersion`: `37`

## Security & Platform Enhancements Completed
- **Hardware Back & Predictive Back (`MainActivity.java`)**: wired `OnBackPressedCallback` (compatible with `android:enableOnBackInvokedCallback="true"` on Android 13–17) to dispatch cancelable `backbutton` event to JS overlays/tabs, then fall back to `webView.goBack()`, then system exit.
- **Brand Icons & Splash**: replaced default Capacitor white/blue launcher icons and splash screens across all densities (`mipmap-{mdpi..xxxhdpi}`, `drawable/splash.png`, `drawable-{port,land}-{mdpi..xxxhdpi}/splash.png`) with Obsidian `#050507` ANDROMEDA assets. Configured `windowSplashScreenAnimatedIcon` in `values/styles.xml` and `#050507` adaptive background in `values/ic_launcher_background.xml`.
- **Hardened Security Invariants (retained & verified)**:
  - `android:allowBackup="false"`, `android:fullBackupContent="false"`, `android:dataExtractionRules="@xml/data_extraction_rules"`
  - `android:usesCleartextTraffic="false"`, release `network_security_config.xml` (`cleartextTrafficPermitted="false"`)
  - `FLAG_SECURE` enabled by default on `MainActivity`
  - `AndromedaSecurePlugin` hardware-backed Android Keystore `AES/GCM/NoPadding` vault
  - ProGuard keep rules for `AndromedaSecurePlugin` and `@CapacitorPlugin`
  - Permissions restricted strictly to `INTERNET` (no `RECORD_AUDIO`, no `CAMERA`, no `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`).
- **Signing Configuration (`android/app/build.gradle`)**: supports both local `android/app/keystore.properties` (gitignored) and CI environment variables (`ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`). Never commits keystores or passwords, and never substitutes debug signing for release.
- **CI Workflow (`.github/workflows/android-build.yml`)**:
  - Now triggers on `public/**` and `index.html` in addition to `android/**`, `src/**`, `shared/**`, `capacitor.config.ts`, `package*.json`.
  - Runs `aapt2 dump badging`, `apksigner verify --verbose --print-certs`, and `sha256sum` on Debug APK.
  - Builds signed Release APK + AAB **only** when the 4 `ANDROID_*` signing secrets are configured; cleans up temp keystore in `if: always()`.

## Building Locally
Local Windows host has Android SDK (`platforms/android-36`, `platforms/android-37.0`, `build-tools/36.0.0`, `build-tools/37.0.0`), but **no JDK installed locally**. CI builds the APK on Ubuntu with Java 21 (Temurin).

With JDK 21 installed:
```sh
npm ci
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

## Generating a Release Keystore (Owner Action Required)
Run outside the repository and store an encrypted backup:
```sh
keytool -genkeypair -v -keystore ~/andromeda-release.jks -alias andromeda -keyalg RSA -keysize 4096 -validity 10000
```
To enable automated signed Release APK + AAB builds in GitHub Actions, add these GitHub Secrets:
- `ANDROID_KEYSTORE_BASE64` (base64 of the `.jks` file)
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

Keep debug APK clearly separated from signed release APK / AAB. Until those secrets exist, **signed Release APK and AAB are BLOCKED**.
