# API — DEEP PROFILE ECOSYSTEM (`v4.0.0`)

Базовый префикс: `/api` (Express, JSON UTF-8, заголовок контекста `x-profile-id`, опциональный токен сессии `x-auth-token`).

## Заголовки безопасности и конфиденциальности
- Все ответы `/api` возвращают `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Cache-Control: no-store` и `Content-Security-Policy` (`script-src 'self'`).
- На `/api/auth/login`, `/api/auth/register`, `/api/ai/test` и `/api/report/analyze` включён rate-limiting (`429 RATE_LIMITED`).
- `DELETE /api/data/wipe` отправляет заголовок `Clear-Site-Data: "storage"`.

---

## 1. Health и аутентификация (`server/index.ts`, `server/auth.ts`, `server/middleware.ts`)
- `GET /api/health` — состояние БД, шифрования, ИИ, Push, Telegram, `minorsCareEnabled`, `singleUserDemoMode`, `schemaVersion`.
- `GET /api/auth/status` — проверка субъектной сессии (`accountId`, `accountRole`, `allowedProfileIds`, `singleUserDemoMode`, `securityWarning`).
- `POST /api/auth/register` — регистрация первого `owner` или изолированного `member` (назначение `specialist`/`care_admin` требует активной роли `owner`/`care_admin`).
- `GET /api/auth/accounts` — список учётных записей (только `owner` / `care_admin`).
- `POST /api/auth/login` — вход по логину/паролю (`scrypt` + `timingSafeEqual`) с привязкой токена к профилям и роли.
- `POST /api/auth/logout` — отзыв текущей сессии.
- `POST /api/auth/disable` — отключение парольной защиты (запрещено при >1 аккаунте — `409 MULTI_USER_AUTH_REQUIRED`).
- `PATCH /api/auth/auto-lock` — изменение таймера автоблокировки (`5..240` минут).

## 2. Профили, гранулярные согласия, Disclosure, Provenance и настройки модели (`server/index.ts`, `server/modules/governance.ts`)
- `POST /api/settings/server-ai`, `POST /api/ai/test` — настройка и тест серверного ИИ (в мультиаккаунтном режиме доступно только `owner`/`care_admin`).
- `GET /api/profiles`, `POST /api/profiles`, `PATCH /api/profiles/:id` — профили с привязкой к аккаунту, защитой от самоповышения роли и блокировкой создания/активации несовершеннолетних (`CARE_MINORS_ENABLED=false`).
- `GET /api/consent`, `POST /api/consent` — legacy-совместимость для `ai_dialogue`.
- `GET /api/consents/granular`, `PUT /api/consents/granular/:scope` — 7 независимых согласий (`ai_dialogue`, `memory_extraction`, `proactive_checkin`, `solo_to_duo_bridge`, `solo_to_care_bridge`, `media_vault`, `wear_telemetry`).
- `GET /api/disclosure/:relId`, `PUT /api/disclosure/:relId`, `POST /api/disclosure/:relId/revoke` — управление 5 уровнями раскрытия в `DUO` и мгновенный отзыв контекста.
- `GET /api/provenance`, `POST /api/provenance/:id/confirm`, `POST /api/provenance/:id/dispute` — просмотр, подтверждение и оспаривание происхождения записей/выводов.

## 3. Глубокое исследование и адаптивное интервью (`server/index.ts`)
- `GET /api/answers` — расшифрованные ответы активного профиля.
- `POST /api/answers` — сохранение ответа (шифрование `text_value`, триггер `detectTextCrisis` при кризисном тексте или суицидальных пунктах).
- `DELETE /api/answers/:questionId` — удаление ответа.
- `GET /api/fears`, `PUT /api/fears` — чтение и сохранение карты страхов (Раздел C, включая собственные формулировки пользователя).
- `POST /api/interview/probe` — адаптивный уточняющий вопрос ИИ с проверкой кризиса и контекста предыдущих ответов.

## 4. Аналитический отчёт из 16 разделов (`server/index.ts`, `server/aiServices.ts`)
- `GET /api/reports` — список сформированных персональных отчётов.
- `POST /api/report/analyze` — SSE-поток (`text/event-stream`) с 5 реальными этапами: `systematize` → `screenings` → `cross_patterns` → `contradictions` → `synthesize_report`. При отсутствии согласия или ИИ-ключа немедленно отдаёт событие `error` (`CONSENT_REQUIRED` / `AI_NOT_CONFIGURED`).

## 5. Вредные привычки и зависимости 4.1–4.7 (`server/index.ts`)
- `GET /api/habits/answers`, `POST /api/habits/answers` — ответы по категориям `nicotine`, `alcohol`, `substances`, `medications`, `behavioral`, `reasons`, плюс детекция медицинских рисков.
- `GET /api/habits/cravings`, `POST /api/habits/cravings`, `DELETE /api/habits/cravings/:id` — журнал тяги и срывов без осуждения (принимает локальную дату клиента `YYYY-MM-DD`).
- `GET /api/habits/plans`, `POST /api/habits/plans/generate` — персональные планы снижения привычки на базе ИИ с предупреждением о врачебной оценке при риске физической зависимости.

## 6. Личный ИИ-помощник (`server/index.ts`)
- `GET /api/assistant/conversations`, `POST /api/assistant/conversations`, `DELETE /api/assistant/conversations/:id`
- `GET /api/assistant/conversations/:id/messages`, `POST /api/assistant/conversations/:id/messages` — диалог с опорой на ответы исследования, привычки, трекер и цели (`evidenceBasis`, `structuredPlan`, детектор кризиса).

## 7. Цели и календарь `.ics` (`server/index.ts`, `server/ics.ts`)
- `GET /api/goals`, `POST /api/goals`, `POST /api/goals/:id/decompose`, `DELETE /api/goals/:id` — цели и ИИ-декомпозиция с учётом `dailyAvailableMinutes`.
- `GET /api/calendar`, `POST /api/calendar`, `DELETE /api/calendar/:id` — задачи, события, напоминания и упражнения.
- `POST /api/calendar/:id/missed-support` — бережная ИИ-коррекция пропущенной задачи без чувства вины.
- `GET /api/calendar/export.ics` — экспорт расписания в формате iCalendar RFC 5545.

## 8. Трекер состояния и периодические обзоры (`server/index.ts`)
- `GET /api/checkins`, `POST /api/checkins`, `DELETE /api/checkins/:id` — ежедневные отметки (настроение, тревога, энергия, сон, стресс, спокойствие, помощь, режим `every_two_days`).
- `GET /api/reviews`, `POST /api/reviews/generate` — недельные/месячные ИИ-обзоры динамики с `evidenceBasis`.

## 9. Напоминания, Web Push и Telegram (`server/index.ts`, `server/telegramBot.ts`, `server/pushService.ts`)
- `GET /api/reminders`, `PUT /api/reminders` — частота, тихие часы, каналы доставки.
- `GET /api/push/vapid-public-key`, `POST /api/push/subscribe`, `DELETE /api/push/subscribe`, `POST /api/push/test` — VAPID Web Push.
- `POST /api/settings/telegram`, `GET /api/telegram/status`, `POST /api/telegram/link-code`, `DELETE /api/telegram/link` — настройка токена бота и одноразовая привязка `/link DP-XXXXXX`.

## 10. DEEP MIND (`/api/mind`, `server/modules/mindLifeSkills.ts`)
- `GET /api/mind/dna`, `PUT /api/mind/dna` — профиль `Personal DNA` (ценности, сильные стороны, стили решений и взаимодействия).
- `GET /api/mind/nodes`, `POST /api/mind/nodes`, `DELETE /api/mind/nodes/:id` — 20-категорийная карта внутреннего мира и персональная база знаний (объединяет подтверждённые заметки пользователя и производные ссылки из ответов/страхов/целей/привычек).
- `GET /api/mind/patterns` — **Pattern Detector** (прозрачный подсчёт совпадений сна, энергии, стресса, тяги, метрик Wear и помогающих ресурсов).
- `GET /api/mind/decisions`, `POST /api/mind/decisions` — Decision Lab и Future Simulator (реалистичный / лучший / осторожный сценарии через ИИ при согласии).

## 11. Assessment Studio (`/api/assessment-studio`, `server/modules/mindLifeSkills.ts`)
- `GET /api/assessment-studio/sessions` — сохранённые сессии и разборы.
- `POST /api/assessment-studio/sessions` — запуск `weekly_checkin`, `mini_ai` или `deep_investigation` (курированный или ИИ-сгенерированный опросник с возможностью пропуска вопросов).
- `POST /api/assessment-studio/sessions/:id/complete` — завершение сессии, кризис-фильтр и локальный либо ИИ-разбор с разделением фактов, гипотез и ограничений.

## 12. DEEP LIFE (`/api/life`, `server/modules/mindLifeSkills.ts`)
- `GET /api/life/chapters`, `POST /api/life/chapters`, `DELETE /api/life/chapters/:id` — жизненные главы.
- `GET /api/life/events`, `POST /api/life/events`, `DELETE /api/life/events/:id` — события линии жизни (`Life Timeline`).
- `GET /api/life/capsules`, `POST /api/life/capsules`, `DELETE /api/life/capsules/:id` — капсулы памяти (`Memory Capsule`).
- `GET /api/life/energy-budget` — **Energy Planner & What Changed?**: расчёт текущей нагрузки календаря vs дневного бюджета времени (`dailyAvailableMinutes`) и сравнение динамики чекинов/навыков.

## 13. DEEP SKILLS (`/api/skills`, `server/modules/mindLifeSkills.ts`)
- `GET /api/skills` — каталог 14 жизненных и психологических навыков и зашифрованный прогресс.
- `PUT /api/skills/:skillId` — отметка упражнений, уровня и личных заметок.

## 14. DEEP WEAR (`/api/wear`, `server/modules/mindLifeSkills.ts`)
- `GET /api/wear/consents`, `PUT /api/wear/consents` — гранулярные согласия по категориям (`sleep`, `activity`, `heartRate`, `recovery`).
- `GET /api/wear/metrics`, `POST /api/wear/metrics`, `DELETE /api/wear/metrics/:id` — приём/ручной импорт контекстных метрик с проверкой активного согласия по каждой категории (`403` при отзыве).

## 15. DEEP VOICE (`/api/voice`, `server/modules/voice.ts`)
- `GET /api/voice` — список голосовых записей профиля.
- `POST /api/voice` — загрузка зашифрованного AES-256-GCM аудиофайла в бинарное хранилище (`audioBase64`) + транскрипта.
- `GET /api/voice/:id/audio` — расшифрованная выдача аудиопотока владельцу профиля.
- `PATCH /api/voice/:id` — редактирование транскрипта и заголовка пользователем.
- `POST /api/voice/:id/reflect` — `Voice Reflection` (выделение тем и следующего шага через ИИ).
- `POST /api/voice/:id/to-task` — перенос извлечённого шага в календарь.
- `DELETE /api/voice/:id` — удаление метаданных и зашифрованного файла на диске.

## 16. DEEP RELATIONSHIPS и DEEP BRIDGE (`server/modules/relationshipsBridge.ts`)
Все маршруты отклоняют профили в `CARE MODE` (`403 CARE_MODE_ISOLATED`) и проверяют членство текущего `profileId` в `relId` (`403 FORBIDDEN`).
- `GET /api/relationships`, `POST /api/relationships`, `POST /api/relationships/join`, `POST /api/relationships/:relId/consent` — создание пространства пары (`PAIR-XXXXXX`), вход по коду приглашения, управление согласием.
- `GET /api/relationships/:relId/cases`, `POST /api/relationships/:relId/cases`, `PATCH /api/relationships/:relId/cases/:caseId` — жизненный цикл `RelationshipCase`, `Repair Mode` и нейтральный ИИ-синтез с блокировкой при признаках насилия или принуждения (`safetyBlock: true`).
- `GET /api/relationships/:relId/messages`, `POST /api/relationships/:relId/messages` — мессенджер пары и **Shared AI** с раздельным контекстом (без доступа к сольному дневнику/ответам).
- `GET /api/relationships/:relId/items`, `POST /api/relationships/:relId/items` — `shared_space`, `daily_connection`, `two_perspectives` (8 сфер без оценочного процента совместимости), `story`, `couple_assessment` (маскирует ответы без `shareWithPartner`).
- `GET /api/bridge/:relId` — список фрагментов: автору видны собственные `PRIVATE`-черновики; партнёр получает **только** `SHARED_BY_CONSENT` с принудительно очищенным `privateDraftContext: ""`.
- `POST /api/bridge/:relId/draft`, `POST /api/bridge/:relId/:shareId/send`, `POST /api/bridge/:relId/:shareId/reply` — черновик → ИИ-структурирование → предпросмотр/редактирование → явное подтверждение отправки (`consentConfirmed: true`).

## 17. DEEP CARE, аудит и управление данными (`server/index.ts`, `server/modules/careEnhanced.ts`)
Маршруты `/api/care/*` отклоняют личные профили (`403 PERSONAL_MODE` / `CARE_ONLY`).
- `GET /api/care/help-requests`, `POST /api/care/help-requests` — запросы помощи с полем `excludePeopleNote` и защитой от утечки к исключённым лицам.
- `PATCH /api/care/help-requests/:id` — смена статуса (`open` → `specialist_reviewing` → `resolved`), строго только для `specialist` / `coordinator` (`403 SPECIALIST_ONLY` для `ward`).
- `GET /api/care/alerts`, `PATCH /api/care/alerts/:id` — клинические оповещения и квитирование (`acknowledged`), только для `specialist` / `coordinator`.
- `GET /api/care/timeline`, `POST /api/care/timeline` — динамика сопровождения `Care Timeline`.
- `GET /api/care/support-plan`, `PUT /api/care/support-plan` — `Personal Support Plan` (пересмотр для роли `specialist`/`coordinator` с возможностью заметок подопечного).
- `GET /api/audit-logs` — журнал операций безопасности и доступа.
- `GET /api/data/export` — выгрузка персональных данных профиля в JSON.
- `DELETE /api/data/wipe` — полное удаление данных активного профиля, голосовых блобов и сброс локального кэша.
