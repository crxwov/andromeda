# ANDROMEDA — Android Verification Report

## 1. Authoring Host Toolchain (Factual)
- OS: Windows, Node `v26.15.1`, npm `11.21.3`.
- **Absent locally:** JDK (`java`/`javac`), `ANDROID_HOME`/`ANDROID_SDK_ROOT`, `adb`, `gradle`, `sdkmanager`, Android emulator, physical Android device.

## 2. CI Build Verification (Real Gradle on Linux)
- Workflow: `.github/workflows/android-build.yml` (`ubuntu-latest`, Node 24, Java 21 via `actions/setup-java@v5`, preinstalled `sdkmanager`).
- Steps verified in CI: `npm run build` → `npm test` → `npx cap sync android` → security manifest/Keystore/ProGuard grep → `./gradlew assembleDebug --no-daemon` → APK SHA-256 verification → artifact upload (`retention-days: 14`).
- Note on `android/capacitor.settings.gradle`: left pointing to clean `../node_modules/...` (Linux CI safe).
- Prior PR #8 APK (`9bcc6e9`, CI `#52599750983`): `7.28 MB`, SHA-256 `0ab7cb0d8817f6c2ae0a5cf142035259618cd2767e22063eed7dffb44f804033`. PR #9 CI run (`actions/setup-java@v5`) is recorded directly on PR #9 after push.

## 3. Security Configuration Review (Static)
- `capacitor.config.ts`: `appName: 'ANDROMEDA'`, `androidScheme: 'https'`, `cleartext: false`, `allowMixedContent: false`, `webContentsDebuggingEnabled: false`, `backgroundColor: '#050507'`.
- `AndroidManifest.xml`: `allowBackup="false"`, `fullBackupContent="false"`, `usesCleartextTraffic="false"`, `dataExtractionRules="@xml/data_extraction_rules"`, `enableOnBackInvokedCallback="true"`, `windowSoftInputMode="adjustResize"`, only `android.permission.INTERNET` declared.
- `network_security_config.xml`: release HTTPS-only (`cleartextTrafficPermitted="false"`); debug-only override in `src/debug/res/xml/network_security_config.xml` permits `10.0.2.2`, `127.0.0.1`, `localhost`.
- `AndromedaSecurePlugin.java`: `AndroidKeyStore` AES-256-GCM token encryption, synchronous `.commit()` on delete/logout wipe, `FLAG_SECURE` default-on in `MainActivity.java`, `clearWebViewCache()`.
- `proguard-rules.pro`: preserves `AndromedaSecurePlugin`, `@CapacitorPlugin`, `@PluginMethod`.
- `server/index.ts`: strict CORS allowlist includes `https://localhost`, `capacitor://localhost`, `ionic://localhost`.

## 4. Not Verified (Requires Physical Device or Android SDK Host)
- Android 16 / Android 17 emulator runtime execution.
- Physical device cold-start timing, touch/3D WebGL FPS, hardware Back button feel, `FLAG_SECURE` screenshot blocking, software keyboard resizing, offline toggle.
- Signed Release APK / Play Store AAB (requires external keystore).
- FCM push notifications (requires external `google-services.json`).
