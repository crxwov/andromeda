# PHASE 8 — Test Coverage Matrix

Date: 2026-12-31
Full suite: **`CARE_MINORS_ENABLED=false npm test` -> 118 / 118 PASS (`fail 0`, `skipped 0`, 52.0 s)**.

| Area | Automated Test File | Classification |
| --- | --- | --- |
| Clean install / migrations (`guide_state_v2`) | `tests/phase8_api_integrity.test.mjs`, `tests/readiness_hardening.test.mjs` | `VERIFIED` |
| API CRUD (Goals, Calendar, Tracker, Universe, Memory, Assistant) | `tests/phase8_api_integrity.test.mjs` | `VERIFIED` |
| Multi-account & profile isolation + logout revocation | `tests/phase8_profile_isolation.test.mjs`, `tests/phase4_real_world_simulation.test.mjs` | `VERIFIED` |
| Concurrency (parallel owner register, double BRIDGE execute race, `loadEpochRef`, OTP tx) | `tests/phase8_concurrency.test.mjs` | `VERIFIED` |
| Offline recovery (idempotent replay, stale `409`, deleted `409`, `401` halt) | `tests/phase8_offline_recovery.test.mjs` | `VERIFIED` |
| Security regression (GCM nonce/auth tag, zero DOM sinks, zero compat scores, P2 #A/#B guards) | `tests/phase8_security_regression.test.mjs` | `VERIFIED` |
| Guidance Engine (12 scenarios, 154/154 tailored questions, v2 sync, E2E) | `tests/phase6_guidance_system.test.mjs`, `tests/phase6_1_guidance_deep.test.mjs`, `tests/andromeda_guide.test.mjs` | `VERIFIED` |
| First User Journey, drafts & logout wipe | `tests/phase7_first_user_journey.test.mjs` | `VERIFIED` |
| DUO lifecycle & cascade revocation | `tests/phase4_real_world_simulation.test.mjs` | `VERIFIED` |
| 10-cycle SPA stability & 5 mobile viewports | `phase8_product_e2e.mjs` (Chromium CDP) | `VERIFIED` |
| 29k-row DB stress & raw SQLite encryption check | `phase8_performance_stress.mjs` | `VERIFIED` |
| AI error/timeout/invalid-JSON/mid-flight-revoke | `tests/phase4_real_world_simulation.test.mjs` (local dev HTTP stub) | `SIMULATED` |
| Live LLM / Web Push / Telegram / SMTP | Not run (no local credentials; SMTP transport `NOT_IMPLEMENTED`) | `NOT TESTED` |
| Physical iPhone & Android / Android 16–17 emulator | Not available locally (`PHASE_5_REAL_DEVICE_TEST_PLAN.md`) | `NOT TESTED` |
| Signed Android Release APK / AAB | Blocked on owner release keystore | `NOT TESTED` |
