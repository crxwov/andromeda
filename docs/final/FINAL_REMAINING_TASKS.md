# FINAL REMAINING TASKS — ANDROMEDA

Date: 2026-12-31

| Item | Category | Status | Reason / Next Step |
| --- | --- | --- | --- |
| Merge stacked PRs `#14 -> #15 -> #16 -> #17 -> #18 -> #19 -> #20 -> #21 -> #22 -> Draft PR #23` | Git / Release | `AWAITING_OWNER_APPROVAL` | Prohibited from merging autonomously; owner reviews and merges in order |
| Production deployment to `https://yayca.duckdns.org/` | Ops | `BLOCKED_BY_EXTERNAL_DEPENDENCY` | Prohibited from touching prod; follow `docs/mobile/FRIEND_DEPLOYMENT_GUIDE.md` with `DEEP_PROFILE_SETUP_TOKEN` |
| Live SMTP inbox delivery test | Integration | `BLOCKED_BY_EXTERNAL_DEPENDENCY` | Adapter implemented & mock-tested; supply live `SMTP_*` ENV vars and run smoke test |
| Live Gemini/OpenAI API verification + 429/5xx retry/backoff + strict JSON-schema validation | AI | `PARTIAL` / `BLOCKED_BY_EXTERNAL_DEPENDENCY` | Core orchestration & error handling solid; needs live API key + optional retry/schema validator |
| Live Telegram Bot API verification | Integration | `BLOCKED_BY_EXTERNAL_DEPENDENCY` | Hardened in code; requires real bot token |
| Native Android FCM / iOS APNs server transport | Integration | `NOT_IMPLEMENTED` | Needs `google-services.json`, APNs key, and server sender module |
| Signed Android Release APK/AAB | Mobile | `BLOCKED_BY_EXTERNAL_DEPENDENCY` | Requires owner keystore + JDK |
| Physical iPhone & Android device testing | QA | `NOT_TESTED` | No physical phones or Android 16/17 emulator attached |
| `Universe3DCanvas` incremental buffer updates (avoid WebGL teardown on highlight changes) | Performance | `P2_BACKLOG` | Defer until tested visually on real GPU/device to avoid breaking shaders |
| Plaintext secondary DB columns (`habits_answers.choice_label`, `ai_messages.suggested_goal_title`, `evidence_basis`, `question_prompt`) | Security | `P2_BACKLOG` | Backward-compatible migration recommended after launch |
| `AssessmentView` guard before jumping to report past `L_safety_suicidality` (`l01`–`l08`) | Safety UX | `P2_BACKLOG` | Currently non-skippable sequentially; add explicit safety confirmation prompt on early report generation |
| Prune verified zero-import components (`AmbientCosmosShader`, `AndromedaOnboarding`, `AntinomiesView`, `ConstellationMap`, `CosmicCard`, `OrbitWavesShader`) | Tech Debt | `P2_BACKLOG` | Safe cleanup after owner approves PR stack |
| Android 12+ adaptive inset splash icon (`styles.xml:24`) | Mobile Polish | `P2_BACKLOG` | Replace raster reference with inset XML drawable to prevent clipping |
| `CARE_MINORS_ENABLED` safety gate | Clinical | `DISABLED_BY_SAFETY_FLAG` | Keep `false` until dedicated clinical review |
