# REMAINING_WORK — DEEP PROFILE 2.0

## Safe Local Engineering (Optional P2/P3)
1. Consolidate legacy `AssistantView.tsx` (`/api/assistant/*`) onto canonical `POST /v1/ai/assist` when live LLM key is connected.
2. Further decompose `src/components/UniverseView.tsx` (`977` LOC) and `server/modules/universe.ts` (`~1364` LOC) only if actively adding features.
3. Expand Playwright/multi-browser-context E2E for two simultaneous independent DUO browser sessions.
4. Add unit/component tests for React UI components directly (currently tested via Chrome CDP + API tests).

## Blocked Externally (Cannot Be Completed Locally)
- Live LLM evaluation, prompt-injection red-team.
- Production hosting, TLS, KMS/Vault, off-site backups, SMTP/OTP, FCM push.
- Hardware GPU 50k/100k WebGL frame profiling & physical mobile touch/VoiceOver/NVDA testing.
- Real closed-beta user testing, third-party pentest, legal/privacy counsel review, `<18` safeguarding certification.
