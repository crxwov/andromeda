# PHASE 10 — Remaining Blockers

Overall Phase 10 Status: **`PHASE 10 COMPLETE WITH EXTERNAL BLOCKERS`**

| Blocker | Category | Exact Requirement to Unblock |
| --- | --- | --- |
| Live SMTP delivery | External Credentials | Provide `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `EMAIL_OTP_ENABLED=true` and run a smoke OTP send |
| Live Gemini / OpenAI calls | External Credentials | Provide `GEMINI_API_KEY` or `OPENAI_API_KEY` + verified model name |
| Live Telegram Bot API | External Credentials | Provide `TELEGRAM_BOT_TOKEN` from `@BotFather` and test `/link` + unlink + `403` |
| Live Web Push on HTTPS origin | Environment / Device | Test browser subscription + receipt + revoke on `https://yayca.duckdns.org/` after manual deploy |
| Live Android FCM HTTP v1 | External Credentials | Provide `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`, and `android/app/google-services.json` |
| Native iOS APNs | Architecture / Apple Account | No `ios/` target exists; only needed if a native Capacitor iOS app is later created |
| Signed Android Release APK/AAB | Keystore / Toolchain | Provide owner keystore secrets in GitHub Actions (and JDK locally if building offline) |
| Physical iPhone & Android QA | Hardware | Run manual checklists in `PHASE_10_ANDROID_RELEASE.md` / `PHASE_10_IOS_READINESS.md` |
| Production deploy & PR merges | Owner Approval | Merge `#14 -> ... -> #23 -> Draft #24` in order; deploy manually per `docs/mobile/FRIEND_DEPLOYMENT_GUIDE.md` with `DEEP_PROFILE_SETUP_TOKEN` |
