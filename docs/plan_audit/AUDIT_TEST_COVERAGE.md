# AUDIT_TEST_COVERAGE — DEEP PROFILE 2.0

- **Total tests passing**: `33/33` across `10` test files (`unit`, `integration`, `security`, `universe`, `v1_mission`, `v45_mission`, `v20_ecosystem`, `phase10_acceptance`, `phase11_validation`, `phase12_rc`, `goal_hardening`).
- **Real vs Mock**: Majority use real ephemeral SQLite + real spawned Express server; AI proposal/assist tests use deterministic mock provider where provider output schema is verified (live LLM honestly `401 AI_NOT_CONFIGURED`).
- **Known Coverage Gaps**:
  - Unknown `/api/*`, `/v1/*`, `/v2/*` JSON 404 vs SPA HTML fallback (`DEF-P01-02`).
  - Missing `DELETE` routes on v2 Dreams / Scenarios / Experiments / Simulations / Narratives / Creative / Research / Anticipations (`DEF-P01-07`).
  - Hardware GPU 60 FPS stress test, live SMTP/FCM/LLM integrations, external pentest.
