# FINAL PERFORMANCE REPORT — ANDROMEDA

Date: 2026-12-31
Environment: Local Windows 11, Node.js `v26.15.1`, isolated temp SQLite (`node:sqlite`), Chromium headless CDP (single machine; not a distributed cluster benchmark).

## 1. Multi-User Scale Benchmark (`phase_final_scale_and_e2e.mjs`)

- **100 users** (encrypted goals):
  - Seed time: `9 ms`
  - `GET /api/bootstrap` (`200 OK`): `5 ms`
- **1,000 users** (encrypted goals):
  - Incremental seed (+900 users): `32 ms`
  - `GET /api/bootstrap` (`200 OK`): `3 ms`
  - 10 concurrent `/api/bootstrap` requests: max `16 ms`, `allOk: true`
- Post-load `PRAGMA integrity_check`: `ok`; `PRAGMA foreign_key_check`: `0` errors.

## 2. Universe Graph Scaling (Encrypted AES-256-GCM Payloads)

| Node Count | `GET /api/universe/graph?limit=1500` | Returned / Total | Encrypted Search (`marker_N`) | Found |
| --- | --- | --- | --- | --- |
| 100 | `9 ms` | `133 / 133` | `4 ms` | `1` |
| 1,000 | `27–29 ms` | `1033 / 1033` | `15 ms` | `1` |
| 5,000 | `48 ms` | `1500 / 5033` | `112 ms` | `1` |
| 10,000 | `61 ms` | `1500 / 10033` | `328 ms` | `1` |

Previously, search failed silently past 2,500 nodes (`LIMIT 2500` before decrypt). Now search locates matching nodes at 5,000 and 10,000 nodes cleanly within `~112–328 ms`.

## 3. Hydration & Memory (Chromium CDP)

- Cold authenticated boot on `/?tab=universe`: `GET /api/bootstrap` hit **`1` time** (replacing 13 separate hydration requests), total `/api/*` requests during full Universe load = `12` (including bootstrap, health, auth, profiles, universe bootstrap/graph/proposals/meta, guide, scenarios).
- 30 SPA tab switches (`Диалог -> Идеи -> Привычки -> Профиль -> Вселенная` × 6):
  - `JSHeapUsedSize`: `23.11 MB -> 11.67 MB` (`-11.44 MB`)
  - `JSEventListeners`: `1348 -> 863` (`-485`)
  - No leak trend observed.

## 4. Production Bundle (`vite build && tsc --noEmit`, 2.28s)

- Largest chunks: `three-vendor` `596.17 kB` (gzip `148.17 kB`, lazy-loaded), `main` `506.34 kB` (gzip `149.56 kB`), `react-vendor` `223.22 kB` (gzip `69.24 kB`), `UniverseView` `140.27 kB` (gzip `46.32 kB`).
- Note: Vite emits standard >500 kB advisory warning for `main` and `three-vendor`. Optional future split if needed.

## 5. Honesty Boundaries

- Single-host loopback benchmark does not model network RTT, TLS termination, multi-worker clustering, or mobile GPU WebGL frame rates on 10k nodes.
- Real 60fps WebGL rendering on physical phones and `Universe3DCanvas` partial-update refactor remain unverified on hardware.
