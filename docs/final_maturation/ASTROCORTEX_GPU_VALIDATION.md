# ASTROCORTEX_GPU_VALIDATION & PERFORMANCE

- **Test Suite**: [astrocortex_webgl_stress.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/astrocortex_webgl_stress.test.mjs) (`PASS`)
- **Artifact**: `artifacts/plan_audit/astrocortex_benchmark/report.json`
- **WebGL Environment (Honest Disclosure)**: Headless Chrome `159.0.8154.113`, **WebGL 2.0 (`OpenGL ES 3.0 Chromium`)**, renderer: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)` (**software rasterizer — NOT physical discrete GPU**). `maxTextureSize: 8192`, `maxVertexAttribs: 16`.
- **SwiftShader Measured Frame Times (Initial Seeded Graph)**: `medianFrameMs: 150.1`, `p95FrameMs: 166.7`, `avgFpsEstimate: 6.7` (11 frames).
- **WebGL Reliability**: `contextLossTested: true`, `lossBannerVisible: true` (`role="status"` + `aria-live="polite"`), `restoredCanvas: true`, `3x` 3D<->2D mount/unmount cycles without errors (`consoleErrors: []`).
- **Real Bottleneck Discovered & Fixed (`DEF-3A-01`, P1)**:
  - `Universe3DCanvas.tsx` previously allocated `1 SphereGeometry + 1 MeshBasicMaterial` **per node** (`2N` GPU allocations -> crash risk at 10k/50k nodes) and ran `requestAnimationFrame` continuously when the tab was hidden.
  - Fixed: shared **1 unit `SphereGeometry(1, 8, 8)` + 1 `MeshBasicMaterial({ visible: false })`** (`2` total allocations, hit meshes capped at `5000`), `Set`-deduplicated disposal, `visibilitychange` loop pause/resume.
- **Synthetic CPU Graph Transform Benchmark (NOT GPU FPS!)**:
  - `1k nodes / 2k edges`: `indexMs=3.7`, `bufferPackMs=0.29`
  - `10k nodes / 20k edges`: `indexMs=57.94`, `bufferPackMs=1.03`
  - `50k nodes / 100k edges`: `indexMs=202.32`, `bufferPackMs=3.71`
  - `100k nodes / 200k edges`: `indexMs=702.74`, `bufferPackMs=3.68`
- **Reproduce**: `node --import tsx --test tests/astrocortex_webgl_stress.test.mjs`
- **External Gap**: Physical discrete/mobile GPU frame timing at 50k/100k rendered stars requires real GPU hardware.
