# ARCHITECTURE — DEEP PROFILE ECOSYSTEM
*(Каноническая системная архитектура **#1 — `DEEP_PROFILE_SYSTEM_ARCHITECTURE.md`** по инвентарю §17).*

## 1. Общая системная архитектура

```
  [Web SPA / PWA (<=3 Spaces: SOLO | DUO | role-gated CARE)] ──┐
                                                                  ├──▶ [CORE BACKEND] ◀──▶ [5-Stage AI Orchestrator]
  [Android (Capacitor APK)] ──────────────────────────────────────┤            │
                                                                  │            ├──▶ [SQLite WAL + AES-256-GCM + Rollback]
  [Telegram Bot (Text / Strict Neutral Push)] ────────────────────┘            ├──▶ [Encrypted Media Vault (Photo/Video/Doc, ZERO Voice)]
                                                                               ├──▶ [Internal DEEP BRIDGE Gateway (4 Paths)]
                                                                               └──▶ [VAPID Neutral Push & Reminder Scheduler]
```

> **Принцип навигации (§3) и исключения голоса (§10)**: интерфейс пользователя строится не более чем вокруг **3 верхних пространств** (`МОЁ ПРОСТРАНСТВО — DEEP SOLO`, `ОТНОШЕНИЯ — DEEP DUO`, условный `CARE / СПЕЦИАЛИСТЫ — DEEP CARE`, скрытый без профессиональной роли/связи `ward`). **`DEEP BRIDGE`** является исключительно внутренним шлюзом преобразования и согласования (§3.4), а не отдельной вкладкой. **Голосовые функции полностью исключены из целевой архитектуры** (`ADR-015`).

## 2. Три изолированных пространства на едином ядре

### 2.1. DEEP SOLO (`mode = 'personal'`)
- **Динамическая модель человека**: `PERSON × SITUATION × STATE × TIME` с **18 исследовательскими доменами** (см. подробную 12-атрибутную матрицу и границы смешений в [DEEP_SOLO_MASTER_SPECIFICATION.md](docs/DEEP_SOLO_MASTER_SPECIFICATION.md)).
- **8 функциональных систем и 12 подмодулей прогресса**: `Assessments` (`154` вопроса `A–M`, `PHQ-9/A`, `GAD-7`, `PCL-5`, `DES-II` строго добровольно — §9), `Analysis` (`ANALYSIS-01`, 10-польная модель гипотез), `Insights`, `Knowledge Graph` (5 слоёв), `Companion/Bond/Persona`, `Growth`, `Progress` (12 подмодулей, вкл. прокрастинацию с лёгким поддерживающим юмором без стыда), `Support` + `DEEP HABITS 4.1–4.7`, `DEEP LIFE` (`Galaxy / Tree / Map`, `Chapters`, `Memory Capsule`, `Memory Album` без аудио), `DEEP SKILLS`, `DEEP WEAR` *(legacy `DEEP VOICE` выводится в `Phase B–C` по `ADR-015`)*.
- **12-уровневая версионируемая память (`DEEP MEMORY`)**: `fact`, `memory`, `interpretation`, `hypothesis`, `event`, `habit`, `goal`, `mood_state`, `pattern`, `contradiction`, `agreement`, `milestone` ([DEEP_PROFILE_MEMORY_AND_KNOWLEDGE_ARCHITECTURE.md](docs/DEEP_PROFILE_MEMORY_AND_KNOWLEDGE_ARCHITECTURE.md)).

### 2.2. DEEP DUO (`romance` / `friendship` / миграционный `legacy_unclassified`)
Строго для романтической пары и дружбы (расширение на родителей/детей и иные семейные связи запрещено). Включает 10 утверждённых архитектурных блоков и сквозные механизмы:
1. **`DEEP DUO FOUNDATION`**: старт уже существующей пары или дружбы без принудительного анкетирования и без pressure-уведомлений при разной активности участников; полное закрытие доступа к `SOLO` второго участника до его согласия; безопасная миграция прежних пар в `legacy_unclassified`.
2. **`DEEP ADAPTIVE DISCLOSURE` (5 уровней) и авторизация**: `1. Полная приватность → 2. Добровольное сообщение → 3. Согласованное резюме → 4. Совместная работа → 5. Общая история отношений`. Не является прогрессией или авто-разблокировкой функций; любой уровень/материал отзывается независимо с запретом дальнейшего использования отозванного контекста. Обязательна привязка сессии к субъекту и роли в многопользовательском режиме.
3. **`DEEP BRIDGE` (`6` режимов) и `DEEP RELATIONSHIP COMMUNICATION` (`COMMUNICATION-01`)**:
   - Единый базовый контур бережной формулировки, предпросмотра, редактирования и отправки с физическим исключением `privateDraftContext`. `DEEP BRIDGE` закрывает `6` подготовительных режимов трансформации отдельного послания/ответа, а **`COMMUNICATION-01`** (`ROMANCE` и `FRIENDSHIP`, **без замены и дублирования**) расширяет его в поток общения: `COMMUNICATION PATTERNS` (без подсчёта сообщений как оценки), `EMOTIONAL LANGUAGE` (несколько гипотез, без додумывания намерений), `MISUNDERSTANDING DETECTION`, `COMMUNICATION TRANSLATION` (сохранение эмоциональной правды автора без искусственного жаргона), `ACTIVE LISTENING` (с правом исправить пересказ), `COMMUNICATION ADAPTATION`, `DIFFICULT CONVERSATIONS`, `COMMUNICATION DEVELOPMENT` (продольные примеры без рейтингов), 3-режимный **`DEEP COMMUNICATION BRIDGE`** (`I WANT TO EXPRESS MYSELF`, `I WANT TO UNDERSTAND`, `LET'S UNDERSTAND EACH OTHER`) и опциональный `PROACTIVE COMMUNICATION INTERVENTION` (с кнопкой отказа).
   - **Разграничение модулей без дублирования**:
     - *VS `DEEP BRIDGE`*: единый Preview/Edit/Consent Engine, без второго контура отправки/черновиков.
     - *VS `MEDIATION` (`RelationshipCase` / `Conflict Memory` / `Repair`)*: `COMMUNICATION-01` разбирает диалоговые расхождения и сложные разговоры «в потоке» и при необходимости бесшовно эскалирует их в `RelationshipCase` без повторного пересказа и без дублирования статусов кейсов или `Agreements`; общий `Safety Boundary Gate` немедленно блокирует оба контура при признаках насилия/принуждения.
     - *VS `UNDERSTANDING`, `PORTRAIT` и `NEEDS`*: не ведёт отдельного хранилища модели пары — наблюдения стиля и продольные изменения общения (без рейтингов) пишутся с авторством и достоверностью в `DEEP RELATIONSHIP UNDERSTANDING` и отображаются в разделе общения `PORTRAIT`, а формулирование глубинных потребностей делегируется `DEEP RELATIONSHIP NEEDS` (`потребность ≠ желание ≠ просьба ≠ граница`).
4. **`DEEP DUAL INTERACTION` и `MESSENGER`**: изолированные `Private Companion` (`SOLO`) и `Shared Companion` (`DUO`), текстовый и медийный мессенджер (без голосовых функций — §10).
5. **`DEEP RELATIONSHIP UNDERSTANDING` (4 источника), `PORTRAIT`, `CASES` и `MEDIATION`**:
   - Понимание существующих отношений по 4 источникам (`совместная история`, `повседневная жизнь`, `взаимное восприятие`, `динамика отношений`) с сохранением различий позиций, запретом выдавать одностороннюю интерпретацию за общую истину и запретом додумывать мотивы второго участника.
   - Динамический **`DEEP RELATIONSHIP PORTRAIT`** (сильные стороны, ценности/интересы, общение, близость, воспоминания, повторяющиеся трудности, изменения) без рейтингов, процентов совместимости и оценок качества.
   - `RelationshipCase` (10 статусов), `DEEP MUTUAL INITIATIVE`, `Two Perspectives`, `Daily Connection`, `Couple Assessment`.
6. **`DEEP RELATIONSHIP NEEDS`** *(6 направлений + 4 механизма)*:
   - Направления: `Emotional Needs`, `Communication Needs`, `Personal Space Needs`, `Physical Closeness Needs` *(строго только в `DEEP ROMANCE`, добровольность и согласие)*, `Stability Needs`, `Shared Development Needs`.
   - Механизмы: `NEEDS DISCOVERY`, `NEEDS DIFFERENCES` (без объявления несовместимости), `NEEDS TRANSLATION`, `NEEDS EVOLUTION`.
   - Обязательное различие: **потребность ≠ желание ≠ просьба ≠ граница**; потребности одного не становятся автоматическими обязанностями другого; строгая приватность и индивидуальные согласия.
7. **`DEEP CONFLICT MEMORY`, `REPAIR MODE` и `TRUST-01 / DEEP TRUST ASYMMETRY`**:
   - Выявление повторяющихся конфликтных циклов и 8 шагов восстановления после конфликта.
   - **`TRUST-01 / DEEP TRUST ASYMMETRY`** (`ROMANCE` и `FRIENDSHIP`, **без дублирования существующих модулей**):
     - *Независимые состояния доверия (`INDEPENDENT TRUST STATES`)*: формируются строго раздельно для каждого участника (безопасность, честность, надёжность, готовность делиться, соблюдение договорённостей, сомнения, темп восстановления — **без процентов, рейтингов и шкал**); приватны до явного `Adaptive Disclosure`.
     - *Обнаружение асимметрии (`TRUST ASYMMETRY DETECTION`)* и *несинхронное восстановление (`ASYMMETRIC RECOVERY`)*: Shared Companion замечает расхождение темпов только по совместно доступному контексту, не раскрывая скрытые сомнения и не подталкивая к быстрому прощению или отказу от границ (`TRUST WITHOUT PRESSURE`, при признаках принуждения/насилия — немедленная блокировка через `DEEP SAFETY BOUNDARY`).
     - *Интеграция без дублирования*: разрыв ожиданий (`MUTUAL EXPECTATION GAP`) переводится в формулировки через общий контур `BRIDGE` / `COMMUNICATION-01`, а просьбы и границы делегируются `NEEDS`; конкретные условия восстановления фиксируются в `DEEP RELATIONSHIP AGREEMENTS`; продольная динамика (`ASYMMETRY EVOLUTION`) пишется в `DEEP RELATIONSHIP UNDERSTANDING` / `PORTRAIT` с `DataProvenance` и увязывается с `CONFLICT MEMORY` и `LIFECYCLE`.
8. **`DEEP RELATIONSHIP AGREEMENTS`, `BOUNDARIES-01`, `RECIPROCITY-01`, `SHARED SPACE` и `INTIMACY-01` / `COMMITMENT-01` / `COMPATIBILITY-01`**:
   - **`BOUNDARIES-01`** (+ `DEEP BOUNDARY NEGOTIATION`): 11 категорий (вкл. `Digital`, `Personal Space`, `Emotional`, `Physical` строго в `ROMANCE`), жёсткий замок `Non-Negotiable` для безопасности/согласия; договорённости пишутся в `AGREEMENTS`.
   - **`RECIPROCITY-01`** (+ `RECIPROCITY ASYMMETRY`): 12 направлений и классификация причин дисбаланса (перегрузка/истощение vs устойчивое уклонение) без подсчёта баллов, рейтингов и без дублирования UI-механизма `DEEP MUTUAL INITIATIVE`.
   - **`INTIMACY-01`** (+ `DEEP INTIMACY LANGUAGE` и `DEEP INTIMACY MOMENTS`): 11 направлений (романтика и физика изолированы от `DEEP FRIENDSHIP`), адаптивная пересматриваемая модель близости без фиксированного ярлыка, моменты в `DUO MEMORY` строго по согласию.
   - **`COMMITMENT-01`** (+ `DEEP COMMITMENT CLARITY`, `DEEP SHARED FUTURE`): 9 направлений, приватный разбор мотиваций в `Private Companion` (`Clarity`), интерактивное совместное будущее (самостоятельная модель для `FRIENDSHIP`).
   - **`COMPATIBILITY-01`** (+ `CONTEXT`, `POTENTIAL`, `EVOLUTION`): 11 направлений с учётом внешней нагрузки и различием `solvable` vs `fundamental` строго без процентов, рейтингов и советов «расстаться».
   - **Единая Safety-First модель и эпистемика (`DUO`)**: `DEEP SAFETY BOUNDARY` перенесён в **Step 0 Pre-Flight Gate** до любых шагов анализа/медиации; наблюдения маркируются статусами `REPORTED | CONFIRMED | INFERRED | HYPOTHESIZED | UNKNOWN | DISPUTED` (`10` полей гипотез) и сводятся в единый `DEEP RELATIONSHIP UNDERSTANDING` → `DYNAMICS` → `PORTRAIT` (полная спецификация 26 базовых + **8 новых систем `01–08`** + **15** доп. механизмов, карта зависимостей, **27 DUO-сценариев** и интеграция в **44 сквозных сценария** — в [docs/DEEP_DUO_SPECIFICATION.md](docs/DEEP_DUO_SPECIFICATION.md); 9 утверждённых решений по границам и UX — [DECISIONS.md](DECISIONS.md) → `ADR-013`, `ADR-014`).
   - Совместные договорённости с историей пересмотра и отмены + общий календарь/задачи/цели/даты.
9. **Специализация `DEEP FRIENDSHIP`, `DEEP ROMANCE REVIVAL` и `08. DEEP RELATIONSHIP CARE` (`DUO-CARE-01`)**: самостоятельные сценарии дружбы; 5 направлений `REVIVAL` с бюджетом и 5 ограничениями строго для `DEEP ROMANCE`; повседневная и эмоциональная взаимная забота в паре/дружбе (`10` направлений + `Care Translation`, `Care Moments`, `Care Adaptation`), строго отделённая от клинического `DEEP CARE` (`CONF-08` — пространство имён `duo_care_*`, ноль контроля, диагнозов и подсчёта долгов).
10. **`DEEP SAFETY BOUNDARY`, `SEPARATION` и `DEEP RELATIONSHIP LEGACY`**: немедленная блокировка медиации при насилии/угрозах/контроле и безопасный ограниченный режим `Shared Companion` без раскрытия приватных сигналов опасности; 5-этапное сопровождение расставания, безопасный односторонний выход и 4-слойное разделение прав в `LEGACY` (автор, личная копия, совместное отображение, экспорт, отзыв вклада, удаление собственных данных, независимая сохранность личной истории второго участника).

### 2.3. DEEP CARE
- Профессиональное пространство для **11+ ролей** (§7.1: `psychologist`, `psychotherapist`, `psychiatrist`, `doctor`, `supervisor`, `nurse`, `curator`, `crisis_consultant`, `org_admin`, `guardian`, `researcher` + пациент `ward`) с жёстким разделением `Personal` vs `Professional Workspace` (`InternalClinicalNote` изолированы от клиента), 8-уровневой отчётностью, 5 сценариями межкураторской коллаборации, внутренним `CARE BRIDGE`, странозависимой кризисной маршрутизацией (`countryCode`) и строгим запретом HR/орг-скоринга сотрудников для `org_admin` (§7.9). Полная спецификация — [DEEP_CARE_MASTER_SPECIFICATION.md](docs/DEEP_CARE_MASTER_SPECIFICATION.md).
- Детский и подростковый режим (§7.5 с защитой приватности несовершеннолетнего от родителей и запретом ИИ-диагностики) спроектирован архитектурно, но изолирован и заблокирован по умолчанию (`CARE_MINORS_ENABLED = false` / `403 MINORS_CARE_DISABLED`) до самостоятельной юридической, клинической и экспертной сертификации (`ADR-004`, `ADR-016`).

## 3. Модульная структура кода
- `shared/types.ts` — общие контракты `SOLO`, `DUO`, `CARE`, `Governance`, `Provenance`.
- `server/` — `index.ts`, `middleware.ts`, `auth.ts`, `db.ts`, `crypto.ts`, `aiClient.ts`, `aiServices.ts`, `safety.ts`, `pushService.ts`, `telegramBot.ts`, `ics.ts`, `server/modules/*`, `server/migrations/*`.
- `src/` — React 19 SPA (`Design Plan`: Graphite-First Luxury Editorial + Light theme), ленивая загрузка маршрутов, PWA и `android/`.

## 4. Стандарты инженерного качества и AI Core (`DEEP PROFILE INTELLIGENCE QUALITY`)

### 4.1. Общие инженерные инварианты экосистемы
- Все целевые модули (`SOLO`, `DUO`, `CARE`, `MIND`, `HABITS`, `LIFE`, `SKILLS`, `WEAR`, `Studio`) опираются на общую модель данных, единый контур приватности (`granular_consents`, `disclosure_grants`, `DataProvenance`) и единый 5-стадийный `AI Orchestrator`, без изолированных несвязанных подсистем. **Голосовые функции полностью исключены из целевой экосистемы (§10 / `ADR-015`)**; существующий legacy-контур `voice.ts` зафиксирован как технический долг к безопасному выводу в Phase B–C.
- Любые кнопки, формы, диалоги, графики и уведомления выполняют реальную логику; временные ограничения и технические долги (например, неполное покрытие v4-таблиц в `buildProfileMemorySnapshot` и зашитый RU-номер кризисной линии в `server/aiServices.ts`, запланированные к устранению в **Phase C / F**) явно документируются, а не маскируются заглушками.
- Авторизация, миграции, инварианты приватности и сценарии ИИ покрываются автоматическими тестами; изменения, затрагивающие утверждённые механизмы, безопасность или схему БД, не внедряются без согласования.

### 4.2. Семь обязательных критериев `DEEP PROFILE INTELLIGENCE QUALITY`
1. **Контекстное понимание**: ИИ учитывает историю взаимодействия, текущую ситуацию и подтверждённые сведения о человеке, не рассматривает сообщения изолированно, различает долгосрочные особенности, временное состояние и ситуативные реакции и не опирается на устаревшие сведения без проверки их актуальности.
2. **Качество памяти**: система сохраняет значимые события, предпочтения, цели, договорённости и изменения, жёстко разделяет **факты**, **воспоминания**, **интерпретации** и **гипотезы**, фиксирует источник и степень достоверности, учитывает исправления пользователя и не превращает единичную фразу в постоянную характеристику.
3. **Качество анализа**: формируется несколько возможных объяснений ситуации, гипотезы проверяются на противоречия и альтернативы с учётом внешних обстоятельств и контекста; запрещены постановка психологических диагнозов по обычному диалогу и выдача корреляций за причинно-следственные связи.
4. **Адаптивность**: глубина анализа подстраивается под запрос, состояние и готовность человека; ИИ умеет переключаться между глубоким разбором и обычным общением, не анализирует принудительно каждое сообщение и не превращает диалог в анкетирование.
5. **Качество взаимодействия**: естественный живой язык и уместный юмор, конкретные практические предложения вместо шаблонных мотивационных фраз, готовность признавать и исправлять ошибки выводов, уважение к отказу, границам и самостоятельным решениям человека.
6. **Межмодульная согласованность**: `SOLO`, `DUO` и `CARE` разделяют единые принципы `AI Core` при изолированных правах доступа, контекстах и ограничениях; автоматическая передача приватных данных между режимами запрещена, выводы одного модуля используются другим только при наличии явного разрешения (`granular_consents`, `disclosure_grants`, `CARE bridge`).
7. **Оценка качества и верификация**: каждый интеллектуальный механизм имеет проверяемые критерии качества, а не только наличие кода; в тест-сьют входят сценарии проверки длительного контекста, противоречий, сохранения и исправления памяти, распознавания изменения состояния, соблюдения приватности, работы с неопределённостью, естественности диалога и отсутствия выдуманных фактов. Запрещено объявлять интеллект реализованным при наличии заглушки, статического ответа или упрощённой эвристики.

## 5. Модель безопасности (`Security & Privacy by Design` и Threat Modeling)
- Архитектура безопасности опирается на **7 обязательных направлений** (защита данных при хранении и передаче, серверная изоляция профилей и отзыв контекста, защита `AI Core` от Prompt Injection и утечек, пользовательский контроль/экспорт/удаление, защита взаимодействия от XSS/CSRF/SQLi/брутфорса/утечек в push и загрузках, аудит/резервное копирование/проверенный откат, прозрачные границы ответственности без рекламного/скрытого профилирования).
- Раздельный **Threat Modeling** (активы, границы доверия, векторы атак, меры и блокирующие Security Release Gates для **Phase B–G**) для `DEEP SOLO`, `DEEP DUO` и `DEEP CARE` зафиксирован в [SECURITY.md](SECURITY.md). Открытая критическая или высокая уязвимость в соответствующем контуре блокирует выпуск фазы.

## 6. Продуктовый опыт, техническая оркестрация, NFR и DoD (Разделы 7–13)
- **Product Experience (Раздел 7)**: единая навигация между `SOLO`, `DUO` и `CARE` на ПК/планшете/телефоне; **живой контекстный главный экран** (приветствие, продолжение разговора, текущие дела/события, свежие изменения личной модели, доступ к направлениям, ненавязчивые предложения Companion) без перегрузки бесконечными карточками и графиками; сохраняемая и сбрасываемая персонализация стиля/темпа/инициативы ИИ; контекстные неманипулятивные уведомления.
- **API & AI Orchestration (Раздел 8)**: единая серверная валидация, ACL на ресурс и **защита от повторной отправки критических операций (idempotency)**; единый конвейер `AI Orchestrator` с раздельными стадиями **генерация ответа / извлечение сведений / анализ / проверка гипотез / сохранение памяти**, учётом стоимости/задержек и честной обработкой сбоев провайдера без имитации успеха.
- **Производительность, Надёжность, Accessibility и Интеграции (Разделы 9–10)**: ленивая загрузка экранов и медиа, защита черновиков/перезагрузки, доступность с клавиатуры/скринридеров и `prefers-reduced-motion`; независимое включение и отключение каждой интеграции (`Telegram`, `Android`, `Web Push`, календарь, медиа без аудио, внешние AI-провайдеры, импорт/экспорт) без отождествления кнопки в UI с готовой интеграцией.
- **QA, Release Management и 10-пунктовый DoD (Разделы 11–13)**: обязательное прохождение пользовательских и security-сценариев, сохранность данных, актуализация спецификаций и фактический отчёт (реализовано / файлы / миграции / пройденные и непройденные тесты / остаток / риски / действия пользователя) по итогам каждой фазы.

---

## 7. Канонический индекс 20 документов экосистемы (§17) и связь с прежней документацией

*(Индекс исключает дублирование: существующие канонические файлы обновлены на месте, а недостающие спецификации созданы в `docs/`)*.

| # по §17 | Запрошенная область / название | Канонический файл в репозитории | Статус |
|---|---|---|---|
| **1** | `DEEP_PROFILE_MASTER_ARCHITECTURE.md` | [ARCHITECTURE.md](ARCHITECTURE.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **2** | `DEEP_PROFILE_PRODUCT_VISION.md` | [docs/DEEP_PROFILE_PRODUCT_VISION.md](docs/DEEP_PROFILE_PRODUCT_VISION.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **3** | `DEEP_PROFILE_SYSTEM_MAP.md` | [docs/DEEP_PROFILE_SYSTEM_MAP.md](docs/DEEP_PROFILE_SYSTEM_MAP.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **4** | `DEEP_PROFILE_AI_CORE_SPECIFICATION.md` | [docs/DEEP_PROFILE_AI_CORE_SPECIFICATION.md](docs/DEEP_PROFILE_AI_CORE_SPECIFICATION.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **5** | `DEEP_PROFILE_MEMORY_AND_KNOWLEDGE_ARCHITECTURE.md` | [docs/DEEP_PROFILE_MEMORY_AND_KNOWLEDGE_ARCHITECTURE.md](docs/DEEP_PROFILE_MEMORY_AND_KNOWLEDGE_ARCHITECTURE.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **6** | `DEEP_PROFILE_CONSENT_AND_PRIVACY_SPECIFICATION.md` | [SECURITY.md](SECURITY.md) *(разд. 1.2, 1.4, 4.1)* | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **7** | `DEEP_PROFILE_SECURITY_THREAT_MODEL.md` | [SECURITY.md](SECURITY.md) *(разд. 1–3, 4.4 Threat Model)* | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **8** | `DEEP_PROFILE_SAFETY_SPECIFICATION.md` | [SECURITY.md](SECURITY.md) *(разд. 4.2 Lifecycle & 4.3 Safety)* | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **9** | `DEEP_SOLO_MASTER_SPECIFICATION.md` | [docs/DEEP_SOLO_MASTER_SPECIFICATION.md](docs/DEEP_SOLO_MASTER_SPECIFICATION.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **10** | `DEEP_DUO_MASTER_SPECIFICATION.md` | [docs/DEEP_DUO_SPECIFICATION.md](docs/DEEP_DUO_SPECIFICATION.md) *(+ история [DEEP_DUO_INTEGRATION_CORRECTION_REPORT.md](docs/DEEP_DUO_INTEGRATION_CORRECTION_REPORT.md))* | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **11** | `DEEP_CARE_MASTER_SPECIFICATION.md` | [docs/DEEP_CARE_MASTER_SPECIFICATION.md](docs/DEEP_CARE_MASTER_SPECIFICATION.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **12** | `DEEP_BRIDGE_SPECIFICATION.md` | [docs/DEEP_BRIDGE_SPECIFICATION.md](docs/DEEP_BRIDGE_SPECIFICATION.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **13** | `DEEP_PROFILE_DATA_MODEL.md` | [docs/DEEP_PROFILE_DATA_MODEL.md](docs/DEEP_PROFILE_DATA_MODEL.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **14** | `DEEP_PROFILE_AI_ORCHESTRATION.md` | [docs/DEEP_PROFILE_AI_ORCHESTRATION.md](docs/DEEP_PROFILE_AI_ORCHESTRATION.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **15** | `DEEP_PROFILE_UX_ARCHITECTURE.md` | [DESIGN_PLAN.md](DESIGN_PLAN.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **16** | `DEEP_PROFILE_IMPLEMENTATION_ROADMAP.md` | [ROADMAP.md](ROADMAP.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **17** | `DEEP_PROFILE_TRACEABILITY_MATRIX.md` | [docs/DEEP_PROFILE_TRACEABILITY_MATRIX.md](docs/DEEP_PROFILE_TRACEABILITY_MATRIX.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **18** | `DEEP_PROFILE_SCENARIO_TEST_CATALOG.md` | [docs/DEEP_PROFILE_SCENARIO_TEST_CATALOG.md](docs/DEEP_PROFILE_SCENARIO_TEST_CATALOG.md) | `DOCUMENTED` (`NOT_TESTED` в коде) |
| **19** | `DEEP_PROFILE_ARCHITECTURE_DECISION_LOG.md` | [DECISIONS.md](DECISIONS.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
| **20** | `DEEP_PROFILE_FINAL_READINESS_REPORT.md` | [docs/DEEP_PROFILE_FINAL_READINESS_REPORT.md](docs/DEEP_PROFILE_FINAL_READINESS_REPORT.md) | `DOCUMENTED` + `ARCHITECTURE_REVIEWED` |
