# CONSENT_AND_PRIVACY — DEEP PROFILE (`deep-profile-2.0.0-rc1`)

## 1. Принципы приватности
- Приватность — исходное состояние для SOLO, DUO и CARE.
- Одно согласие никогда не даёт права на другую задачу или другое пространство.
- Клиентское поле `remote: true` не является доказательством без серверной проверки (`resolveConsentGranted` + `consentEpoch`).
- Отказ от передачи данных не блокирует базовую поддержку в SOLO.

## 2. Семь гранулярных областей (`/api/consents/granular/:scope`)
Управляются раздельно в `MemoryView.tsx` и `server/modules/governance.ts`. Отзыв `memory_extraction` немедленно исключает звёзды `DEEP UNIVERSE` и историю из промпта `buildProfileMemorySnapshot` (проверено автотестом).

## 3. Одноразовые per-request согласия (`/v1/consents`)
Таблица `v1_consent_grants` фиксирует: `owner_profile_id`, `recipient_scope`, `purpose`, `content_ids_json`, `consent_version`, `consent_epoch`, `request_id`, `issued_at`, `expires_at`, `revoked_at`. Любой отзыв повышает `consentEpoch` и инвалидирует выполняющиеся запросы ИИ (`403 CONSENT_EPOCH_STALE`).

## 4. Пять уровней раскрытия DUO (`DEEP ADAPTIVE DISCLOSURE`)
1. Full Privacy (по умолчанию)
2. Voluntary Disclosure
3. Approved Summary
4. Joint Work
5. Shared Relationship History

Правка черновика после одобрения сбрасывает подтверждение; приватные черновики `DUO` никогда не попадают в общий чат, `DUO Insight Center` или `Shared Companion`.

## 5. Жизненный цикл и удаление данных
- `DELETE /v1/pairs/:id`: мгновенно переводит пару в `terminated`, отзывает инвайты, `v1_consent_grants`, видимость `v1_moments` (`404`), отменяет `notification_outbox` и планирует `pair_deletion_jobs` (`+24h`); фоновый `PairDeletionWorker` физически удаляет треды, сообщения, встречи, моменты и outbox разорванной пары, сохраняя `SOLO`.
- `DELETE /api/data/wipe`: удаляет данные профиля из таблиц SOLO, `universe_*`, `astrocortex_node_meta`, `astrocortex_edge_meta`, `idempotency_keys`, `v1_hypotheses`, `v1_consent_grants`, `notification_outbox`, `account_blocks`.
- `/v1/auth/otp/request`: не раскрывает наличие или отсутствие аккаунта (одинаковый HTTP `200`), хранит только salted SHA-256 `code_hash`, соблюдает `60s` cooldown.
- Приложение честно не обещает удалить уже просмотренные сообщения или внешние снимки экрана.
