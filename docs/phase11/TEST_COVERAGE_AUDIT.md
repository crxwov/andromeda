# Phase 11 — Original 27 Tests Coverage Audit

| ID | Test File & Name | Subsystem | Real/Mock | Behavior Verified | Assertions | Limitations | Result |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T01 | `unit.test.mjs`: AES-256-GCM round-trip | Crypto | Real | Encrypt/decrypt, random IV, tamper detection | Round-trip, IV diff, throw on tamper | No KMS rotation | PASS |
| T02 | `unit.test.mjs`: scrypt password hashing | Auth | Real | Hash + timing-safe verify | Valid/invalid password | No brute-force latency test | PASS |
| T03 | `unit.test.mjs`: safety detectors | Safety | Real | Crisis, abuse, medical emergency flags | Keyword detectors | No adversarial phrasing fuzz | PASS |
| T04 | `unit.test.mjs`: PHQ-9 / PHQ-A | Screeners | Real | Scoring formulas | Exact numeric totals | No UI form validation | PASS |
| T05 | `unit.test.mjs`: ICS builder | Calendar | Real | RFC5545 output | `BEGIN:VCALENDAR` fields | No external client import | PASS |
| T06 | `unit.test.mjs`: blindIndex & Phase A backup | DB/Mig | Real | Deterministic blindIndex + Phase A rollback | Exact match + lossless restore | Pre-Phase 10 schema only | PASS |
| T07 | `integration.test.mjs`: Auth, AES, AI, Mind/Studio/Wear/Skills/Voice | Core | Real+Honest AI fail | Encryption at rest, unconfigured AI transparency, module CRUD | DB ciphertext, `AI_NOT_CONFIGURED` | No browser UI interaction | PASS |
| T08 | `integration.test.mjs`: Relationships & Bridge | DUO/Bridge | Real | PRIVATE vs SHARED_BY_CONSENT, safety halt | Isolation + halt flag | Legacy `/api`, not `/v2/duo` | PASS |
| T09 | `integration.test.mjs`: CARE RBAC & Wipe | CARE | Real | Adult isolation, minors flag, wipe | 403/wipe voice files | Single ward profile only | PASS |
| T10 | `integration.test.mjs`: Report SSE, LIFE, MIND | AI/SOLO | Real | Honest `AI_NOT_CONFIGURED`, LIFE CRUD, co-occurrence | SSE error + CRUD | No live LLM stream | PASS |
| T11 | `integration.test.mjs`: Phase A Security | Security | Real | Auth session binding, 7 consents, 5-level disclosure, CSP | Headers + 403/401 | Doesn't test `/v2/*` | PASS |
| T12 | `security.test.mjs`: Security Suite (20/20) | Security | Real | Auth, CARE, DUO invites, Safety, Injection, Push, Exports | 20 security invariants | No concurrent Agent execute | PASS |
| T13 | `security.test.mjs`: [17] Production mode block | Security | Real | Blocks `singleUserDemoMode` on `/api/*` | 403 + owner register works | `/v2` covered in T25 | PASS |
| T14 | `universe.test.mjs`: Migration `universe_v1` | DB/Mig | Real | Apply, idempotency, rollback | Table counts + integrity | Isolated temp DB | PASS |
| T15 | `universe.test.mjs`: Universe E2E | Universe | Real+Mock AI | Bootstrap, CRUD, edges, merge, 520 culling, antinomies, Insight Centers | API + mock proposal + wipe | No WebGL browser rendering | PASS |
| T16 | `v1_mission.test.mjs`: Migration `core_v1` | DB/Mig | Real | Apply + rollback (12 tables) | Counts + integrity | Isolated temp DB | PASS |
| T17 | `v1_mission.test.mjs`: Binary EXIF stripper | Media | Real | JPEG/PNG metadata removal | Metadata segments gone | WebP binary untested | PASS |
| T18 | `v1_mission.test.mjs`: Spec v1.0 Full Suite | DUO/AI v1 | Real+Mock AI | Invites, blocks, reconciliation, idempotency, outbox, moments, `/v1/ai/assist`, backup | Full API flow + 1k perf | No live LLM/FCM | PASS |
| T19 | `v45_mission.test.mjs`: Migration `core_v2` | DB/Mig | Real | Apply, idempotency, rollback | Counts + integrity | Isolated temp DB | PASS |
| T20 | `v45_mission.test.mjs`: Workers & Email OTP | Ops/Auth | Real | Outbox backoff, pair deletion, backup rotation, OTP anti-enum/lockout | DB rows + 429 lockout | No live SMTP/FCM | PASS |
| T21 | `v45_mission.test.mjs`: Astrocortex 1k/5k/10k | Graph | Real | Server CRUD + client index/cull/BFS2 | Timing + `bfs2_nodes` | Synthetic nodes, no browser FPS | PASS |
| T22 | `v20_ecosystem.test.mjs`: Migration `ecosystem_v20` | DB/Mig | Real | Apply 20 tables + rollback on real backup | `69 -> 89 -> 69` | Copy only | PASS |
| T23 | `v20_ecosystem.test.mjs`: DEEP PROFILE 2.0 A–V | v2.0 | Real | All 20 v2 modules positive + basic negative | Status + DB side effects | Shallow per-module negative tests | PASS |
| T24 | `phase10_acceptance.test.mjs`: Migration `phase10_hardening` | DB/Mig | Real | Apply 4 tables + rollback on real backup | `89 -> 93 -> 89` | Copy only | PASS |
| T25 | `phase10_acceptance.test.mjs`: Prod mode `/v2/*` | Security | Real | Blocks unauthenticated `/v2/*` in prod | 403 `DEMO_MODE_DISABLED_IN_PRODUCTION` | 4 routes sampled (not all 20) | PASS |
| T26 | `phase10_acceptance.test.mjs`: Security Matrix & J1–J7 | Integration | Real | Auth, Twin revisions, Agent replay, DUO edit reset, BRIDGE, PNG upload | HTTP + DB bytes | **Missing**: concurrent Agent execute, payload SQL tamper, approval expiry, CARE Client A/B, account delete | PASS |
| T27 | `phase10_acceptance.test.mjs`: Astrocortex 50k | Perf | Real | 50k index/cull/BFS2 | `66.5ms/0.3ms/0.1ms` | Not browser WebGL render FPS | PASS |
