# PERFORMANCE_BASELINE — DEEP PROFILE 2.0 (PROMPT 13)

- **Environment**: Windows local Node v26.15.1, SQLite (`node:sqlite`), headless Chrome SwiftShader.
- **API Health Latency (15 samples)**: `p50 = 0.60 ms`, `p95 = 1.61 ms`.
- **Initial Landing Load (CDP 1366x768, incl. 1500ms settle wait)**: `1509 ms`, `0` console errors, `0` HTTP>=400 errors.
- **Database Schema & Index Plan**: `93` tables, `154` SQLite index entries, `PRAGMA integrity_check = ok`, `foreign_key_check = 0`.
  - `EXPLAIN QUERY PLAN SELECT id FROM universe_nodes WHERE profile_id = 'personal-default' AND archived = 0` -> `SEARCH universe_nodes USING INDEX idx_unodes_profile_archived (profile_id=? AND archived=?)`.
- **CPU Graph Scan Benchmark (`1k`/`5k`/`10k` synthetic points)**: `1k: 0.06 ms`, `5k: 0.09 ms`, `10k: 0.09 ms` (CPU linear viewport filter only — NOT a GPU WebGL benchmark).
- **Production Bundle Top Chunks (`vite build`)**:
  - `shaders-DpLCW-W6.js`: `579.3 KB` (lazy-loaded Three.js + shaders chunk for 3D Universe only)
  - `client-8enphjQu.js`: `224.0 KB`
  - `main-S-OuEVAs.js`: `126.0 KB`
  - `main-Duo4T6PC.css`: `60.4 KB`
  - `UniverseView-DNAaUq37.js`: `57.1 KB`
  - `RelationshipsView--NeAFCWu.js`: `43.4 KB`
  - `EcosystemHubView-DHBENaTy.js`: `41.8 KB`
