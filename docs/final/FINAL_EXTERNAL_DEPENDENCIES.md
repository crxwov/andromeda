# FINAL EXTERNAL DEPENDENCIES — ANDROMEDA

Date: 2026-12-31

The following external credentials, devices, and manual actions cannot be provisioned or verified from the local repository environment:

1. **Production Deployment Credentials & Cutover**
   - Manual deploy by owner/friend to `https://yayca.duckdns.org/` following `docs/mobile/FRIEND_DEPLOYMENT_GUIDE.md`.
   - Mandatory initial `DEEP_PROFILE_SETUP_TOKEN` (live server reported `hasAccount: false` on last read-only check).
   - Preserve existing production SQLite DB and `DEEP_PROFILE_ENCRYPTION_KEY` untouched.
2. **SMTP Credentials (Email OTP)**
   - Required ENV vars: `SMTP_HOST`, `SMTP_PORT` (`587` STARTTLS or `465` implicit TLS), `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `EMAIL_OTP_ENABLED=true`.
   - Optional: `SMTP_TIMEOUT_MS`, `SMTP_STARTTLS`, `SMTP_REQUIRE_TLS` (defaults to `true` outside loopback).
3. **AI Provider API Keys**
   - Gemini (`GEMINI_API_KEY`) or OpenAI-compatible server endpoint configured via owner AI settings or ENV.
   - Verify default model name matches active provider catalog (current fallback string `'gemini-helium'` should be explicitly configured on deploy).
4. **Telegram Bot Token**
   - Live bot token from `@BotFather` configured in Reminders / server settings to test real webhook/polling, `/link`, and `403` unlink behavior.
5. **Web Push / Native FCM & APNs**
   - Web Push VAPID keys (auto-generated in DB or supplied via `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`) tested on real HTTPS origin.
   - For native push notifications: Firebase `google-services.json`, FCM HTTP v1 server adapter, and APNs credentials (currently `NOT_IMPLEMENTED` on server).
6. **Android Release Signing & JDK**
   - Local machine lacks JDK and owner release keystore (`.jks` / `.keystore`). Debug APK is built in GitHub Actions; Release APK/AAB requires owner keystore + signing env vars.
7. **Physical Devices & Emulators**
   - Real iPhone (Safari iOS standalone PWA, safe areas, keyboard, offline/SW update).
   - Real Android device & Android 16/17 emulator (hardware Back, splash framing, WebGL FPS, `FLAG_SECURE`).
8. **Clinical / Safety Approval for Minors**
   - Keep `CARE_MINORS_ENABLED=false` until formal legal/clinical protocol and verification are completed.
