# WHAT_IS_MISSING — DEEP PROFILE 2.0 (Prioritized)

- **A. Missing Code**: Video/OCR/ASR pipelines (`DEF-P01-04`, P2, external deps). No critical local code gaps remain for MVP/internal testing.
- **B. Incomplete Functionality**: Live AI replies (`NOT_CONFIGURED` until key supplied); live email OTP & remote push delivery.
- **C. UX/UI Deficiencies**: Real screen-reader (NVDA/VoiceOver) audit & physical smartphone gesture testing pending; `AssistantView` still on legacy `/api/assistant/*`.
- **D. Security Requirements**: External KMS/Vault, production TLS/HSTS, independent third-party penetration test.
- **E. Performance Requirements**: Real hardware GPU profiling at 50k/100k WebGL stars; multi-node Postgres migration if scaling past single-node SQLite (~10–50 concurrent users).
- **F. Testing Gaps**: Simultaneous two-browser-session DUO E2E; live LLM quality/hallucination eval suite.
- **G. AI Provider Requirements**: API key, billing limits, prompt-injection red-team against real model outputs.
- **H. Infrastructure Requirements**: Staging/prod host, domain, TLS, off-site encrypted backup target, uptime/error monitoring.
- **I. Legal & Compliance**: Privacy Policy, Terms of Service, data retention/deletion policy legal review; safeguarding/clinical certification for `CARE_MINORS_ENABLED` (keep `false`).
- **J. Product Decisions Needed**: Choice of LLM vendor & budget, hosting provider, whether OCR/ASR/video are required for v2 launch, whether to commit/push local changes (`120` dirty files).
- **K. External Services & Costs**: Hosting, domain, LLM API tokens, optional SMTP/storage/monitoring, external pentest/legal fees.
- **L. Deferred (Do Not Build Yet)**: `CARE` minors activation (`<18`), multi-region HA cluster before beta validation, automated third-party profiling.
