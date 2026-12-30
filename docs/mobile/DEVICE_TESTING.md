# Device & Automated Testing Report (`ANDROMEDA`)

## Distinction of Test Environments
Tests are strictly separated into:
1. **Automated Unit / Integration / Security Tests (`npm test`)** — Node.js test runner + SQLite + isolated HTTP servers.
2. **Headless Chromium CDP Emulation** — desktop Chrome emulating mobile viewports (NOT Safari WebKit, NOT Android WebView, NOT physical devices).
3. **Android Emulator** — not available on this host (no JDK / AVD image configured).
4. **Physical iOS / Android Devices** — not available in this session.

## Automated Tests Executed
- `npm run build` (`vite build && tsc --noEmit`) — PASS.
- `npm test` — initial run 91/92 PASS (one assertion expected `retention-days: 14` in `.github/workflows/android-build.yml`); fixed workflow retention back to `14` and re-verified (`total_hardening.test.mjs`, `mobile_pwa_platform.test.mjs`, `android_ecosystem.test.mjs`, `release_readiness.test.mjs` — 15/15 PASS). Full suite also runs on GitHub CI.
- `npm audit` — 0 vulnerabilities.
- `npm audit --omit=dev` — 0 vulnerabilities.
- `git diff --check` — 0 issues.
- `npx cap sync android` — PASS (`@capacitor/local-notifications@9.0.1`, `@capacitor/push-notifications@9.0.3`).

## Headless Chromium CDP 10-Viewport + Landscape Sweep
Tested against live built `dist/` served by `server/index.ts` (isolated temp SQLite + encryption key):
- Viewports: `320x568`, `375x667`, `390x844`, `393x852`, `402x874`, `430x932`, `768x1024`, `1024x768`, `1280x720`, `1920x1080` — `overflowX: false` on all 10.
- Landscape phone `844x390` — `overflowX: false`.
- PWA metadata verified: `apple-mobile-web-app-capable=yes`, `apple-mobile-web-app-status-bar-style=black-translucent`, `apple-mobile-web-app-title=ANDROMEDA`, `apple-touch-icon=/apple-touch-icon.png`, `manifest=/manifest.webmanifest`, `theme-color=#050507`, zoom not disabled.
- Service Worker registered (`swCount: 1`, `cacheKeys: ["andromeda-shell-v3"]`, zero leaked `/api/`, `/v1/`, `/v2/`, or `/downloads/` entries in CacheStorage).
- Visual screenshot inspection caught a real header overlap on `320x568` (`WelcomeSiteView` actions colliding with `ВИД` toggle) — fixed via compact `<= 380px` single-row rule in `src/styles/obsidian.css` and `src/components/WelcomeSiteView.tsx`.
- Console errors: `0`. JS exceptions: `0`.

## Manual Verification Still Required (Physical Hardware / Emulator)
- Physical iPhone (iOS 16.4+ / latest Safari):
  - `Share -> Add to Home Screen` icon appearance and standalone launch.
  - Dynamic Island / notch / Home Indicator spacing in portrait and landscape.
  - Software keyboard resize and scroll-into-view on auth, diary, and AI inputs.
  - Edge-swipe Back navigation and session persistence after switching apps.
  - Web Push permission & delivery from installed Home Screen PWA (if VAPID configured).
- Physical Android 16 / Android 17 hardware & emulator:
  - Install Debug APK (and signed Release APK once keystore secrets are added).
  - Verify `FLAG_SECURE` blocks task-switcher screenshots and previews.
  - Verify hardware/gesture Back dismisses overlays -> tabs -> exits cleanly.
  - Verify cold launch splash screen and launcher icon.
  - Verify `SOLO`, `DUO`, `Universe`, `Memory`, `Calendar`, `Analytics`, and auth lifecycle on unstable network.
  - Verify WebGL / Astrocortex frame stability and memory cleanup across tab switches.
