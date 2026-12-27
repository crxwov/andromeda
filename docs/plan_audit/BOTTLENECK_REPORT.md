# BOTTLENECK_REPORT — DEEP PROFILE 2.0 (PROMPT 13)

1. **Three.js / Shaders Chunk (`579 KB` raw, `146 KB` gzip)**: Vite emits chunk size warning; already lazy-loaded inside `Universe3DCanvas` so landing/SOLO initial load avoids it.
2. **SQLite Single-Writer Lock**: Suitable for single-node personal/closed-beta deployment; multi-replica horizontal writes require Postgres/managed DB migration.
3. **Unverified High-Scale GPU Rendering (`50k`/`100k` nodes)**: Headless SwiftShader software rendering cannot substitute for real hardware GPU profiling — marked as open limitation.
4. **Full Multi-User Load Testing**: Only local synthetic single-node concurrency exercised; sustained multi-hundred RPS soak testing requires staging infrastructure.
