# ASTROCORTEX_PERFORMANCE

See full verified metrics in [ASTROCORTEX_GPU_VALIDATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/final_maturation/ASTROCORTEX_GPU_VALIDATION.md) and raw JSON in `artifacts/plan_audit/astrocortex_benchmark/report.json`.
- GPU allocation reduction from `DEF-3A-01`: `2N -> 2` shared hit-sphere geometry/material allocations (hit meshes capped at `5000`).
- CPU indexing (`buildAstrocortexIndex`): linear-friendly up to `100k nodes / 200k edges` (`702.74 ms` index, `3.68 ms` Float32Array packing).
- SQLite benchmark (separate from GPU): `100k` nodes insert `353.68 ms`, indexed viewport query `5.26 ms`.
