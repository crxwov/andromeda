# THREE_AREA_REMAINING_WORK

- Physical GPU WebGL frame profiling at 50k/100k rendered objects (only software SwiftShader + CPU transforms measured).
- Manual screen-reader audits (NVDA / VoiceOver) and `axe-core` scan (not installed locally).
- Physical iOS/Android touch gesture validation and two-physical-device DUO session test.
- Optional: pass `--test-concurrency=1` or separate browser-E2E npm script so 3 parallel headless Chrome instances never contend for CPU during `npm test`.
- External release gates unchanged: live LLM key, staging/prod hosting, TLS, KMS/Vault, off-site backup, SMTP/FCM, pentest, legal review, `CARE_MINORS_ENABLED=false`.
