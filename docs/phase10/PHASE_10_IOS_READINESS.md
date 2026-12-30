# PHASE 10 — iOS Readiness (Safari PWA)

Important: ANDROMEDA on iOS is a **Safari Progressive Web App (PWA)**, NOT a native iOS app. No `ios/` Xcode/Capacitor target exists.

## Static & Manifest Audit

- `index.html`: `viewport-fit=cover`, `interactive-widget=resizes-content`, `apple-mobile-web-app-capable=yes`, `apple-mobile-web-app-status-bar-style=black-translucent`, `apple-mobile-web-app-title=ANDROMEDA`, `apple-touch-icon` (`180x180`), `manifest.webmanifest`.
- `public/manifest.webmanifest`: `display: "standalone"`, `start_url: "/"`, `scope: "/"`, dark theme/background (`#050507`), SVG + 192 + 512 + maskable 512 icons.
- `public/sw.js` (v3): excludes `/api/`, `/v1/`, `/v2/`, auth headers, and `no-store`/`private` responses; purges stale caches on activate.
- Draft survival: `401` expiry preserves unsaved `dp:draft:v1:*` drafts; explicit logout clears all client cache and drafts.

## Verification Status

- `BROWSER_E2E_VERIFIED`: Chromium responsive checks (`320×568`–`1920×1080`, `0` overflow), standalone manifest, SW privacy policy.
- `PHYSICAL_DEVICE_VERIFIED`: `NOT_TESTED` (no physical iPhone or iOS Simulator available on Windows host).

## Physical iPhone Manual Checklist

1. Open `https://yayca.duckdns.org/` in Safari -> Share -> Add to Home Screen.
2. Launch from Home Screen icon; confirm standalone chrome, Dynamic Island / Home Indicator spacing, dark status bar.
3. Log in, navigate Universe / Goals / Assistant / Calendar, verify virtual keyboard does not cover active input.
4. Type draft in Assistant/Goals, switch to another app and back, reload -> confirm draft persists.
5. Toggle Airplane Mode -> confirm offline fallback without leaking private API responses into CacheStorage.
6. Log out -> confirm private state and drafts clear cleanly.
