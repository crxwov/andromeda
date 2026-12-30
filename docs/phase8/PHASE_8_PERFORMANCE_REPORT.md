# PHASE 8 — Performance Report

Date: 2026-12-31
Host: Windows 11, Node `v26.15.1`, headless Google Chrome via CDP.

## 1. Backend Stress Dataset (`phase8_performance_stress.mjs`)

- Dataset: 10,000 `state_checkins` + 5,000 `calendar_events` + 2,000 `universe_nodes` + 10,000 `universe_edges` + 1,000 `goals` + 1,000 `ai_messages` + 1,000 `v2_memory_items`.
- Bulk seed time: **204 ms**
- `VACUUM INTO` backup time: **56 ms**

| Endpoint | Rows / Graph | HTTP | Latency | Payload Bytes |
| --- | --- | ---: | ---: | ---: |
| `GET /api/checkins` | 10,000 | 200 | 47 ms | 1,718,891 |
| `GET /api/universe/graph` | 2,000 nodes / 10,000 edges | 200 | 43 ms | 989,787 |
| `GET /api/calendar` | 5,000 | 200 | 55 ms | 1,022,781 |
| `GET /api/goals` | 1,000 | 200 | 17 ms | 204,781 |
| `GET /api/assistant/conversations/:id/messages` | 1,000 | 200 | 7 ms | 238,781 |
| `GET /v2/memory` | 1,000 | 200 | 10 ms | 412,549 |

## 2. Frontend Cold Boot & 10-Cycle SPA Stability (`phase8_product_e2e.mjs`)

- Cold boot pre-auth API calls (`P8-05` fix): **`coldBootReqs: 0`**, **`coldBoot401s: 0`**.
- Calendar first-visit banners (`P8-04` fix): **`calGuideBarCount: 1`**, **`calLegacyHintCount: 0`**.
- **10-cycle SPA tab switching** (`Вселенная` -> `Диалог` -> `Идеи` -> `Привычки` -> `Профиль` × 10 = 50 switches):
  - Heap: `7.10 MB` -> `7.08 MB` (**`-0.02 MB`**)
  - Event listeners: `769` -> `369` (**`-400`**)
  - Cycle API requests: **`64`** (~1.28/switch)
  - Idle API requests (2 s): **`0`**
- Mobile viewports (`320x568`, `360x800`, `390x844`, `412x915`, `768x1024`): **`overflowCount: 0`**, `http5xx: []`, `consoleErrs: []`, `pageErrs: []`.

## 3. Build Bundle

- `vite build`: 2.21 s (`three-vendor` 596 kB raw / 148 kB gzip, `main` 506 kB raw / 149 kB gzip, `react-vendor` 223 kB raw / 69 kB gzip, `UniverseView` 138 kB raw / 46 kB gzip; all 23 views code-split).
