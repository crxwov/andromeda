# iOS PWA Implementation (`ANDROMEDA`)

## Overview
ANDROMEDA ships as a standards-based Progressive Web App (PWA) served from the same backend, authentication system, database, and privacy boundary as Web and Android. It is **not** a native iOS App Store build.

## Implemented Capabilities
- **Web App Manifest (`public/manifest.webmanifest`)**
  - `id: "/"`, `start_url: "/"`, `scope: "/"`, `dir: "ltr"`, `display: "standalone"`, `orientation: "any"`
  - `background_color: "#050507"`, `theme_color: "#050507"`, `lang: "ru"`
  - Separate PNG icons (`purpose: "any"` vs `purpose: "maskable"`):
    - `/icon.svg` (vector, `any`)
    - `/icon-192.png` (192x192 PNG, `any`)
    - `/icon-512.png` (512x512 PNG, `any`)
    - `/icon-maskable-512.png` (512x512 PNG, `maskable`, emblem inside inner 72% safe area)
- **Apple / iOS Safari Meta Tags (`index.html`)**
  - `viewport`: `width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content` (pinch-zoom remains enabled — no `user-scalable=no` or `maximum-scale=1`).
  - `mobile-web-app-capable="yes"`, `apple-mobile-web-app-capable="yes"`
  - `apple-mobile-web-app-status-bar-style="black-translucent"`
  - `apple-mobile-web-app-title="ANDROMEDA"`
  - `format-detection="telephone=no"`
  - `apple-touch-icon` 180x180 opaque dark PNG (`/apple-touch-icon.png`)
  - `theme-color="#050507"`
- **Service Worker (`public/sw.js`, `andromeda-shell-v3`)**
  - Purges legacy `deep-profile-shell-v2` cache on `activate`.
  - Strictly excludes `/api/`, `/v1/`, `/v2/`, `/downloads/`, cross-origin URLs, `Range` requests, requests carrying `Authorization` / `x-auth-token` / `x-profile-id`, and responses with `Cache-Control: no-store`, `private`, or `Content-Disposition: attachment`.
  - Precaches only public static shell assets and `/offline.html`.
  - Uses cache-first only for immutable Vite-hashed `/assets/*` bundles; network-first for navigation (falling back to `/offline.html`) and public static assets.
  - Never registers inside native Capacitor Android WebView (`isNativeMobile()`).
  - Checks for updates on `visibilitychange` (throttled to 60s) and shows a non-blocking update prompt (`SKIP_WAITING`).
  - Neutral push defaults (`title: "ANDROMEDA"`, `/icon-192.png`).
- **Offline Fallback (`public/offline.html`)**
  - Zero inline scripts (CSP `script-src 'self'` compliant), dark obsidian card, honest privacy message explaining private data is never cached.
- **Server Cache Headers (`server/index.ts`)**
  - `Cache-Control: no-cache` on `index.html`, `sw.js`, `offline.html`, and `manifest.webmanifest`.
  - `Content-Type: application/manifest+json; charset=utf-8` on `.webmanifest`.
- **iOS Mobile UX & Safe Areas (`src/styles/global.css`, `src/styles/obsidian.css`, `src/components/WelcomeSiteView.tsx`, `src/components/RemindersView.tsx`, `src/App.tsx`)**
  - `-webkit-tap-highlight-color: transparent`, `overscroll-behavior-y: none`, `touch-action: manipulation` on controls, `user-select: none` on controls only.
  - `scroll-padding-top` and mobile `scroll-padding-bottom` clear of fixed bars and Home Indicator.
  - Top/bottom/left/right `env(safe-area-inset-*)` padding for Dynamic Island, Home Indicator, and notched landscape phones.
  - Compact `max-height: 500px` landscape phone bar rules and `<= 380px` single-row Welcome header fix.
  - `font-size: 16px` minimum on mobile inputs/selects/textareas to prevent iOS Safari forced zoom.
  - History sync (`pushState`/`popstate`) for tab switching so Back / iOS edge-swipe navigates inside the app.
  - Honest iOS Safari `Share -> Add to Home Screen` instructions in `RemindersView.tsx`.

## Safari / iOS Installation Steps
1. Open `https://yayca.duckdns.org/` in Safari on iPhone/iPad.
2. Tap **Share**.
3. Select **Add to Home Screen**.
4. Launch ANDROMEDA from the Home Screen icon (opens in standalone mode).

## Honest Limitations (PWA vs Native iOS App)
- Web Push on iOS requires iOS 16.4+ and an installed Home Screen PWA (with user permission).
- No native background services, CallKit, HealthKit, or App Store distribution.
- Real iPhone hardware testing (Dynamic Island, virtual keyboard scroll, momentum scrolling, Safari Web Push) is **not yet performed** and remains in `docs/mobile/DEVICE_TESTING.md`.
