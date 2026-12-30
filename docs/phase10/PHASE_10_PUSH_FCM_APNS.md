# PHASE 10 — Web Push, Android FCM HTTP v1 & iOS APNs

Modules: `server/pushService.ts`, `server/modules/fcmAdapter.ts`, `server/dataRegistry.ts`, `server/index.ts`.

## 1. Web Push (VAPID)

- Auto-generates and stores VAPID pair in SQLite if `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` are absent.
- Consent-gated (`proactive_checkin`) and suppressed on safety/quiet hours/logout/revocation.
- Strictly neutral payloads; deletes stale subscriptions on HTTP `404`/`410`; `schedulerTimer.unref?.()`.
- Added timezone-aware helper `resolveZonedDayAndMinutes(now, timeZone)` (`Intl.DateTimeFormat` with safe server-local fallback).
- Status: `IMPLEMENTED` / `INTEGRATED` / `SIMULATED` (live HTTPS browser delivery unverified locally).

## 2. Android FCM HTTP v1 (Implemented Without Firebase SDK Bloat)

- New zero-dependency `server/modules/fcmAdapter.ts`:
  - RS256 service-account JWT generation (`crypto.createSign('RSA-SHA256')`) and cached OAuth2 bearer exchange (`-60s` margin).
  - Enforces HTTPS on non-loopback `FCM_TOKEN_URL` / `FCM_API_BASE_URL`.
  - Android notification visibility set to `private` with neutral title/body/url/tag only.
  - Marks HTTP `404` / `UNREGISTERED` / `INVALID_ARGUMENT` as `unregistered` so `sendPushToProfile()` deletes stale tokens; clears OAuth cache on `401`.
- Additive `device_push_tokens` SQLite table (preserves `schemaVersion = guide_state_v2`), registered in `server/dataRegistry.ts` for automatic profile wipe.
- New routes:
  - `GET /api/push/devices` — returns masked tokens only (`xxxx...yyyy`), never raw tokens.
  - `POST /api/push/devices` — rate-limited, requires `proactive_checkin` consent, validates platform & token length, encrypts with AES-256-GCM + `blindIndex` dedup.
  - `DELETE /api/push/devices/:id` — profile-scoped revocation (`404` across profiles).
- Status: `IMPLEMENTED` / `INTEGRATED` / `SIMULATED` (verified with real RS256 keypair, mock OAuth + FCM responses, cache hit, `UNREGISTERED`). Live FCM requires `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`, and Android `google-services.json`.

## 3. iOS APNs (Honest Assessment)

- No `ios/` native Capacitor target exists in this repository.
- iOS users currently use **Safari PWA + Web Push**, NOT a native iOS app.
- Adding APNs HTTP/2 `.p8` sender before creating a native iOS target would be dead code; `GET/POST /api/push/devices` honestly reports `apnsSupported: false` and `sendPushToProfile()` counts `apnsSkipped` without claiming delivery.
- Status: `NOT_IMPLEMENTED` (justified by absence of native iOS target).
