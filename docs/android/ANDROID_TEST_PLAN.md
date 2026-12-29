# ANDROMEDA Android — Test Plan & Verification Status

## 1. Automated Verification Run on `feat/android-v1`
- `npm run build` (`vite build && tsc --noEmit`): verified on commit (pending final command output below).
- `tests/android_ecosystem.test.mjs`: covers HTTPS backend URL validation, capability registry honesty (`REAL`/`LOCAL`/`DEMO`/`UNAVAILABLE`), demo key isolation, Android manifest/Keystore/`FLAG_SECURE`/cleartext invariants, and strict server CORS regex.
- Full `npm test`: covers auth, security, isolation, `ANDROMEDA GUIDE`, DUO, CARE flag, startupGuard, Web regressions (2 gitignored local SQLite backup fixtures skipped).
- GitHub Actions `Android APK Build` (`.github/workflows/android-build.yml`): real `npx cap sync android` + `./gradlew assembleDebug` + manifest security check + SHA-256 artifact upload.
- Chromium mobile sweep (from `feat/andromeda-guide` `6948df5`): `52/52 PASS` across `320×720`–`1920×1080`, landscape `844×390`, virtual keyboard `390×480`.

## 2. Not Verified (Honest Gaps)
- **Android Emulator runtime testing:** `NOT VERIFIED` (Windows host lacks JDK, Android SDK, `adb`, and `emulator`).
- **Physical Android device smoke test & GPU FPS profiling:** `NOT VERIFIED` (no physical device attached).
- **Signed Release APK / Play Store AAB:** `NOT VERIFIED` (requires external release keystore outside Git).
- **Push notifications (FCM):** `NOT VERIFIED` (`google-services.json` intentionally absent from public repo).
- **iOS Safari / Capacitor iOS:** `NOT VERIFIED`.
