# FINAL MOBILE READINESS — ANDROMEDA

Date: 2026-12-31

## 1. Automated Verification (Chromium CDP)

Tested across all 7 required viewports in `phase_final_scale_and_e2e.mjs`:
- `320×568` (mobile): overflow `0`
- `360×800` (mobile): overflow `0`
- `390×844` (mobile): overflow `0`
- `430×932` (mobile): overflow `0`
- `768×1024` (tablet): overflow `0`
- `1366×768` (desktop): overflow `-15` (none)
- `1920×1080` (desktop): overflow `-15` (none)

Also verified in Chromium mobile (`390×844`):
- `Ещё` bottom sheet opens, exposes all 8 secondary SOLO tabs (`Экосистема 2.0`, `Мышление`, `Жизнь`, `Навыки`, `Биометрия`, `Голос (архив)`, `Студия`, `Отчёты`), and closes cleanly on `Escape`.
- Universe toolbar shows search input, `Архив`, and `Список` toggles without horizontal overflow.
- `0` HTTP 5xx, `0` console errors, `0` page errors.

## 2. PWA & Service Worker

- `public/manifest.webmanifest` linked cleanly from `index.html`.
- `public/sw.js` (v3) excludes `/api/`, `/v1/`, `/v2/`, requests with auth headers, and `no-store`/`private` responses; purges stale caches on activate.
- iOS PWA note: NOT a native iOS app; Safari Add to Home Screen works via manifest + Apple Touch Icon + standalone CSS + safe-area insets.

## 3. Android (Capacitor 9.2.1)

- `applicationId`: `app.deepprofile.support`.
- Security: `FLAG_SECURE`, `allowBackup="false"`, `usesCleartextTraffic="false"`, `INTERNET`-only permission, ProGuard/R8 keep rules.
- Native back button: `MainActivity.java` emits `backbutton`, handled by `initNativeBackHandler` already wired in `src/App.tsx:868`.
- Gradle/AGP: AGP 9.4.1 / Gradle 9.8.2 / SDK 37.
- Minor visual note: `android/app/src/main/res/values/styles.xml:24` references raster `@mipmap/ic_launcher_foreground` for Android 12+ splash icon (may benefit from a padded adaptive inset drawable during release polish); `drawable-v24/ic_launcher_foreground.xml` is an unused stock asset.
- CI builds **Debug APK** on every code PR (verified green on PR #19–#22 and will run on this Draft PR).

## 4. Physical Device Checklists Required (NOT TESTED Locally)

- **iPhone / Safari iOS**: Install to Home Screen, verify standalone mode, Dynamic Island / Home Indicator safe areas, virtual keyboard over chat/forms, offline fallback, SW update reload, and `401` draft persistence.
- **Physical Android & Emulator (16/17)**: Install signed Release APK/AAB, verify hardware Back across modals/sheets, cold-start splash screen framing, keyboard resize, background/resume state retention, and `FLAG_SECURE` screenshot blocking.
