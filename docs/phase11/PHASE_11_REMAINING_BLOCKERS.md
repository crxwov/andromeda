# PHASE 11 — Remaining Blockers

Status: **`PHASE 11 COMPLETE WITH EXTERNAL BLOCKERS`**

| Blocker | Reason | Owner Action Needed |
| --- | --- | --- |
| Live FCM delivery | No `FCM_*` credentials or `google-services.json` | Add Firebase service account ENV vars + `google-services.json` |
| Live SMTP inbox delivery | No `SMTP_*` credentials | Configure `SMTP_*` + `EMAIL_OTP_ENABLED=true` |
| Live Gemini / OpenAI API | No `GEMINI_API_KEY` / `OPENAI_API_KEY` | Set server API key |
| Live Telegram Bot API | No `TELEGRAM_BOT_TOKEN` | Configure token from `@BotFather` |
| Live Web Push (HTTPS) | No live HTTPS browser session against deploy | Test after manual deploy to `yayca.duckdns.org` |
| Native iOS APNs | No `ios/` Capacitor target exists | Keep Safari PWA Web Push; add APNs only if native iOS app is built |
| Signed Android Release APK/AAB | No owner keystore or local JDK | Add signing secrets to GitHub Actions |
| Physical iPhone & Android QA | No devices/emulator locally | Run manual checklists from Phase 10 docs |
| User-facing TZ selector in Reminders | Optional UX enhancement | Add `timezone` column/field in Reminders UI later |
| Merging PR stack & prod deploy | Prohibited autonomously | Owner reviews/merges `main -> #14 -> ... -> #24 -> Draft #25`, deploys with `DEEP_PROFILE_SETUP_TOKEN` |
