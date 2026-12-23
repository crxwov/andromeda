# TEST_REPORT — DEEP PROFILE

Последний прогон: **2026-12-23 (SECURITY HOTFIX & ARCHITECTURE REMEDIATION; схема БД `phaseA_v5` не менялась, Phase B–G не запускались)**  
Команда: `npm test` (`node ./node_modules/tsx/dist/cli.mjs --test tests/unit.test.mjs tests/integration.test.mjs tests/security.test.mjs`)  
Итог: **13 из 13 наборов пройдено (`pass 13, fail 0`, 3119 ms)**  
Сборка: `npm run build` (`vite build && tsc --noEmit`) — **0 ошибок**, `dist/assets/index-Bc5BdxfH.js` = `340.30 kB` (актуальный `npx tsc --noEmit` также без ошибок).

## Результаты по наборам тестов

| Набор | Сценарий | Статус | Файл |
|---|---|---|---|
| Unit | AES-256-GCM: шифрование, случайный IV, отказ (`null`) при подмене auth tag | **PASS** | [unit.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/unit.test.mjs) |
| Unit | `scrypt` хеширование паролей и `timingSafeEqual` | **PASS** | [unit.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/unit.test.mjs) |
| Unit | Детектор кризиса, угроз насилия и медрисков отмены веществ | **PASS** | [unit.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/unit.test.mjs) |
| Unit | Скрининги `PHQ-9` / `PHQ-A` | **PASS** | [unit.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/unit.test.mjs) |
| Unit | iCalendar RFC 5545 | **PASS** | [unit.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/unit.test.mjs) |
| Unit | `blindIndex` + Phase A `createVerifiedBackup` → `migrateUpPhaseA` → `rollbackPhaseA` → `restoreFromBackup` (100% сохранность данных и схем) | **PASS** | [unit.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/unit.test.mjs) |
| Integration | Базовый цикл Auth + `enc:v1:` + `401 AI_NOT_CONFIGURED` + Studio + Wear + Voice | **PASS** | [integration.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/integration.test.mjs) |
| Integration | `DEEP RELATIONSHIPS & BRIDGE` + блокировка `care-demo-teen` (`403 MINORS_CARE_DISABLED`) и взрослого CARE (`403 CARE_MODE_ISOLATED`) | **PASS** | [integration.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/integration.test.mjs) |
| Integration | Взрослый `DEEP CARE` RBAC (`403 SPECIALIST_ONLY` для `ward`, `specialist` OK) + изоляция несовершеннолетних + Wipe (`Clear-Site-Data`) | **PASS** | [integration.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/integration.test.mjs) |
| Integration | SSE `/api/report/analyze` без ИИ (`AI_NOT_CONFIGURED`), `DEEP LIFE` CRUD, `Pattern Detector` | **PASS** | [integration.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/integration.test.mjs) |
| Integration | **Phase A Security**: `singleUserDemoMode` предупреждение; `404 PROFILE_NOT_FOUND` вместо фолбэка; мультиаккаунтная привязка (`403 PROFILE_FORBIDDEN`, `403 ROLE_ESCALATION_FORBIDDEN`, `403 ROLE_PROVISION_FORBIDDEN`, `409 MULTI_USER_AUTH_REQUIRED`); 7 гранулярных согласий; 5 уровней disclosure + отзыв; `enc:v1:` в `goals`/`calendar`/`fears`/`audit_logs`; заголовки CSP/`no-referrer`/`DENY`; rate-limit `429` | **PASS** | [integration.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/integration.test.mjs) |
| Security (`20/20`) | **Security Suite (20 сценариев: разрешённые & запрещённые ветки)**: кросс-доступ профилей, изоляция `Shared Companion`, подмена `profileId`/`?profileId=`, запрет `care_admin` на клинику & `InternalClinicalNote`, `CareDelegation` (создание/область/отзыв), отзыв согласий & `consentEpoch` & `wear_telemetry`/`memory_extraction`, разграничение `DUO != CARE`, приватность `Safety Boundary` & запрет обхода Repair/SharedAI/Bridge, 128-бит SHA-256 48h одноразовые инвайты + `accepted: true` + `429` brute-force, `Prompt Injection` `<UNTRUSTED_DATA>` + `Output Privacy Validator` (чужие секреты & `InternalClinicalNote`), нейтральные push & подавление при `Separation` + авторство `LEGACY`, magic bytes `.exe` reject (`400`) & `media_vault`, scoped `/api/data/export`, отказ `401 TOKEN_IN_QUERY_FORBIDDEN` на `?authToken=` | **PASS** | [security.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/security.test.mjs) |
| Security (`prod`) | **`NODE_ENV=production` demo block**: запрет неаутентифицированного `singleUserDemoMode` (`403 DEMO_MODE_DISABLED_IN_PRODUCTION`) при разрешённой первичной регистрации `owner` | **PASS** | [security.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/security.test.mjs) |

## Целостность БД и границы проверки
- **SQLite (`server/data/deep-profile.sqlite`, read-only проверка)**: `PRAGMA integrity_check = ok`, `47` таблиц, единственная строка `migration_history = phaseA_v5`, все `5` профилей сохранены без потерь и без DDL-миграций.
- **Границы достоверности**: локальные unit/integration/security автотесты (`13/13`) подтверждают исправление серверных дефектов этапа **SECURITY HOTFIX**, но **не делают** проект готовым к промышленному запуску в интернете (для production требуются задачи `Phase B–G`, внешний `KMS/Vault`, `HTTPS/TLS/HSTS`, независимый аудит безопасности и внешний пентест).

## Живая браузерная smoke-проверка Phase A (`http://127.0.0.1:3005`, `1440×900`)
- Проверено в реальном браузере (`0` ошибок консоли, `0` нарушений `Content-Security-Policy`, `0` неожиданных HTTP-ошибок):
  1. Главная страница, переключение тем (тёмная ↔ светлая), `/theme-init.js` (`HTTP 200`) и Service Worker — **PASS**.
  2. Настройки (`MemoryView`): отображаются только взрослые профили (`personal-default`, `care-adult-default`), баннер `SINGLE_USER_DEMO_WARNING`, переключатели 7 раздельных согласий (проверено сохранение в SQLite и отзыв `memory_extraction`). Выявленное замечание — доступность `teen`/`child` в `PERSONAL MODE` формы создания профиля — сразу устранено в `MemoryView.tsx` и `server/index.ts`.
  3. Цикл авторизации (`qaowner`: регистрация → «Выйти» → `AuthGate` → вход → отключение пароля) — **PASS**.
  4. Профиль и тестовые записи сброшены в чистое состояние без остаточных паролей и активных согласий.

## Ограничения проверки на данном этапе
- Регрессионный визуальный осмотр 100% остальных экранов в `Graphite-First` палитре запланирован в рамках **Phase B**; здесь выполнена полная автоматическая регрессия `11/11` и целевая браузерная проверка контура Phase A (CSP, SW, тема, профили, 7 согласий, AuthGate).
