# ANDROMEDA Android — Release Engineering & Installation

## 1. Build Identifiers (Current Demo)
- `applicationId`: `app.deepprofile.support` (kept matching existing Capacitor config; **propose renaming to a final permanent reverse-domain ID such as `app.andromeda.universe` before any Play Store submission**, because Play Store IDs cannot be changed after publish).
- `appName`: `ANDROMEDA`
- `minSdkVersion`: `26` (Android 8.0+) — required for stable WebView modern CSS/JS & hardware Keystore AES-GCM.
- `compileSdkVersion` / `targetSdkVersion`: `37` (inherited from `android/variables.gradle`).
- `versionCode`: `1`, `versionName`: `1.0.0-demo`.

## 2. Automated Debug APK Build (GitHub Actions)
- Workflow: `.github/workflows/android-build.yml` (no secrets, no prod deploy).
- Runs: `npm ci` → `npm run build` → `npx cap sync android` → security grep invariants → `./gradlew assembleDebug --no-daemon` → verifies APK size & SHA-256 → uploads artifact **`andromeda-debug-apk`** (`retention-days: 14`).
- Expected APK path inside Gradle workspace: `android/app/build/outputs/apk/debug/app-debug.apk`.

## 3. Local Debug / Release Build Commands
```powershell
npm ci
npm run build
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```
For signed **Release APK / AAB** (do NOT commit keystore or passwords):
```sh
keytool -genkey -v -keystore ~/andromeda-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias andromeda
# Create gitignored android/keystore.properties with storeFile, storePassword, keyAlias, keyPassword
cd android
./gradlew assembleRelease bundleRelease
```

## 4. Installing Debug APK on a Physical Android Phone
1. Download `andromeda-debug-apk` artifact from GitHub Actions (`app-debug.apk` + `android-apk.sha256`).
2. Verify checksum if desired (`sha256sum app-debug.apk`).
3. Transfer to Android device (USB or private download), allow "Install unknown apps" for your file manager/browser, install **ANDROMEDA**.
4. In Settings (`Настройки → Адрес серверного ядра`), enter your **HTTPS** backend URL (remote `http://` is blocked in release builds). For emulator debug builds, `http://10.0.2.2:3001` works.
