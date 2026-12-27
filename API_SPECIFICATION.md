# API_SPECIFICATION — DEEP PROFILE (`deep-profile-2.0.0-rc1`)

Общие правила `/v1`: JSON, ISO 8601 UTC, `x-auth-token` (query-токен запрещён `401 TOKEN_IN_QUERY_FORBIDDEN`), `Cache-Control: no-store`, `Idempotency-Key` (`409` при несовпадении тела), `version` optimistic concurrency (`409`), `404` для чужих/недоступных объектов, `cursor` + `limit` (default `30`).

## Маршруты `/v2` (`ecosystem_v20` + `phase10_hardening`, защищены auth-guard и `Cache-Control: no-store`)
`/v2/twin` (+ `/:id/revisions`, `/maintenance/expire`), `/v2/knowledge/{search,export}`, `/v2/memory` (+ `/upload` JPEG/PNG/WebP/PDF/TXT/MP3/WAV/WebM, `/:id/media`), `/v2/core/{capabilities,orchestrate}`, `/v2/time/{timeline,compare}`, `/v2/scenarios` (+ `/:id/branch`, `/:id/merge-to-goal`, `/compare`), `/v2/anticipations`, `/v2/dreams`, `/v2/experiments`, `/v2/simulations`, `/v2/narratives`, `/v2/creative`, `/v2/research`, `/v2/social`, `/v2/agent/tasks` (+ `approve` с одноразовым `approvalId`, `execute`, `cancel`), `/v2/extensions`, `/v2/offline/{queue,enqueue,resolve/:id}`, `/v2/ui-prefs`, `/v2/duo/:pairId/initiatives`, `/v2/care/cases`, `/v2/bridge/transfers` (+ `approve`, `execute`, `revoke`).

## Новые маршруты `v4.5.0`
- **Email OTP**: `POST /v1/auth/otp/request` (anti-enumeration uniform `200`, честный `adapter_unconfigured` без SMTP), `POST /v1/auth/otp/verify` (`10m` TTL, `60s` cooldown, `5` попыток -> `429`, реальная сессия `auth_sessions`).
- **Astrocortex Graph**: `GET /v1/graph/meta`, `POST /v1/graph/nodes/:id/favorite`, `POST /v1/graph/nodes/:id/visit`, `PUT /v1/graph/edges/:id/semantic`, `GET /v1/graph/neighborhood/:nodeId?depth=1..3`.
- **Ops & Workers (owner-only)**: `GET /v1/ops/workers-status` (включая живые счётчики SQLite `completedDeletions`, `sentOutbox`, `pendingOutbox`, `scheduledDeletions`), `POST /v1/ops/backup` (создание SHA-256 verified rotated backup).

## Маршруты `/v1` (`v4.4.0`, интегрированы в UI)
- `POST /v1/ai/assist` (`7` канонических задач, `<=10` / `<=12 000`, без медиа, exact `content_ids`/`request_id`, `401 AI_NOT_CONFIGURED`).
- `POST /v1/consents`, `DELETE /v1/consents/:id`.
- `GET/POST /v1/blocks`, `DELETE /v1/blocks/:blockedId`.
- `POST /v1/pair-invites`, `POST /v1/pair-invites/accept`, `POST /v1/pair-invites/:id/confirm`, `DELETE /v1/pair-invites/:id`, `GET /v1/pairs/current`, `DELETE /v1/pairs/:id`.
- `POST /v1/pairs/:id/threads`, `GET /v1/threads/:id`, `GET/POST /v1/threads/:id/messages`, `POST /v1/threads/:id/actions`.
- `POST /v1/pairs/:id/meetups`, `POST /v1/meetups/:id/actions`.
- `POST /v1/pairs/:id/moments`, `GET /v1/moments/:id/media`, `DELETE /v1/moments/:id`, `POST /v1/moments/:id/hide`.
- `POST /v1/hypotheses`, `PATCH /v1/hypotheses/:id`, `GET /v1/pairs/:id/changes`.
- `POST /v1/solo/export`, `POST /v1/solo/restore` (SHA-256 manifest verify).
