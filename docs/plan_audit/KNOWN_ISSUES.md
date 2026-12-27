# KNOWN_ISSUES & BETA_EXIT_CRITERIA — DEEP PROFILE 2.0 RC2

## Open External Blockers (Prevent Production Release)
1. **Live AI Provider (`PROMPT 14`)**: No external LLM API key configured; server returns honest `AI_NOT_CONFIGURED` (`503`).
2. **Production Infrastructure (`PROMPT 15`)**: No TLS/HTTPS host, DNS, KMS/Vault, off-site encrypted backup target, SMTP/OTP provider, or FCM/WebPush production keys.
3. **Real Closed Beta Users (`PROMPT 18`)**: No human beta cohort tested yet; only synthetic tests and automated Chrome CDP QA completed.
4. **Independent Security & Legal Review (`PROMPT 11` / `20`)**: Third-party penetration test, formal Privacy Policy/Terms legal sign-off, and legal/clinical certification before enabling `CARE_MINORS_ENABLED` (currently `false`).
5. **Multimodal OCR/ASR/Video (`DEF-P01-04`)**: Video processing, OCR, and speech-to-text require external pipelines/APIs.
6. **Hardware GPU 50k/100k Stress Test (`PROMPT 13`)**: Only SwiftShader WebGL + CPU scans measured.

## Closed Code Defects
- `DEF-P01-02`, `DEF-P01-06`, `DEF-P01-01` (app-level wipe), `DEF-P11-01..04`, Digital Twin PATCH AI self-promotion guard, `v1/hypotheses` GET/DELETE + Knowledge Engine sync, Universe merge edge dedup, DUO agreement termination DELETE, BRIDGE 6-direction + epoch check on approve, Deep Agent `approve` blocked on cancelled/completed tasks.
