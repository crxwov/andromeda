# ANDROMEDA Android — Architecture & ADR-ANDROID-001

## 1. Existing Ecosystem Baseline (Commit `6948df5`)
- **Frontend:** React 19, TypeScript 5.7, Vite 6.0, Three.js 0.188 WebGL (`LifeRings3D`, `ObsidianHeroCanvas`, `ASTROCORTEX`, `SpaceShowcaseCanvas`), `ANDROMEDA GUIDE` (`WelcomeExperience`, `GuidedTour`, `HelpCenter`, 10 hints).
- **Backend:** Express 4 + SQLite (`node:sqlite`, encrypted payloads with `DEEP_PROFILE_ENCRYPTION_KEY`, `startupGuard.ts`), routes `/api/*`, `/v1/*`, `/v2/*`, optional Gemini AI via `@google/genai`, `CARE_MINORS_ENABLED=false` by default.
- **Pre-existing Mobile Scaffold:** `@capacitor/core`, `@capacitor/android`, `@capacitor/cli` (`^9.2.1`), `@capacitor/local-notifications`, `@capacitor/push-notifications`, `android/` Gradle project (`AGP 9.4.1`, `minSdk 26`, `compileSdk 37`, `targetSdk 37`).

## 2. ADR-ANDROID-001: Technology Selection
| Option | Reuse of Logic & WebGL | Security & Native Control | Maintenance / Cost | Verdict |
|---|---|---|---|---|
| Raw WebView wrapper | High | **Low** (plaintext storage, cleartext HTTP, no `FLAG_SECURE`, no Keystore) | Low | Rejected |
| **Hardened Capacitor 9 + Native Java Plugin (`AndromedaSecure`)** | **100%** (same React 19/TS/Three.js/Guide/API contracts) | **High** (Android Keystore AES-256-GCM, `FLAG_SECURE`, HTTPS-only `network_security_config`, `allowBackup=false`, logout cache wipe, hardware Back) | **Low** (single codebase parity with Web) | **CHOSEN** |
| React Native / Expo | Low–Medium (Three.js shaders & 136 KB `UniverseView` rewritten) | High | High (dual UI, divergent bugs) | Deferred |
| Kotlin + Jetpack Compose | Low (full rewrite of frontend, Guide, shaders, models) | Highest | Very High (duplicates entire client) | Deferred |

**Rationale:** Reusing the existing Capacitor 9 project with custom native security bridges preserves one unified domain model, prevents Web/Android divergence, keeps all WebGL scenes intact, and adds true hardware-backed Android security without duplicating the product.

## 3. Architectural Layers
1. **Presentation / Navigation:** Existing React 19 views + responsive mobile bottom bar / bottom sheets (`320–430 px`, `16px` mobile inputs, `safe-area-inset-*`) + `initNativeBackHandler`.
2. **Domain / Shared Types:** `shared/types.ts`, `shared/v2Types.ts`, `src/utils/andromedaGuide.ts`.
3. **API & Networking Layer:** `src/utils/api.ts`, `v1Api.ts`, `v2Api.ts` with `validateBackendUrl` (HTTPS-only outside localhost/`10.0.2.2`).
4. **Security Bridge Layer:** `src/utils/secureTokenVault.ts` ↔ `AndromedaSecurePlugin.java` (`AndroidKeyStore`, `AES/GCM/NoPadding`, `FLAG_SECURE`, `clearWebViewCache`).
5. **Demo / Capability Registry:** `src/utils/androidDemoEnv.ts` (`REAL | LOCAL | DEMO | UNAVAILABLE` honest classification, isolated `dp:android-demo:v1`).
6. **Spatial Rendering:** Existing Three.js WebGL scenes (`LifeRings3D`, `ObsidianHeroCanvas`, `Universe3DCanvas` lazy-loaded) with WebGL unavailable fallback text.
7. **Notifications:** `src/utils/nativeMobile.ts` (`LocalNotifications`, `PushNotifications`, privacy-safe wording, opt-in permissions only).
8. **CI Build:** `.github/workflows/android-build.yml` (`ubuntu-latest`, Java 21, Android SDK, `npx cap sync android`, `./gradlew assembleDebug`, APK SHA-256 verification).

## 4. Compatibility Contract
- Single backend user identity (`accountId`, `allowedProfileIds`), zero separate Android accounts.
- `server/index.ts` CORS allowlist now explicitly accepts `https://localhost`, `capacitor://localhost`, `ionic://localhost` (fixing the real WebView blocker for `androidScheme: 'https'`) while rejecting prefix-spoofed origins like `http://localhost.evil.com`.
- Zero DB schema migrations required for Android V1.
