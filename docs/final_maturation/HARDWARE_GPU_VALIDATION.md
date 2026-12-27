# HARDWARE_GPU_VALIDATION

- **Date**: `2026-12-24T08:23:50Z`
- **Host Hardware**:
  - CPU: `AMD Ryzen 7 3800X 8-Core Processor` (`8` cores / `16` logical threads)
  - RAM: `16 GB`
  - Physical GPU: **`NVIDIA GeForce RTX 4060`** (`8188 MiB` VRAM, driver `610.88`)
- **WebGL Environment (Physical GPU — NOT SwiftShader)**:
  - API: `WebGL 2.0 (OpenGL ES 3.0 Chromium)`
  - Renderer: `ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 (0x00002882) Direct3D11 vs_5_0 ps_5_0, D3D11)`
  - `isHardwareGpu: true`, `maxTextureSize: 16384`, `maxVertexAttribs: 16`
  - Baseline GPU (`nvidia-smi` before load): `1434 MiB / 8188 MiB`, `10%` util
- **Script & Raw Data**:
  - Benchmark script: [rtx4060_webgl_bench.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/artifacts/plan_audit/rtx4060_webgl_bench.mjs)
  - Raw JSON report: [report.json](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/artifacts/plan_audit/rtx4060_benchmark/report.json)
  - Note: feeds deterministic synthetic graphs to the real `UniverseView -> Universe3DCanvas` Three.js renderer via a local CORS HTTP endpoint inside the script (never modifies the app SQLite DB).

## Physical RTX 4060 Frame & Memory Measurements

| Scale (nodes / edges) | Init Time (ms) | Avg FPS | Median Frame (ms) | p95 Frame (ms) | JS Heap (MB) | GPU VRAM Used (MiB) | GPU Util (%) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `1,000 / 2,000` | `2415` | `100.0` | `10.0` | `10.1` | `15.5` | `1790 / 8188` | `36%` |
| `10,000 / 20,000` | `2654` | `100.0` | `10.0` | `10.1` | `47.4` | `1915 / 8188` | `32%` |
| `50,000 / 50,000` | `6349` | `100.0` | `10.0` | `10.1` | `84.9` | `1614 / 8188` | `40%` |
| `100,000 / 50,000` | `18696` | `100.1` | `10.0` | `10.1` | `140.5` | `1851 / 8188` | `50%` |

- `31` sampled frames per tier; steady `100.0–100.1 FPS` (`10.0 ms` median, `10.1 ms` p95) reflects the `100 Hz` display/VSync frame cap — rendering stays GPU-headroom positive even at `100,000` nodes / `50,000` edges (`50%` util, `1.85 GiB / 8 GiB` VRAM).
- **Primary bottleneck observed at `100k` nodes is CPU initialization**, not WebGL frame rendering (`initMs` climbs from `2.4 s` at `1k` to `6.3 s` at `50k` and `18.7 s` at `100k`, with JS heap reaching `140.5 MB`).
- Note: separate prior SwiftShader + synthetic CPU transform results remain isolated in [ASTROCORTEX_GPU_VALIDATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/final_maturation/ASTROCORTEX_GPU_VALIDATION.md) (`1k..100k` JS indexing `3.7..702.74 ms`, buffer pack `0.29..3.68 ms`) and are **not** mixed with physical GPU WebGL FPS above.

## Reliability & Lifecycle Checks

- **WebGL Context Loss & Restoration**: `lossOk: true`, status banner visible (`role="status"` + `aria-live="polite"`), `restored: true`, `consoleErrors: []`.
- **3x Mode Switch (`3D -> 2D -> List -> 3D`)**: zero console errors; uncollected JS heap delta without `--expose-gc`: `+31.39 MB` (no GPU crash; full forced-GC leak verification remains recommended if long sessions exceed `50k` nodes).
- **Prior Geometry Fix Retained**: `Universe3DCanvas.tsx` shares `1` unit `SphereGeometry(1, 8, 8)` + `1` invisible `MeshBasicMaterial` (hit meshes capped at `5000`), `Set`-deduplicated `dispose()`, and `visibilitychange` `requestAnimationFrame` pause/resume.

## Remaining Hardware Gaps

- Uncapped (`>100 Hz` / disable-VSync) raw GPU frame throughput not measured due to `100 Hz` compositor cap.
- Forced-GC heap leak check across `>=20` repeated `3D` mount/unmount cycles at `50k–100k` nodes not executed.
- Camera drag/zoom/search/filter timings on physical `100k` graphs were not isolated into separate per-interaction percentiles beyond the `31`-frame render loop and `3x` mode switches.
- Mobile / integrated GPUs (iOS Safari Metal, Android Adreno/Mali, Intel iGPU) remain untested.
