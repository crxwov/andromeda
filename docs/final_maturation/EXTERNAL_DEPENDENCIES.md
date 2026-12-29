# EXTERNAL_DEPENDENCIES — DEEP PROFILE 2.0

| Dependency | Missing Resource | Dependent Module | Local Readiness | Owner Action Required | Rough Cost Note |
| --- | --- | --- | --- | --- | --- |
| Live LLM API Key | Gemini / OpenAI-compatible API key | AI Core, Insights, Companion | Provider registry + `AI_OPERATIONAL_STATES` + safety/budget guards ready (`NOT_CONFIGURED`) | Provision key via env var (never commit) & run live eval | Usage-based |
| Production Hosting & Domain | Linux host/container + DNS | Full stack | Builds cleanly, runs locally on `127.0.0.1:3005` | Select provider, configure domain & reverse proxy | ~$5–40/mo MVP |
| HTTPS/TLS Certificates | Managed TLS / Let's Encrypt | Auth, cookies, WebPush | Headers & CORS checks present | Enable automatic TLS termination | $0 (Let's Encrypt) |
| External KMS / Vault | Managed key vault | `server/crypto.ts` | Local `.encryption.key` + `DEEP_PROFILE_PREVIOUS_KEYS` rotation fallback | Provision KMS envelope encryption before multi-tenant prod | Low–moderate |
| Off-site Encrypted Backups | Object storage mirror | Backup/DR | Local `VACUUM INTO` + SHA-256 restore drill verified | Configure encrypted off-site sync & retention | Low |
| SMTP / Email OTP | Transactional email relay | `emailOtp.ts` | Challenge API exists; live send unconfigured | Provision SMTP credentials | Free tier / low |
| Push (FCM / VAPID) | Production push keys | Notifications | WebPush/Capacitor deps present | Configure VAPID/FCM project keys | Free tier |
| Multimodal OCR/ASR/Video | External binaries / APIs | Memory 2.0 | Safe JPEG/PNG/WebP/PDF/TXT/MP3/WAV/WebM upload active | Decide whether to integrate OCR/ASR/video | Variable |
| Closed Beta Cohort & Pentest | Real users + security firm | QA & Security Gate | Synthetic suite `45/45` + CDP QA passed | Recruit cohort & schedule independent pentest | Variable |
| Legal / Clinical Review | Counsel & clinical reviewer | Privacy, Terms, `<18` CARE | Draft requirement checklists written; `CARE_MINORS_ENABLED=false` | Legal sign-off before public launch | Variable |
