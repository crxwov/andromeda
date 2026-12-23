# ROADMAP — DEEP PROFILE (Phase A → Phase G)
*(Каноническая спецификация плана реализации **#16 — `DEEP_PROFILE_IMPLEMENTATION_ROADMAP.md`** по инвентарю §17. **Ограничение:** только Phase A завершена; Phase B–G НЕ ЗАПУЩЕНЫ без отдельного разрешения пользователя).*

---

## Стандартная матрица фаз разработки (13 обязательных атрибутов §16)

- [x] **Base v4.0.0 & Phase A — Backup, Rollback, Субъектно-ролевая авторизация, Шифрование БД, Гранулярные согласия и CARE Feature Flag**
  - **Цель**: гарантировать сохранность существующей БД `deep-profile.sqlite`, закрыть открытые поля шифрованием, привязать сессии к субъекту/роли и изолировать `CARE` для несовершеннолетних.
  - **Зависимости**: исходная кодовая база `v4.0.0`.
  - **Затронутые компоненты**: `server/auth.ts`, `server/middleware.ts`, `server/crypto.ts`, `server/migrations/phaseA.ts`, `server/modules/governance.ts`, `src/components/AuthGate.tsx`, `src/components/MemoryView.tsx`.
  - **Документы**: `SECURITY.md`, `DECISIONS.md` (`ADR-001..012`), `ARCHITECTURE.md`, `PROJECT_STATE.md`.
  - **Миграции БД**: `phaseA_v5` (аддитивные: `auth_accounts`, `granular_consents`, `disclosure_grants`, `data_provenance`, дошифровка полей `AES-256-GCM`).
  - **Backend / Frontend**: субъектные токены `x-auth-token`, `403/404` в `resolveProfile`, базовая панель 7 согласий, `CSP` без `unsafe-inline`.
  - **AI-логика**: базовый контур error-transparency (`401 AI_NOT_CONFIGURED`).
  - **Безопасность**: `SHA-256` бэкап `deep-profile-pre-phaseA.sqlite`, `scrypt` + `timingSafeEqual`, `CARE_MINORS_ENABLED=false`, rate limit.
  - **Тесты**: `npm test` (`11/11` тестов контура Phase A `PASSED`), `npx tsc --noEmit`, браузерный дымовой тест на `3005`.
  - **Критерии завершения**: сохранность профилей (`5` записей), `PRAGMA integrity_check = ok`, откат проверен.
  - **Критерии остановки / отката**: скрипт `rollbackPhaseA` / `restoreFromBackup`.
  - **Риски**: локальное соседство `.encryption.key` и бэкапов на одном диске (закрывается в Phase G); унаследованные конфликты `CONF-01..08` и `voice.ts` зафиксированы на Phase B–E.

- [x] **Security Hotfix & Architecture Remediation — Серверная авторизация, изоляция CARE/DUO/AI, запрет query-токенов, нейтральные push и 20/20 security-тестов** *(БЕЗ запуска Phase B–G и БЕЗ DDL-миграций)*
  - **Цель**: закрыть исправимые P0/P1 уязвимости серверного периметра до старта продуктовых фаз **Phase B–G**.
  - **Затронутые компоненты**: [server/security/core.ts](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/server/security/core.ts) (новый), `server/{middleware,auth,db,aiClient,aiServices,pushService,telegramBot,index}.ts`, `server/modules/{governance,careEnhanced,relationshipsBridge,mindLifeSkills,voice}.ts`, `shared/types.ts`, `src/utils/api.ts`, `src/components/{CalendarView,MemoryView,RelationshipsView}.tsx`, `tests/{integration,security}.test.mjs`.
  - **Документы**: `SECURITY.md`, `DECISIONS.md` (`ADR-018`), `ROADMAP.md`, `TEST_REPORT.md`, `PROJECT_STATE.md`, `DEEP_PROFILE_FINAL_READINESS_REPORT.md`.
  - **Миграции БД**: `0` (схема SQLite осталась на `phaseA_v5`, `47` таблиц, все `5` профилей нетронуты).
  - **Безопасность**: закрытие P0 `care_admin`, `CareDelegation` + `InternalClinicalNote`, приватный `Safety Boundary` без `repairPausedForSafety`, 128-бит SHA-256 `48h` single-use инвайты + `accepted: true` + `429`, unified `Consent`/`Disclosure`/`Bridge` (6 направлений) + `consentEpoch`, `Prompt Injection` `<UNTRUSTED_DATA>` + `Output Privacy Validator`, запрет `query.authToken` (Blob-экспорт), `magic bytes` + `media_vault`, запрет `singleUserDemoMode` в production, нейтральные push/Telegram + подавление при `Separation`.
  - **Тесты**: `npm test` (`13/13` наборов `PASSED`, включая 20/20 проверок безопасности разрешённых и запрещённых путей), `tsc --noEmit` и `vite build` (`0` ошибок).
  - **За пределами этапа (остаются в Phase B–G)**: новая 3-пространственная навигация + сокрытие CARE в UI без роли, вывод `DEEP VOICE` и однократный экспорт, 18 доменов `SOLO`, модули `DUO 01–08`, 11+ ролей и 8-слойные отчёты `CARE`, полные UX-потоки `DEEP BRIDGE`, внешний `KMS/Vault`, `HTTPS/TLS/HSTS`, 30-дн. авто-ротация бэкапов, исследовательская витрина, 44 сквозных сценария, независимый внешний аудит и пентест.

- [ ] **Phase B — Визуальная система (`Graphite-First + Светлая тема`), 3-пространственная навигация, живой Home (§3, §9–10) и UI-фиксы *(НЕ НАЧАТА)***
  - **Цель**: перейти к единой редакторской визуальной системе, сжать верхнюю навигацию строго до 3 пространств (`SOLO`, `DUO`, условный `CARE`) и убрать критические UI/URL-уязвимости.
  - **Зависимости**: Phase A (`PASSED`).
  - **Затронутые компоненты**: `tokens.css`, `global.css`, `platform.css`, `Header.tsx`, `DashboardView.tsx`, `HabitsView.tsx`, `MindMapView.tsx`, `LifeView.tsx`, `WearView.tsx`, `pushService.ts`, `middleware.ts`.
  - **Документы**: `DESIGN_PLAN.md` (#15), `SECURITY.md` (#6–#8), `DECISIONS.md` (`ADR-015`, `ADR-016`).
  - **Миграции БД**: не требуются (только UI, middleware и сервис уведомлений; `voice_entries` не удаляется без экспорта).
  - **Backend**: удаление `req.query.authToken` из маршрутов скачивания; нейтральные тексты `pushService.ts` (без счётчиков/тем на lock-screen); клиентско-серверный `idempotencyKey`.
  - **Frontend**: `Graphite-First` + паритетная светлая тема; естественный старт без обязательного тестирования (§9); слияние 5 групп `Header.tsx` в <=3 пространства; сокрытие `CARE` без роли; **утверждённый Вариант A вывода `DEEP VOICE` (`ADR-017` #1)** — удаление вкладки/микрофона + кнопка однократного безопасного экспорта старых заметок `voice_entries` и очистка legacy-описания аудио в [governance.ts](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/server/modules/governance.ts#L53-L54).
  - **AI-логика**: не затрагивает LLM-пайплайн; отображает честный статус готовности AI.
  - **Безопасность (Gate B)**: отсутствие `authToken` в URL/истории браузера; lock-screen neutrality для push; соблюдение WCAG AA >= 4.5:1 и `prefers-reduced-motion`.
  - **Тесты**: security-тест запрета `?authToken=`, тест нейтрального push, браузерная проверка `390px` и `1280px` без горизонтального скролла и с нулём голосовых контролов.
  - **Критерии завершения**: пройдены Gate B и визуальная проверка в тёмной и светлой темах.
  - **Критерии остановки / отката**: немедленный останов при потере данных при экспорте `.ics` или поломке существующих роутов; откат git-ветки UI.
  - **Риски**: ломка привычных переходов при сжатии навигации — закрывается контекстным подменю внутри `SOLO`.

- [ ] **Phase C — `DEEP CORE`: 18 доменов `SOLO`, 5-стадийный `AI Orchestrator`, 12-слойная `DEEP MEMORY`, `Consent Filter` и вывод `voice.ts` *(НЕ НАЧАТА)***
  - **Цель**: перевести AI с простых вызовов на целостное интеллектуальное ядро с 18 доменами `SOLO`, проверкой гипотез, управлением памятью, Data-Only защитой и полной фильтрацией согласий.
  - **Зависимости**: Phase A, Phase B (`SECURITY Gate B`).
  - **Затронутые компоненты**: `shared/types.ts` (расширение с `14` до `18` доменов без поломки шкал `A–M`), `server/aiOrchestrator.ts` (новый), `server/aiServices.ts`, `server/modules/memoryGraph.ts`, `server/modules/voice.ts` (деактивация `410 GONE` по `ADR-015`).
  - **Документы**: [DEEP_PROFILE_AI_CORE_SPECIFICATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_PROFILE_AI_CORE_SPECIFICATION.md) (#4), [DEEP_PROFILE_MEMORY_AND_KNOWLEDGE_ARCHITECTURE.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_PROFILE_MEMORY_AND_KNOWLEDGE_ARCHITECTURE.md) (#5), [DEEP_PROFILE_AI_ORCHESTRATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_PROFILE_AI_ORCHESTRATION.md) (#14), [DEEP_SOLO_MASTER_SPECIFICATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_SOLO_MASTER_SPECIFICATION.md) (#9).
  - **Миграции БД**: аддитивная `phaseC` (12 типов записей памяти, 10-польная модель гипотез, направленные рёбра `Knowledge Graph`, `consentEpoch` снэпшоты). Обязательный скрипт `down`.
  - **Backend**: раздельный конвейер `Stage 0 (Security/Consent/Safety) → Stage 1 (Reply) → Stage 2 (Extract) → Stage 3 (Analyze) → Stage 4 (Hypothesis Audit) → Stage 5 (Memory/Graph Write)`; централизованный `buildProfileMemorySnapshot` по всем v4-таблицам строго через фильтр 8 параметров согласия.
  - **Frontend**: индикация эпистемических статусов (`REPORTED..DISPUTED`), оспаривание и исправление выводов Companion без скрытой «магии».
  - **AI-логика**: запрет диагнозов, запрет смешения корреляции с причиной, 5 запретов `Micro → Macro`, калиброванное признание `UNKNOWN`.
  - **Безопасность (Gate C)**: строгая `data_only` обёртка против Prompt Injection; немедленная инвалидация кэшей/саммари при изменении `consentEpoch`; отключение маршрутов `/api/voice/*` (`410 GONE`) по **Варианту A** (`ADR-017` #1).
  - **Тесты**: unit + AI-eval (Prompt Injection, отзыв согласий, запрет превращать 1 фразу в черту, честный `401 AI_NOT_CONFIGURED`).
  - **Критерии завершения**: 100% покрытие фильтра согласий, обратимый откат `phaseC`.
  - **Критерии остановки / отката**: любое просачивание отозванного поля в сгенерированный промпт = критический блокер.
  - **Риски**: рост задержек при 5 стадиях — решается асинхронным фоном Stages 2–5 после быстрого Stage 1 ответа.

- [ ] **Phase D — `DEEP SOLO UX`: 8 систем самопознания, `Progress` (12 подмодулей), `Life Map`, `Memory Album` (без аудио) *(НЕ НАЧАТА)***
  - **Цель**: реализовать полный пользовательский опыт `DEEP SOLO` поверх ядра Phase C.
  - **Зависимости**: Phase C (`SECURITY Gate C`).
  - **Затронутые компоненты**: `AssistantView.tsx`, `PersonaSettingsView.tsx`, `KnowledgeGraphView.tsx`, `MindMapView.tsx`, `LifeView.tsx`, `GoalsView.tsx`, `HabitsView.tsx`, `ReportView.tsx`, `server/modules/mediaVault.ts`.
  - **Документы**: [DEEP_SOLO_MASTER_SPECIFICATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_SOLO_MASTER_SPECIFICATION.md) (#9), `DESIGN_PLAN.md` (#15).
  - **Миграции БД**: аддитивная `phaseD` (`memory_album_items` без аудио, `goal_evolution`, `strength_profiles`, `procrastination_checks`).
  - **Backend / Frontend**: все 8 систем `SOLO` и 12 подмодулей `Progress` (вкл. лёгкий бережный юмор про прокрастинацию без стыда), `Life Map` (`Galaxy / Tree / Map`), шифрованный `Memory Album` только для фото/видео/документов.
  - **AI-логика**: адаптация стиля/глубины `Persona`, запрет оценочных ярлыков и давления.
  - **Безопасность (Gate D)**: проверка сигнатур `magic bytes`, лимитов размера, согласия `media_vault` и `path.basename`; полное отсутствие аудио/голоса (§10).
  - **Тесты**: сценарии `S-01..S-12` из [DEEP_PROFILE_SCENARIO_TEST_CATALOG.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_PROFILE_SCENARIO_TEST_CATALOG.md), тест загрузки поддельных расширений.
  - **Критерии завершения / остановки / риски**: пройдена Gate D и проверка производительности ленивых чанков; риск визуальной перегрузки закрывается контекстным раскрытием разделов.

- [ ] **Phase E — Полный `DEEP DUO`: `26` базовых механизмов + `8` новых систем (`01–08`, вкл. `DEEP RELATIONSHIP CARE`) + `15` доп. механизмов *(НЕ НАЧАТА)***
  - **Цель**: построить защищённое пространство пары (`DEEP ROMANCE`) и дружбы (`DEEP FRIENDSHIP`) с полным закрытием `SEC-DUO-01..08`, `CONF-01..08` и 9 решений Round 2 (`ADR-013`, `ADR-014`).
  - **Зависимости**: Phase B, Phase C (`Consent/AI Security Gates`).
  - **Затронутые компоненты**: декомпозиция `relationshipsBridge.ts` → `server/modules/duo/{foundation,disclosureSafety,communicationBridge,understandingDynamics,trustBoundariesReciprocity,intimacyCommitmentCompatibility,relationshipCare,separationLegacy}.ts`, [RelationshipsView.tsx](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/src/components/RelationshipsView.tsx), `pushService.ts`.
  - **Документы**: [DEEP_DUO_SPECIFICATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_DUO_SPECIFICATION.md) (#10), [DEEP_BRIDGE_SPECIFICATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_BRIDGE_SPECIFICATION.md) (#12), `SECURITY.md` (#6–#8).
  - **Миграции БД**: аддитивная `phaseE` (по образцу `phaseA.ts`): `duoKind` (`legacy_unclassified` до согласия обоих — `ADR-013` #1), приватная таблица `duo_safety_signals`, **128-бит `duo_invites` с фиксированным `TTL = 48 часов`** (`ADR-017` #2) и возможностью повторного выпуска, таблицы модулей `01–08` (вкл. изолированный `duo_care_*` по `CONF-08`), 4-слойный `Legacy` с `authorProfileId`, раздельными правами медиа и конечным `90`-дневным клирингом невостребованных буферов (`ADR-017` #6).
  - **Backend / Frontend**: единый мобильный хаб `390px` (без голоса); приватный vs совместный компаньоны; `L1–L5` + TTL жизненный контекст; `Shared Future` по двойному согласию; **ноль процентов/рейтингов совместимости**; 3 раздельных действия `LEGACY`.
  - **AI-логика**: Step-0 `Safety Boundary`, учёт `DISPUTED` позиций без вынесения суждений, `Needs` (`потребность ≠ желание ≠ просьба ≠ граница`), `DUO-CARE-01` без слежки.
  - **Безопасность (Gate E — Production Gate `ADR-014`)**: закрытие **`5 P0` + `3 P1` (`SEC-DUO-01..08`)** — невидимые сигналы насилия + нейтральный/паузный режим без раскрытия инициатора; безопасный push без тем помощи; 128-бит инвайт; `singleUserDemoMode` строго в DEMO-песочнице; реальный `DUO` строго для 2 `auth_accounts`.
  - **Тесты**: **27 сценариев `DUO`** + DUO-часть **44 сквозных сценариев** с `Mock AI` строго в `tests/`, тесты на откат `phaseE`, `CONF-01..08` и `SEC-DUO-01..08`.
  - **Критерии завершения / отката / риски**: ноль открытых `P0` (`ADR-014`), неразрушающий выход и сохранение личной истории второго участника; риск перегрузки интерфейса закрыт единым контекстным хабом (`ADR-013` #8).

- [ ] **Phase F — Профессиональный `DEEP CARE` (`11+` ролей, `InternalClinicalNote` vs Клиент, Crisis Routing, Изоляция несовершеннолетних) *(НЕ НАЧАТА)***
  - **Цель**: реализовать безопасную экосистему сопровождения специалистами с жёсткой изоляцией клинических заметок, запретом HR-скоринга и странозависимой кризисной маршрутизацией.
  - **Зависимости**: Phase C, Phase E (`BRIDGE / ACL / Safety Engine`).
  - **Затронутые компоненты**: `shared/types.ts` (`CareStaffRole` 3 → `11+`), `server/modules/careEnhanced.ts`, новый `server/modules/proCare/*`, [CareModeView.tsx](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/src/components/CareModeView.tsx), [CrisisScreen.tsx](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/src/components/CrisisScreen.tsx).
  - **Документы**: [DEEP_CARE_MASTER_SPECIFICATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_CARE_MASTER_SPECIFICATION.md) (#11), [DEEP_BRIDGE_SPECIFICATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_BRIDGE_SPECIFICATION.md) (#12).
  - **Миграции БД**: аддитивная `phaseF` (`care_role_assignments`, `pro_care_internal_notes` отдельно от `pro_care_client_summaries`, 8-уровневый слой отчётов, изолированный адаптер для несовершеннолетних).
  - **Backend / Frontend / AI**: 11+ ролей (психолог, психотерапевт, психиатр, врач, супервизор, медбрат/сестра, куратор, кризис-консультант, орг-админ, опекун, исследователь), `Personal` vs `Professional Workspace`, преклинические отчёты и 5 пар коллаборации без ИИ-диагноза, `org_admin` без доступа к личным профилям.
  - **Безопасность (Gate F)**: таблица `ward ↔ specialist`, закрытие P0-доступа `care_admin` к клиническим записям ([middleware.ts:81](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/server/middleware.ts#L81)), изоляция `InternalClinicalNote` от клиента и админа, предварительный исследовательский порог **`k >= 10` + подавление малых групп + оценка re-ID** (`ADR-017` #4 — без признания достаточной гарантией до внешней проверки), странозависимые горячие линии, **строгая блокировка `CARE_MINORS_ENABLED = false`** в production до отдельной юридической, клинической и технической проверки (`ADR-004` / `ADR-017` #3).
  - **Тесты**: сценарии `S-26..S-35` (изоляция клинических заметок, запрет HR-отчётов, защита границ ребёнка, кризисная маршрутизация).
  - **Критерии завершения / отката / риски**: ноль утечек `InternalClinicalNote` в `SOLO`/`ward` и ноль HR-оценок; риск смешения с `DUO-CARE-01` снимается строгим разделением пространств (`CONF-08`).

- [ ] **Phase G — `Telegram`, `Android APK`, `OWASP`, KMS/TLS, 8-осевой AI Benchmark и сквозное QA *(НЕ НАЧАТА)***
  - **Цель**: довести экосистему до промышленной готовности по безопасности, мобильному приложению и автономному качеству AI.
  - **Зависимости**: Phase A–F (`Security Gates B–F PASSED`).
  - **Затронутые компоненты**: `server/telegramBot.ts`, `android/` (Capacitor APK), серверный TLS/HSTS-слой, менеджер ключей (ENV/KMS), весь набор UI/API-роутов.
  - **Документы**: [DEEP_PROFILE_TRACEABILITY_MATRIX.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_PROFILE_TRACEABILITY_MATRIX.md) (#17), [DEEP_PROFILE_SCENARIO_TEST_CATALOG.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_PROFILE_SCENARIO_TEST_CATALOG.md) (#18), `SECURITY.md`.
  - **Миграции БД**: не требуются (только перенос секретов/бэкапов и аудит индексов).
  - **Backend / Frontend / AI**: независимые тумблеры интеграций (Telegram, Android, Push, календарь, медиа, AI, импорт/экспорт — без голоса!); 8-осевой бенчмарк AI (контекст, противоречия, память/исправления, смена состояния, приватность, неопределённость, естественность, анти-галлюцинации); 8-шаговая ротация ключей.
  - **Безопасность (Gate G)**: OWASP API/Web/Mobile audit, обязательные `HTTPS/TLS + HSTS`, вынос `DEEP_PROFILE_ENCRYPTION_KEY` во **внешний управляемый vendor-agnostic `KMS / Vault`** без привязки к поставщику (`ADR-017` #5), тестирование 30-дневной ротации зашифрованных бэкапов и отката.
  - **Тесты**: все **`44` сквозных сценария (`S-01..S-44`)** в коде/E2E (`PASSED`), `browser QA` + Android APK дымовой тест.
  - **Критерии завершения / отката**: `0` открытых `P0/P1`, выполненный 10-пунктовый Definition of Done.
  - **Риски**: расхождение поведения Telegram/Android и Web по нейтральным уведомлениям — закрывается единым серверным `Notification Neutralizer`.

---

## Матрица соответствия ключевых модулей (Обновлено после аудит-ревизии §14)

| Область экосистемы | Текущее состояние (Phase A) | Выявленные противоречия и пробелы | Целевая фаза | Каноническая спецификация |
|---|---|---|---|---|
| **`VOICE` Исключение (§10)** | В коде есть `voice.ts`, `VoiceView.tsx`, `Header.tsx` (`DEEP VOICE`), `voice_entries` | **Прямой конфликт `ADR-015`**: в новой спецификации голос полностью исключён; код не удалён в силу запрета правок кода на этапе архитектуры | **Phase B–C** | [DECISIONS.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/DECISIONS.md) (`ADR-015`) |
| **Навигация 3 пространств (§3)** | В `Header.tsx` 5 групп (`solo`, `mind_life`, `relationships`, `care`, `settings`), вкладка `care` открыта всем | Сжать до 3 (`SOLO`, `DUO`, условный `CARE` по роли), `BRIDGE` строго внутри потоков | **Phase B** | [DESIGN_PLAN.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/DESIGN_PLAN.md) (#15) |
| **`DEEP INTELLIGENCE` (§4)** | `aiServices.ts` с простым вызовом и неполным покрытием v4-таблиц; тесты `401` | Нет 5-стадийного `AI Orchestrator`, 12 типов памяти, 10-польной модели гипотез, централизованного фильтра согласий | **Phase C** | [AI_CORE_SPECIFICATION](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_PROFILE_AI_CORE_SPECIFICATION.md) (#4) |
| **`DEEP SOLO` (18 доменов, §5)** | `shared/types.ts` содержит 14 клинических `DomainId`; 8 систем и 12 модулей `Progress` описаны частично | Расширить до 18 доменов с сохранением шкал `PHQ/GAD/PCL/DES`; внедрить 8 систем, 12 `Progress` (вкл. мягкий юмор про прокрастинацию) | **Phase C–D** | [DEEP_SOLO_MASTER_SPECIFICATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_SOLO_MASTER_SPECIFICATION.md) (#9) |
| **`DEEP DUO` (8 модулей `01–08`, §6)** | В коде базовая пара `relationshipsBridge.ts` + схема `disclosure_grants` (`PARTIAL`) | Отсутствуют `duoKind`, модули `01–08` (вкл. `DUO-CARE-01` в `duo_care_*`), 15 доп. механизмов, закрытие `SEC-DUO-01..08` | **Phase E** | [DEEP_DUO_SPECIFICATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_DUO_SPECIFICATION.md) (#10) |
| **`DEEP CARE` (11+ ролей, §7)** | 3 роли `CareStaffRole`; открытая вкладка; `CARE_MINORS_ENABLED=false`; базовые алерты | Реализовать 11+ ролей, изоляцию `InternalClinicalNote`, 8-уровневую отчётность, запрет HR-скоринга (`org_admin`), сохраняя `CARE_MINORS_ENABLED=false` до сертификации | **Phase F** | [DEEP_CARE_MASTER_SPECIFICATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_CARE_MASTER_SPECIFICATION.md) (#11) |
| **Сквозная трассировка & 44 сценария** | В автотестах пройдены только `11/11` тестов Phase A | `0/44` сквозных сценариев выполнены в коде (`DOCUMENTED` / `NOT_TESTED` в коде) | **Phase C–G** | [TRACEABILITY_MATRIX](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_PROFILE_TRACEABILITY_MATRIX.md), [SCENARIO_CATALOG](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_PROFILE_SCENARIO_TEST_CATALOG.md) |
