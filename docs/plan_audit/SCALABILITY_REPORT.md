# SCALABILITY_REPORT & CAPACITY_PLAN — DEEP PROFILE 2.0 (PROMPT 13)

## Current Architecture Ceiling (Single-Node SQLite + Express)
- **Recommended Safe Capacity**: Personal use and small closed beta (~10–50 concurrent active users, single host, WAL mode, nightly encrypted backup).
- **Primary Scaling Triggers**:
  - Sustained concurrent write contention on SQLite -> migrate storage adapter to PostgreSQL.
  - Large multimodal binary volume (`v2_memory_media` encrypted blobs in SQLite) -> offload encrypted ciphertext blobs to S3-compatible object storage with KMS envelope encryption.
  - Multi-user background jobs/AI queuing -> external queue worker (Redis/BullMQ or managed queue).
- **Graceful Degradation Already Active**:
  - WebGL unavailable / low-power / context loss -> seamless 2D map & accessible list fallback.
  - AI provider unconfigured / unavailable -> honest `AI_NOT_CONFIGURED` / `503` without corrupting local state.
  - Offline mutations -> persisted in `v2_offline_sync_queue` with `clientOpId` idempotency and optimistic version conflict check.
