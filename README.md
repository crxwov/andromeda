# DEEP PROFILE (`andromeda`)

Единая AI-экосистема психологического самоисследования, работы с привычками, сопровождения отношений, профессиональной поддержки, календаря, трекера состояния, аналитики, Telegram-бота и Android-приложения (Capacitor) на общем защищённом backend-ядре.

> **Текущий статус:** код — `v4.1.1-hotfix` (`Phase A` + `Security Hotfix` завершены, `13/13` тестовых наборов в `PROJECT_STATE.md`), спецификации — `v4.2.1-closure` (20 канонических документов). Продуктовые фазы **Phase B–G** не начаты.  
> Проект **не готов к публичному production** до завершения Phase B–G, внешнего KMS/Vault, HTTPS/TLS/HSTS и независимого аудита безопасности.

## Архитектура

```text
  [Web SPA / PWA (React 19 + Vite 6)] ──┐
                                         ├──▶ [Express Core Backend] ◀──▶ [AI Provider: Gemini / OpenAI-compatible]
  [Android (Capacitor APK)] ─────────────┤             │
                                         │             ├──▶ [SQLite WAL (node:sqlite) + AES-256-GCM]
  [Telegram Bot (/link, нейтральные push)]┘            ├──▶ [Security Core: server/security/core.ts]
                                                       ├──▶ [Internal DEEP BRIDGE (6 направлений)]
                                                       └──▶ [VAPID Web Push & Reminder Scheduler]
```

**Пространства экосистемы:**
- **`DEEP SOLO`** (`mode = 'personal'`) — личное самоисследование, 154+ вопроса (`A–M` + стандартизированные шкалы `PHQ-9/A`, `GAD-7`, `PCL-5`, `DES-II`), привычки (`4.1–4.7`), карта мыслей, жизнь/навыки/здоровье, цели, календарь (`.ics`), трекер, аналитика и ИИ-помощник.
- **`DEEP DUO`** (`romance` / `friendship`) — защищённое пространство пары или дружбы с 5-уровневым раскрытием, одноразовыми 128-битными инвайтами (`48h TTL`), приватным `Safety Boundary`, `Separation` и `LEGACY`.
- **`DEEP CARE`** (ограничено ролью) — изолированное пространство специалистов с `CareDelegation`, закрытым `care_admin`-доступом к клинике и заблокированным детско-подростковым режимом (`CARE_MINORS_ENABLED=false`).
- **`DEEP BRIDGE`** — исключительно внутренний шлюз передачи контекста с явным согласием (не отдельная вкладка).
- **Legacy `DEEP VOICE`** — голосовые функции исключены из целевой архитектуры (`ADR-015` / `ADR-017`, Вариант A: экспорт в Phase B, отключение `/api/voice/*` в Phase C).

## Стек

| Слой | Технологии |
|---|---|
| Frontend | React 19, TypeScript 5.7, Vite 6, CSS tokens, PWA (`public/sw.js`, `manifest.webmanifest`) |
| Backend | Node.js 24/26 (`node:sqlite` / `DatabaseSync`), Express 4, `tsx`, AES-256-GCM (`node:crypto`), `scrypt` |
| AI | `@google/genai` (Gemini) и OpenAI-compatible адаптер (строго на сервере) |
| Интеграции | Telegram Bot API (long polling, `/link DP-XXXXXX`), `web-push` (VAPID) |
| Mobile | Capacitor 9 Android (`android/`) |
| Тесты | `node:test` (`tests/unit.test.mjs`, `tests/integration.test.mjs`, `tests/security.test.mjs`) |

## Быстрый старт

### Требования
- **Node.js** с поддержкой `node:sqlite` (рекомендуется `24+` или `26+`; локально проверено на `26.12.1`)
- **npm** (на Windows PowerShell при политике запрета скриптов используйте `npm.cmd`)
- Опционально для Android: **JDK 17+** и **Android SDK** (`ANDROID_HOME`)

### Локальный запуск

```sh
git clone https://github.com/crxwov/andromeda.git
cd andromeda
npm install
cp .env.example .env
```

Режим разработки (backend на `127.0.0.1:3001` + Vite HMR на `127.0.0.1:5173` с прокси `/api`):

```sh
npm run dev
```

Сборка и запуск production-бандла (единый порт `http://127.0.0.1:3001`):

```sh
npm run build
npm start
```

> **Важно про `.env`:** в текущем `server/index.ts` вызов `process.loadEnvFile()` стоит после ES-импортов. Поэтому `DEEP_PROFILE_ENCRYPTION_KEY`, `DEEP_PROFILE_DB_PATH` и `DEEP_PROFILE_VOICE_DIR` надёжнее передавать через переменные окружения оболочки или `node --env-file=.env`, пока порядок загрузки не исправлен.  
> Реальное имя переменной модели в коде — **`AI_MODEL`** (не `GEMINI_MODEL`).

## Скрипты

| Команда | Что делает |
|---|---|
| `npm run dev` | Запускает `dev:server` (`tsx watch server/index.ts`) и `dev:client` (`vite`) одновременно |
| `npm run dev:server` | Backend в режиме watch (`http://127.0.0.1:3001`) |
| `npm run dev:client` | Vite dev server (`http://127.0.0.1:5173`, проксирует `/api` → `:3001`) |
| `npm run build` | `vite build && tsc --noEmit` (сборка SPA + проверка типов `src/`, `server/`, `shared/`) |
| `npm start` | Запуск backend-сервера (и раздача `dist/`, если собран) |
| `npm test` | Запуск всех наборов тестов (`unit`, `integration`, `security`) на изолированных временных SQLite БД |

## Структура проекта

```text
andromeda/
├── src/                      # React 19 SPA (27 view-компонентов, банки вопросов, утилиты, стили)
│   ├── components/           # Экраны SOLO/DUO/CARE, диалоги, графики, AuthGate, CrisisScreen
│   ├── data/                 # Банк вопросов (A–M), привычки (4.1–4.7), скрининги PHQ/GAD/PCL/DES
│   ├── styles/               # tokens.css, global.css, platform.css, print.css
│   └── utils/                # api.ts, date.ts, nativeMobile.ts, theme.ts, viewTransition.ts
├── server/                   # Express backend и хранилище данных
│   ├── security/core.ts      # Единое ядро RBAC, DUO/CARE/Bridge, Consent, Safety, AI sanitizer
│   ├── migrations/phaseA.ts  # Аддитивная миграция phaseA_v5, бэкап, проверка и откат
│   ├── modules/              # schemaV4, governance, mindLifeSkills, relationshipsBridge, careEnhanced, voice (legacy)
│   ├── aiClient.ts           # Адаптеры Gemini / OpenAI-compatible и статус здоровья
│   ├── aiServices.ts         # Пайплайны отчёта, помощника, целей и обзоров
│   ├── auth.ts               # scrypt, сессии, роли (owner/member/specialist/care_admin)
│   ├── crypto.ts             # AES-256-GCM и HMAC blindIndex
│   ├── db.ts                 # SQLite WAL, схемы и CRUD
│   ├── middleware.ts         # Защита токенов, rate-limit, CORS/CSP, проверка CARE_MINORS_ENABLED
│   ├── pushService.ts        # VAPID Web Push и планировщик нейтральных напоминаний
│   ├── telegramBot.ts        # Long polling, /link DP-XXXXXX, нейтральные сообщения
│   ├── safety.ts             # Детекторы кризиса, угроз и медицинских рисков
│   └── index.ts              # Точка входа Express API и раздача dist/
├── shared/types.ts           # Общие TypeScript-контракты frontend ↔ backend
├── tests/                    # unit.test.mjs, integration.test.mjs, security.test.mjs
├── public/                   # PWA manifest, service worker, theme-init.js, icon.svg
├── android/                  # Capacitor Android проект (сборка: docs/ANDROID_BUILD.md)
├── docs/                     # 15 профильных спецификаций и инструкция Android
└── .github/                  # GitHub Actions CI и шаблон PR
```

## Переменные окружения

Полный список с комментариями — в [`.env.example`](.env.example). Основные группы:
- Сервер: `HOST`, `PORT`, `NODE_ENV`, `DEEP_PROFILE_PUBLIC_URL`
- БД и шифрование: `DEEP_PROFILE_DB_PATH`, `DEEP_PROFILE_ENCRYPTION_KEY`, `DEEP_PROFILE_VOICE_DIR`
- ИИ: `GEMINI_API_KEY` или `OPENAI_API_KEY` + `AI_BASE_URL`, `AI_MODEL`
- Интеграции: `TELEGRAM_BOT_TOKEN`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`
- Флаги безопасности: `DEEP_PROFILE_PRODUCTION`, `DEEP_PROFILE_ALLOW_DEMO`, `CARE_MINORS_ENABLED` (держать `false`), `DEEP_PROFILE_DISABLE_RATE_LIMIT` (только для тестов)

## Совместная разработка

Правила веток, коммитов, ревью, безопасности и разделения задач описаны в [CONTRIBUTING.md](CONTRIBUTING.md).  
На каждом push и PR в `main` запускается CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)): `npm ci`, `npm run build`, `npm test`.

**Никогда не коммитьте:** `.env`, `server/data/*.sqlite*`, `server/data/.encryption.key`, `server/data/voice/`, `server/backups/`, `*.jks`, `*.keystore`, `keystore.properties`.

## Документация

### Основные документы
- [CONTRIBUTING.md](CONTRIBUTING.md) — процесс совместной работы и правила безопасности
- [PROJECT_STATE.md](PROJECT_STATE.md) и [project-state.json](project-state.json) — текущее состояние БД, бэкапа и тестов
- [ROADMAP.md](ROADMAP.md) — план фаз `Phase A → Phase G`
- [TASKS.md](TASKS.md) — статус задач и бэклог
- [NEXT_SESSION.md](NEXT_SESSION.md) — памятка запуска и ближайший шаг
- [ARCHITECTURE.md](ARCHITECTURE.md) — системная архитектура и индекс всех 20 канонических спецификаций
- [API.md](API.md) — описание `/api/*` эндпоинтов
- [SECURITY.md](SECURITY.md) — принципы, согласия, Threat Model и аудит 22 векторов
- [DECISIONS.md](DECISIONS.md) — журнал архитектурных решений (`ADR-001..018`)
- [DESIGN_PLAN.md](DESIGN_PLAN.md) — UX-архитектура и визуальная система (`Graphite-First` + светлая тема)
- [TEST_REPORT.md](TEST_REPORT.md) — отчёт по тестам и проверкам
- [KNOWN_ISSUES.md](KNOWN_ISSUES.md) — известные ограничения и проблемы окружения
- [CHANGELOG.md](CHANGELOG.md) — история изменений

### Спецификации в `docs/`
- [docs/ANDROID_BUILD.md](docs/ANDROID_BUILD.md) — сборка Android APK (Capacitor)
- [docs/DEEP_PROFILE_PRODUCT_VISION.md](docs/DEEP_PROFILE_PRODUCT_VISION.md)
- [docs/DEEP_PROFILE_SYSTEM_MAP.md](docs/DEEP_PROFILE_SYSTEM_MAP.md)
- [docs/DEEP_PROFILE_AI_CORE_SPECIFICATION.md](docs/DEEP_PROFILE_AI_CORE_SPECIFICATION.md)
- [docs/DEEP_PROFILE_AI_ORCHESTRATION.md](docs/DEEP_PROFILE_AI_ORCHESTRATION.md)
- [docs/DEEP_PROFILE_MEMORY_AND_KNOWLEDGE_ARCHITECTURE.md](docs/DEEP_PROFILE_MEMORY_AND_KNOWLEDGE_ARCHITECTURE.md)
- [docs/DEEP_PROFILE_DATA_MODEL.md](docs/DEEP_PROFILE_DATA_MODEL.md)
- [docs/DEEP_SOLO_MASTER_SPECIFICATION.md](docs/DEEP_SOLO_MASTER_SPECIFICATION.md)
- [docs/DEEP_DUO_SPECIFICATION.md](docs/DEEP_DUO_SPECIFICATION.md)
- [docs/DEEP_DUO_INTEGRATION_CORRECTION_REPORT.md](docs/DEEP_DUO_INTEGRATION_CORRECTION_REPORT.md)
- [docs/DEEP_CARE_MASTER_SPECIFICATION.md](docs/DEEP_CARE_MASTER_SPECIFICATION.md)
- [docs/DEEP_BRIDGE_SPECIFICATION.md](docs/DEEP_BRIDGE_SPECIFICATION.md)
- [docs/DEEP_PROFILE_TRACEABILITY_MATRIX.md](docs/DEEP_PROFILE_TRACEABILITY_MATRIX.md)
- [docs/DEEP_PROFILE_SCENARIO_TEST_CATALOG.md](docs/DEEP_PROFILE_SCENARIO_TEST_CATALOG.md)
- [docs/DEEP_PROFILE_FINAL_READINESS_REPORT.md](docs/DEEP_PROFILE_FINAL_READINESS_REPORT.md)
