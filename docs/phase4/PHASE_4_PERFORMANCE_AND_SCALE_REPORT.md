# PHASE 4 — Performance & Scale Report

Date: 2026-12-30
Script: `phase4_scale_and_db_sim.mjs` on isolated temporary SQLite database.
Host: Windows 11, Node `v26.15.1`, single-user synthetic dataset.

## 1. Synthetic Dataset Seeded

- `state_checkins`: 10,000 rows
- `universe_nodes`: 2,000 rows
- `universe_edges`: 10,000 rows
- `calendar_events`: 5,000 rows
- `goals`: 1,000 rows
- `ai_messages`: 1,000 rows
- Bulk seed time: **434 ms** (`BEGIN IMMEDIATE` ... `COMMIT`)
- Database size: **9,191,424 bytes** (~8.77 MiB)
- `VACUUM INTO` backup copy: **8,921,088 bytes** (~8.51 MiB) in **83 ms**
- Harness process RSS: **74 MB**
- `PRAGMA integrity_check`: `ok`
- `PRAGMA foreign_key_check`: `0` violations
- Transaction rollback test: passed (0 persisted rows after `ROLLBACK`)

## 2. Live HTTP Endpoint Latencies

| Endpoint | Dataset | HTTP | Latency | Payload Bytes |
| --- | --- | ---: | ---: | ---: |
| `GET /api/checkins` | 10,000 rows | 200 | 42 ms | 2,146,352 |
| `GET /api/universe/graph` | 2,000 nodes / 10,000 edges | 200 | 58 ms | 996,135 |
| `GET /api/universe/search?q=NEEDLE_TOKEN_42` | 2,000 nodes | 200 | 13 ms | 9,656 |
| `GET /api/calendar` | 5,000 rows | 200 | 106 ms | 1,091,671 |
| `GET /api/goals` | 1,000 rows | 200 | 27 ms | 217,673 |
| `GET /api/assistant/conversations/:id/messages` | 1,000 rows | 200 | 9 ms | 244,281 |

## 3. `EXPLAIN QUERY PLAN` Verification (Zero Full Table Scans)

- `state_checkins`: `SEARCH state_checkins USING INDEX idx_state_checkins_profile_date (profile_id=?)` (+ `USE TEMP B-TREE FOR LAST TERM OF ORDER BY`)
- `calendar_events`: `SEARCH calendar_events USING INDEX idx_calendar_events_profile_date (profile_id=?)` (+ `USE TEMP B-TREE FOR LAST TERM OF ORDER BY`)
- `goals`: `SEARCH goals USING INDEX idx_goals_profile_updated (profile_id=?)`
- `ai_messages`: `SEARCH ai_messages USING INDEX idx_ai_messages_profile_conv_created (profile_id=? AND conversation_id=?)`
- `universe_nodes`: `SEARCH universe_nodes USING INDEX idx_unodes_profile_archived (profile_id=? AND archived=?)`
- `universe_edges`: `SEARCH universe_edges USING INDEX idx_uedges_profile (profile_id=? AND archived=?)`

## 4. Production Build Bundle Observations

- Vite production build succeeded in ~3.1 s (`dist/`).
- Largest chunks: `three-vendor` (~596 kB raw / ~148 kB gzip), `main` (~450 kB raw / ~134 kB gzip), `react-vendor` (~223 kB raw / ~69 kB gzip), `UniverseView` (~138 kB raw / ~46 kB gzip).
- All 23 views are code-split via `React.lazy()`.

## 5. Backlog Optimization Opportunities (Non-Blocking)

- **P2**: Add optional cursor/date-range pagination to `GET /api/checkins` and `GET /api/calendar` if individual accounts exceed 10,000+ rows (currently 42-106 ms, but response JSON reaches 1-2 MB uncompressed).
- **P2**: Real-device mobile WebGL frame-rate/thermal profiling for `Universe3DCanvas` on low-end Android phones remains **NOT VERIFIED**.
