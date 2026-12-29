# ANDROMEDA Android — Developer Setup

## Prerequisites (for local builds on Windows / macOS / Linux)
- Node.js 20+ (repo tested on Node 24 in CI and Node 26 locally)
- JDK 21 (Temurin recommended; AGP 9.4.1 / Gradle 9 compatible)
- Android Studio (or Android SDK cmdline-tools) with `ANDROID_HOME` configured and Platform 37 + Build-Tools installed

## Quick Local Workflow
```powershell
npm ci
npm run build
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```
Connect Android emulator to local backend started with `HOST=0.0.0.0` (debug build allows `http://10.0.2.2:3001` via `android/app/src/debug/res/xml/network_security_config.xml`):
1. Open the app → `Настройки` → `Адрес серверного ядра`.
2. Enter `http://10.0.2.2:3001` and tap `Применить URL`.
3. Release builds strictly reject remote `http://` URLs and require `https://`.
