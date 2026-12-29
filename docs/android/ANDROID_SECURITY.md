# ANDROMEDA Android — Security & Threat Model

## 1. Trust Boundaries
- Android WebView UI (`https://localhost`) ↔ Capacitor Native Bridge (`AndromedaSecurePlugin`) ↔ Android Keystore (`AES-256-GCM`).
- Android app ↔ Backend server (`HTTPS` + strict `CORS` allowlist + `x-auth-token` + server-side `x-profile-id` authorization).
- Local device storage (`andromeda_secure_vault` encrypted prefs, WebView cache, per-account `localStorage` guide/rings keys).

## 2. Hardening Implemented
| Threat | Mitigation | File |
|---|---|---|
| Plaintext token theft from `localStorage`/`SharedPreferences` | `x-auth-token` encrypted with hardware-backed `AndroidKeyStore` `AES/GCM/NoPadding` (256-bit key, random 12-byte IV, 128-bit GCM tag) | `AndromedaSecurePlugin.java`, `src/utils/secureTokenVault.ts` |
| Cleartext HTTP MITM on remote APIs | `cleartext: false` (`capacitor.config.ts`), `usesCleartextTraffic="false"`, release `network_security_config.xml` (`cleartextTrafficPermitted="false"`), runtime `validateBackendUrl()` blocking remote `http://` | `capacitor.config.ts`, `network_security_config.xml`, `secureTokenVault.ts` |
| Emulator dev convenience without weakening release | Cleartext allowed ONLY in `src/debug/res/xml/network_security_config.xml` for `10.0.2.2`, `127.0.0.1`, `localhost` | `android/app/src/debug/res/xml/network_security_config.xml` |
| Private screens leaked in task-switcher screenshots | `WindowManager.LayoutParams.FLAG_SECURE` enabled by default in `MainActivity.onCreate`, user-toggleable in Settings (`MemoryView`) | `MainActivity.java`, `AndromedaSecurePlugin.java` |
| Cloud/ADB backup extracting local tokens & caches | `android:allowBackup="false"`, `android:fullBackupContent="false"`, `android:dataExtractionRules="@xml/data_extraction_rules"` excluding root/file/db/sharedpref/external | `AndroidManifest.xml`, `data_extraction_rules.xml` |
| Remote WebView debugging in release | `webContentsDebuggingEnabled: false`, `allowMixedContent: false` | `capacitor.config.ts` |
| CORS bypass / broken Android `https://localhost` requests | Exact allowlist (`https://localhost`, `capacitor://localhost`, `ionic://localhost`) + strict non-prod `^http://(127.0.0.1|localhost)(:\d{1,5})?$` | `server/index.ts` |
| Residual data after sign-out | `clearSensitiveClientCacheOnLogout()` wipes in-memory token, Keystore vault (`clearAllSecrets`), and WebView cache/history/form data | `src/utils/api.ts`, `AndromedaSecurePlugin.java` |
| Over-privileged APK permissions | Only `android.permission.INTERNET` declared; no storage/mic/camera permissions | `AndroidManifest.xml` |
| Secrets embedded in APK | Zero AI API keys, zero `DEEP_PROFILE_ENCRYPTION_KEY`, zero signing keys in repo or bundle | `.gitignore`, `android/app/build.gradle` |
| IDOR / cross-account bleed | Server validates session + `allowedProfileIds`; client isolates guide, rings, and seed stage per `accountId:profileId` | `server/auth.ts`, `src/utils/andromedaGuide.ts` |
| Sensitive diary text in notifications | Generic calm notification body only (`"Время для короткой отметки дня, если сейчас удобно."`) | `src/utils/nativeMobile.ts` |
| Release signing key exposure | Optional external `keystore.properties` (gitignored) read at build time | `android/app/build.gradle` |

## 3. Residual Risks & Notes
- Certificate pinning is NOT enabled (would break user-configurable self-hosted servers; relies on Android system trust anchors).
- Biometric prompt gate (`BiometricPrompt`) is not yet added before unlocking an active persisted Keystore session.
- Rooted devices / physical memory dumps can still inspect runtime RAM while unlocked.
- Release keystore must be created and backed up outside Git by the owner.
