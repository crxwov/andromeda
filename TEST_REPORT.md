# TEST_REPORT — DEEP PROFILE (`deep-profile-2.0.0-rc1`)

Дата прогона: 2026-12-23  
Окружение: Windows, Node `node:sqlite`, `tsx --test`

## 1. Сборка и типизация
- `node ./node_modules/typescript/bin/tsc --noEmit`: exit **`0`** (`0` ошибок).
- `node ./node_modules/vite/bin/vite.js build`: exit **`0`** (`1.60s`, multi-page `dist/index.html` + `dist/stellar-proto.html`).
- Ключевые чанки: `Universe3DCanvas-2eDTe2J1.js` (`11.21 kB`), `EcosystemHubView-JsNWLe5W.js` (`40.86 kB`), `BridgeCareDuoV2Panels-SLRJGmYs.js` (`7.78 kB`), `shaders-DpLCW-W6.js` (`579.25 kB`), `UniverseView-Bz9MYMvC.js` (`57.13 kB`), `RelationshipsView-yj2KWfoz.js` (`43.42 kB`), `MemoryView-DacWVVOw.js` (`20.34 kB`).

## 2. Автоматические тесты (`npm test` -> `33/33 PASS`, `3994.90 ms`)
- `tests/unit.test.mjs` (**6/6 PASS**): AES-256-GCM, scrypt, crisis/abuse detectors, PHQ-9/PHQ-A, RFC5545 ICS, `blindIndex` + Phase A backup/rollback.
- `tests/integration.test.mjs` (**5/5 PASS**): auth/encryption/workflows, Relationships & Bridge privacy, CARE RBAC isolation, Report SSE honest `AI_NOT_CONFIGURED`, Phase A Security.
- `tests/security.test.mjs` (**2/2 PASS**, включает `20/20` security-сценариев + `NODE_ENV=production` блок демо-режима).
- `tests/universe.test.mjs` (**2/2 PASS**): миграция/откат `universe_v1`, bootstrap `6/18/9`, CRUD/edges/merge/restore, sync-existing, 5 типов антиномий, 9 слоёв созвездий, SOLO 11 / DUO 12 Insight Centers, 520 узлов culling, `403 PROFILE_FORBIDDEN`, `403 CARE_MODE_ISOLATED`, `401 AI_NOT_CONFIGURED`, mock AI proposals + отзыв `memory_extraction`, export/wipe.
- `tests/v1_mission.test.mjs` (**3/3 PASS**): миграция/откат `core_v1` (`12` таблиц), бинарная очистка EXIF/XMP/tEXt (JPEG & PNG), полный Spec v1.0 сьют (auth guard `/v1/*`, 2-step инвайты SHA-256, `1` активная пара, блокировка/разблокировка, Idempotency-Key + `409`, transactional outbox max-1 нейтральное напоминание, двухстороннее примирение, версионные встречи UTC+TZ + `409`, EXIF-stripped фото + `404` для чужих/после разрыва, `/v1/ai/assist` лимиты/запрет медиа/запрет `classify_star`/`consent_ids`/`401 AI_NOT_CONFIGURED`/mock schema/`<UNTRUSTED_DATA>`/no-content-log, 7 статусов гипотез, SHA-256 экспорт/восстановление).
- `tests/v45_mission.test.mjs` (**3/3 PASS**): миграция/откат `core_v2` (`5` таблиц), `NotificationOutboxWorker`, `PairDeletionWorker`, `BackupRotationService`, `/v1/ops/workers-status`, `/v1/auth/otp/*`, гонка принятия 128-бит инвайта, серверный/клиентский `Astrocortex` + бенчмарки `1k/5k/10k`.
- `tests/v20_ecosystem.test.mjs` (**2/2 PASS**): миграция/откат `ecosystem_v20` (`69 -> 89 -> 69`) + полный приёмочный сьют **A–V**.
- `tests/phase10_acceptance.test.mjs` (**4/4 PASS**): `phase10_hardening`, `NODE_ENV=production` блок `/v2/*`, Security Matrix & Journeys 1–7, `Astrocortex` `50k`.
- `tests/phase11_validation.test.mjs` (**2/2 PASS**): Deep Agent adversarial A–J (включая race `[200,409,409]`, tamper, expiry, `DEF-P11-01` cancel `409`), CARE Client A/B + Spec A/B + revocation, DUO forged/revoked/expired invites, wipe isolation, `401` на `19` `/v2/*` маршрутах.
- `tests/phase12_rc.test.mjs` (**2/2 PASS**): офлайн-очередь переживает перезапуск сервера + idempotent replay, истечение `CareDelegation` (`403`), исключение несогласованной памяти из AI Core, удаление `dt_revisions`, совместимость `/api` + `/v1` + `/v2`.
- `tests/goal_hardening.test.mjs` (**2/2 PASS**): ротация ключей `DEEP_PROFILE_PREVIOUS_KEYS`, динамический `schemaVersion: 'phase10_hardening'` в `/api/health`, безопасная загрузка PDF/TXT/WAV (`Content-Disposition: attachment`, проверка сигнатуры `422`).

## 3. Реальные замеры производительности (`npm test`)
- Загрузка `1 000+` узлов (`GET /api/universe/graph?limit=1200`): **`19 ms`** (цель `< 2000 ms`).
- Локальный поиск (`GET /api/universe/search`, 20 прогонов, **p95**): **`8.9 ms`** (цель `< 300 ms`).
- `Astrocortex` `1 000` узлов: `index_ms = 1.7`, `cull_ms = 0.1`, `bfs2_ms = 0.1` (`culled = 130`, `bfs2_nodes = 5`).
- `Astrocortex` `5 000` узлов: `index_ms = 11.4`, `cull_ms = 0.1`, `bfs2_ms = 0.1` (`culled = 169`, `bfs2_nodes = 5`).
- `Astrocortex` `10 000` узлов: `index_ms = 16.7`, `cull_ms = 0.0`, `bfs2_ms = 0.0` (`culled = 169`, `bfs2_nodes = 5`).
- `Astrocortex` `50 000` узлов: `index_ms = 66.5`, `cull_ms = 0.3`, `bfs2_ms = 0.1` (`culled = 961`, `bfs2_nodes = 5`).
- `npm audit --omit=dev`: `0` уязвимостей (`info:0, low:0, moderate:0, high:0, critical:0`).
- 3D-прототип `stellar-proto.html` (1280×800, HDR HalfFloat ACES Filmic): `36–40 FPS` при `56 965 – 106 008` звёзд (`0` ошибок WebGL/GLSL).

## 4. База данных и резервные копии
- Живая БД `server/data/deep-profile.sqlite`: `PRAGMA integrity_check = ok`, **`93`** таблицы, миграции `phaseA_v5`, `universe_v1`, `core_v1`, `core_v2`, `ecosystem_v20`, `phase10_hardening`, все **`5`** профилей сохранены (`voice_entries`: `0` строк, таблица сохранена).
- Резервная копия до Phase 10: `server/backups/deep-profile-pre-phase10.sqlite` (`1069056` bytes, SHA-256 `23651c3226bd53505d6fef8b2b28a1a8882ee8311c6545aadf97fa8c202fda39`).

## 5. Что НЕ тестировалось автоматически (честный перечень)
- Живой SMTP / email OTP провайдер и реальный Web Push/FCM/Telegram транспорт.
- Внешние боевые ключи Gemini/OpenAI.
- Визуальный E2E-прогон нового `Universe3DCanvas.tsx` в живом браузере и повторный скриншот финальной правки `HERO_STAR_FRAG` / `390×844` в `stellar-proto.html` (ранее браузерный сабагент `flash` получил `429 RESOURCE_EXHAUSTED`).
- Внешний пентест и нагрузочное тестирование в многонодовой cloud-среде.
