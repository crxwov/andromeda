# TEST_COVERAGE_AUDIT & TEST_RESULTS — DEEP PROFILE 2.0

- **Commands Verified**:
  - `npx tsc --noEmit` -> `exit 0`
  - `npx vite build` -> `exit 0` (`1.85s`)
  - `npm test` -> **`45/45 PASS`** (`7078.00 ms`, `exit 0`, OS ephemeral ports — zero parallel collision flakiness)
  - `npm audit --omit=dev` -> **`0` vulnerabilities**
  - Live SQLite (`server/data/deep-profile.sqlite`) -> `integrity_check=ok`, `fk=0`, `93` tables, `5` profiles
- **Suites Added Across Maturation**:
  - `p02_defects.test.mjs`, `p03_solo_lifecycle.test.mjs`, `p04_astrocortex.test.mjs`, `p05_duo_lifecycle.test.mjs`, `p06_care_isolation.test.mjs`, `p07_bridge_governance.test.mjs`, `p08_p09_core_agent.test.mjs`, `p10_integration_suite.test.mjs`, `p11_adversarial_security.test.mjs`, `ci_maturation.test.mjs`, `ci_c3_to_c8.test.mjs`, `final_maturation_scenarios.test.mjs` (Scenarios A–J at API+DB layer).
- **Synthetic Benchmark (`fmat_scale_bench.mjs`, NOT hardware GPU WebGL)**:
  - `1k` nodes: insert `3.21 ms`, indexed count `0.07 ms`, viewport `0.03 ms`, heap `5.17 MB`
  - `10k` nodes: insert `30.99 ms`, indexed count `0.47 ms`, viewport `0.34 ms`, heap `5.05 MB`
  - `50k` nodes: insert `169.82 ms`, indexed count `2.46 ms`, viewport `2.36 ms`, heap `6.38 MB`
  - `100k` nodes: insert `353.68 ms`, indexed count `4.99 ms`, viewport `5.26 ms`, heap `5.33 MB`
- **Not Yet Tested**: Live LLM calls (no API key), real multi-user browser E2E on two separate browser sessions, physical phone WebGL/touch, real GPU 50k/100k WebGL frame timing, third-party pentest.
