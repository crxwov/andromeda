# Performance Audit

## Production Bundle Sizes (`vite build`, `dist/assets/`)
| Chunk | Raw KB | Notes |
|---|---|---|
| `three-vendor-*.js` | `582.2` | Lazy-loaded 3D vendor chunk (~`148 KB` gzip) |
| `main-*.js` | `435.7` | Core app shell (~`133 KB` gzip) |
| `react-vendor-*.js` | `218.0` | React 19 + ReactDOM (~`69 KB` gzip) |
| `main-*.css` | `168.3` | Combined stylesheets |
| `UniverseView-*.js` | `134.6` | Lazy-loaded Universe workspace |
| `unbounded-latin-ext-*.woff2` | `115.6` | Self-hosted variable font |
| `EcosystemHubView-*.js` | `49.5` | Lazy-loaded Ecosystem 2.0 hub |
| `RelationshipsView-*.js` | `41.4` | Lazy-loaded DUO workspace |
| `MemoryView-*.js` | `39.0` | Lazy-loaded Settings / Memory / Bridge |
| `HabitsView-*.js` | `36.9` | Lazy-loaded Habits view |

## Backend & Runtime Findings
- **PERF-RRA-01 (P2, FIXED):** Built-in `zlib.gzipSync(buf)` in `server/index.ts` had no upper bound, risking Node event-loop stalls on large JSON exports. Capped sync gzip at `2 MB` (larger responses stream uncompressed or should be compressed at the reverse proxy).
- **Astrocortex & 1,000-node SQLite benchmarks** (measured in `npm test` on Linux CI):
  - `load_1000_nodes_ms = 54`, `search_p95_ms = 18.9`.
  - `ASTROCORTEX_BENCH_10000`: `index_ms = 23.4`, `cull_ms = 0`, `bfs2_ms = 0.1`.
- **Lazy loading:** Confirmed via Vite chunk splitting — heavy views (`UniverseView`, `EcosystemHubView`, `RelationshipsView`, `MemoryView`, `HabitsView`, `AssessmentView`, `CareModeView`) split into separate chunks.

## Not Verified
- Real mobile CPU/GPU FPS and battery drain during sustained 3D WebGL sessions on low-end Android phones (**NOT VERIFIED**).
- Multi-user concurrent load testing beyond automated integration tests (**NOT VERIFIED**).
