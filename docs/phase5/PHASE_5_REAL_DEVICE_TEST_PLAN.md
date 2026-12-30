# PHASE 5 — Real Device Test Plan (Android & iOS)

Date: 2026-12-30
Current physical device status: **NOT VERIFIED** (no physical iPhone, physical Android phone, AVD emulator, or local JDK available in the workspace).
Automated headless Chrome checks do **NOT** replace any step below.

## 1. Prerequisites

- Production updated manually to merged `main` (with valid HTTPS/TLS on `https://yayca.duckdns.org/`).
- Test accounts created via `DEEP_PROFILE_SETUP_TOKEN` (owner) and a single-use invite (partner B) — do NOT test DUO termination on real personal data.
- Android Debug APK for testing: `https://github.com/crxwov/andromeda/releases/tag/v1.0.0-debug-32d4289` (or newer CI artifact built from merged `main`). Application ID: `app.deepprofile.support`.

## 2. iOS Safari PWA Test Matrix (iPhone, iOS 16.4+)

| # | Steps | Expected Result | Pass/Fail |
| --- | --- | --- | --- |
| I1 | Open `https://yayca.duckdns.org/` in Safari | Welcome renders cleanly with zero horizontal scroll; Obsidian dark `#050507` theme | `[ ]` |
| I2 | Tap Share -> Add to Home Screen | Name defaults to `ANDROMEDA`; custom Obsidian icon (`apple-touch-icon.png`) shown | `[ ]` |
| I3 | Launch from Home Screen icon | Opens in standalone mode (no Safari address bar); status bar translucent dark | `[ ]` |
| I4 | Rotate portrait <-> landscape | Dynamic Island / notch / Home Indicator never overlap buttons or bottom nav | `[ ]` |
| I5 | Tap text inputs in Goals / Assistant / Login | Page does NOT unexpectedly auto-zoom; keyboard does not hide submit button | `[ ]` |
| I6 | Log in, browse 5 tabs, switch to another app for 2 min, return | Session persists; state restored without blank screen | `[ ]` |
| I7 | Enable Airplane Mode, reload Home Screen app | Branded `/offline.html` loads cleanly; zero cached private API responses | `[ ]` |
| I8 | Restore network, deploy a minor update, background & foreground app | Service Worker update banner appears without breaking active input | `[ ]` |
| I9 | Log out | All private data clears immediately; Back does not reveal prior screen data | `[ ]` |

Honest iOS PWA limits: No native Apple HealthKit/background audio/CallKit; Web Push works only when installed to Home Screen on iOS 16.4+.

## 3. Android APK Test Matrix (Physical Device or Emulator, Android 14/16/17)

| # | Steps | Expected Result | Pass/Fail |
| --- | --- | --- | --- |
| A1 | Install Debug APK via `adb install` or file manager | Package `app.deepprofile.support`, `versionCode 2`, `versionName 1.0.0`, custom icon & Obsidian splash | `[ ]` |
| A2 | Launch app, enter backend URL (HTTPS) if prompted | Rejects plain `http://` external URLs; connects to `https://yayca.duckdns.org/` | `[ ]` |
| A3 | Press hardware/gesture Back across views & modals | Closes modal/steps back through history; exits cleanly only at root (`OnBackPressedCallback`) | `[ ]` |
| A4 | Background app, switch apps, kill from Recents, reopen | Reopens cleanly; session token vault restores or prompts login cleanly | `[ ]` |
| A5 | Check app permissions in Android Settings | NO microphone, NO location, NO camera permissions requested | `[ ]` |
| A6 | Open `UniverseView` (2D + 3D) and scroll rapidly for 2 minutes | Smooth rendering, no ANR, no WebGL crash, acceptable battery/thermals | `[ ]` |
| A7 | Enable Airplane Mode, save an offline draft, reconnect | Draft stays queued until online; syncs cleanly once without duplicates; `401` halts without deleting drafts | `[ ]` |
| A8 | Take screenshot on auth screen | Blocked by `FLAG_SECURE` | `[ ]` |
| A9 | Full DUO cycle with Account A (Android) + Account B (iOS/web) | Create invite -> accept -> confirm -> shared note -> revoke/close -> SOLO untouched | `[ ]` |
| A10 | Check notifications (once VAPID/FCM configured) | Neutral text only (`ANDROMEDA · Напоминание`), zero diary fragments | `[ ]` |

## 4. Release Signing (Android Signed APK / AAB)

Owner steps (do NOT commit keystore or passwords):
1. Generate keystore locally: `keytool -genkey -v -keystore andromeda-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias andromeda`.
2. Back up `.jks` and passwords offline in a password manager (losing it prevents future app updates).
3. Add GitHub Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) or local `android/keystore.properties` (gitignored).
4. Re-run `Android APK Build` workflow to produce signed Release APK and AAB.
