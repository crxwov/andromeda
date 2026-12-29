# AUDIT_REPORT — DEEP PROFILE (`deep-profile-2.0.0-rc1`)

Дата: 2026-12-23  
Workspace: `C:/Users/user/.gemini/antigravity/scratch/deep-profile`  
Резервная копия до `v4.4`: `server/backups/deep-profile-pre-mission-v1.sqlite` (`585728` bytes, SHA-256 `222258a501705e1d7d5a8c674fc12af4a653be526dc62372fff5c38707be8bcf`, `52` таблицы, `integrity_check = ok`).  
Резервная копия до `v4.5`: `server/backups/deep-profile-pre-v4.5.sqlite` (`749568` bytes, SHA-256 `bfc7df32203994e1520162e3545e130e431330e6f83d023dd60d19958082d0d7`, `64` таблицы, проверена изолированным восстановлением).

## 1. Выявленные реальные пробелы (по коду до исправлений)
| ID | Уровень | Проблема | Файл | Статус |
| --- | --- | --- | --- | --- |
| AUD-01 | P0/P1 | Отсутствовал слой `/v1` с `404` скрытием чужих объектов, `Idempotency-Key`, `version` optimistic concurrency и `cursor` пагинацией | `server/modules/apiV1.ts` | **Реализовано и протестировано** |
| AUD-02 | P1 | Отсутствовала очистка EXIF/XMP/IPTC/GPS метаданных из JPEG/PNG/WebP | `server/security/mediaMetadata.ts` | **Реализовано и протестировано** |
| AUD-03 | P1 | Отсутствовал канонический AI Orchestrator (`POST /v1/ai/assist`) с единым списком 7 задач (без `classify_star`), лимитами `10` фрагментов / `12 000` симв., запретом медиа и строгой проверкой `consent.content_ids`/`request_id` | `server/aiOrchestrator.ts` | **Реализовано и протестировано** |
| AUD-04 | P1 | В legacy `/api/relationships/:relId/leave` не отзывался `invite_code`, не отменялись отложенные напоминания и не планировалась 24h задача удаления | `server/modules/relationshipsBridge.ts` | **Исправлено** |
| AUD-05 | P1 | Отсутствовали 2-шаговое подтверждение инвайта, лимит `1` активная пара и `account_blocks` | `server/modules/apiV1.ts`, `coreV1.ts` | **Реализовано на `/v1`** |
| AUD-06 | P1 | Отсутствовали двухстороннее примирение (`awaiting_second_confirmation` со сбросом при новом сообщении), версионные встречи (UTC + TZ) и `notification_outbox` (`UNIQUE dedup_key`) | `server/modules/apiV1.ts`, `coreV1.ts` | **Реализовано на `/v1` и протестировано** |
| AUD-07 | P1 | Отсутствовал манифест SHA-256 целостности для SOLO-экспорта и безопасного восстановления | `server/modules/apiV1.ts` | **Реализовано на `/v1/solo/{export,restore}`** |
| AUD-08 | P1 | `middleware.ts` изначально охранял только `/api/`, но не `/v1/` | `server/middleware.ts` | **Исправлено в рамках миссии** |
| AUD-09 | P2 | Интеграция frontend с `/v1/*` (`RelationshipsView`, `MemoryView`) | `src/components/DuoV1WorkspacePanel.tsx`, `src/components/MemoryView.tsx`, `src/utils/v1Api.ts` | **Реализовано и собрано** (legacy `bridge` вкладка сохранена) |
| AUD-10 | P0 (infra) | Внешний KMS/Vault, HTTPS/TLS/HSTS, SMTP-провайдер, off-host бэкапы, внешний пентест и сертификация `<18` | Инфраструктура | Открыто (production gate) |
| AUD-11 | P1 | Фоновые воркеры `NotificationOutboxWorker`, `PairDeletionWorker`, `BackupRotationService` | `server/workers/backgroundWorkers.ts` | **Реализовано и протестировано** |
| AUD-12 | P1 | Email OTP (`/v1/auth/otp/*`) без раскрытия аккаунтов | `server/modules/emailOtp.ts` | **Реализовано** (без SMTP честно возвращает `adapter_unconfigured`) |
| AUD-14 | P0 | `DEEP PROFILE 2.0` (`ecosystem_v20`) + `Phase 10–12` (`phase10_hardening`, `93` таблиц, one-time `approvalId`, `dt_revisions`, multimodal upload JPEG/PNG/WebP/PDF/TXT/MP3/WAV/WebM, `DUO 2.0` UI, `DEF-P11-01..04`, `DEEP_PROFILE_PREVIOUS_KEYS`, `vite` proxy `/v1`+`/v2`, динамический `schemaVersion` в `/api/health`) | `server/*`, `src/*`, `vite.config.ts` | **Реализовано и протестировано (`33/33 PASS`)** |

## 2. Проверка ранее известных рисков (§18)
- `care_admin` авто-доступ к клинике: **ЗАКРЫТО** (`middleware.ts:111-114`, `165-173`, `CARE_CLINICAL_FORBIDDEN`).
- `req.query.authToken`: **ЗАКРЫТО** (`middleware.ts:70-76`, `security/core.ts:95-99`, `401 TOKEN_IN_QUERY_FORBIDDEN` на `/api/*` и `/v1/*`).
- `singleUserDemoMode` в production: **ЗАКРЫТО** (`middleware.ts:87-96`, `403 DEMO_MODE_DISABLED_IN_PRODUCTION`).
- Нейтральный push / подавление при `Separation`: **ЗАКРЫТО** (`pushService.ts:43-62`, `notification_outbox` нейтральный payload `"В Андромеде новое событие"`).
- `repairPausedForSafety` публичная утечка: **ЗАКРЫТО** (приватная карта `sec_duo_safety:*` в `security/core.ts`, `0` совпадений в публичном API).
