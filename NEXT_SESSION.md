# NEXT_SESSION — Памятка запуска и дальнейшего развития DEEP PROFILE

Дата обновления: 2026-12-23 (**SECURITY HOTFIX & ARCHITECTURE REMEDIATION** завершён; Phase B–G не запускались, DDL-миграции БД не выполнялись)  
Репозиторий: `github.com/crxwov/andromeda` (перенесён из локального scratch-каталога)

## 1. Статус текущей сборки (`v4.1.1-hotfix` в коде / `v4.2.1-closure` в спецификациях)
Выполнен ограниченный этап **SECURITY HOTFIX**: закрыты исправимые P0/P1 проблемы серверной авторизации `CARE`/`DUO`, согласий, `Safety Boundary`, приглашений `DUO` (128-бит SHA-256 `48h` single-use + `429`), изоляции `Shared AI` / `Prompt Injection` / `Output Privacy Validator`, удаления `req.query.authToken` (Blob-экспорт), проверки `magic bytes`, нейтральных уведомлений с подавлением при `Separation`, скоупинга экспорта и запрета `singleUserDemoMode` в production (`13/13` тестовых наборов в `npm test`, вкл. 20/20 проверок в [tests/security.test.mjs](tests/security.test.mjs)).
- База данных [deep-profile.sqlite](server/data/deep-profile.sqlite) сохранена без DDL-миграций (`phaseA_v5`, `47` таблиц, `5` профилей, `PRAGMA integrity_check = ok`) и с верифицированным бэкапом [deep-profile-pre-phaseA.sqlite](server/backups/deep-profile-pre-phaseA.sqlite).
- Утверждены финальные решения **`ADR-017`** ([DECISIONS.md](DECISIONS.md)): вывод `DEEP VOICE` по **Варианту A** (разовый экспорт в Phase B + отключение `/api/voice` в Phase C), `duo_invites TTL = 48h`, сохранение блока `CARE_MINORS_ENABLED=false`, предварительный порог исследований `k >= 10` + small-cell suppression + re-ID оценка, vendor-agnostic `KMS/Vault` и раздельные права медиа `DUO LEGACY` (без автоперехода прав и с `90`-дн. клирингом буфера).
- Полные матрицы Closure Audit зафиксированы в [DEEP_BRIDGE_SPECIFICATION.md](docs/DEEP_BRIDGE_SPECIFICATION.md) (6 переходов × 10 атрибутов), [DEEP_DUO_SPECIFICATION.md](docs/DEEP_DUO_SPECIFICATION.md) (`LEGACY` 9×8), [DEEP_CARE_MASTER_SPECIFICATION.md](docs/DEEP_CARE_MASTER_SPECIFICATION.md) (`middleware.ts:81` `care_admin` P0 + `<18`), [SECURITY.md](SECURITY.md) (22 вектора аудита) и [DEEP_PROFILE_TRACEABILITY_MATRIX.md](docs/DEEP_PROFILE_TRACEABILITY_MATRIX.md) (8-звенная трассировка).
- **Следующий шаг**: ожидать отдельного разрешения пользователя на старт **Phase B** (`Graphite-First + Light`, навигация `<=3` пространств с сокрытием `CARE` по роли и UX-этап вывода `DEEP VOICE` по Варианту A `ADR-017`). Предстоящие работы Phase B–G, внешний `KMS/Vault`, `TLS/HSTS`, ротация бэкапов и внешний пентест остаются в плановых задачах.

## 2. Следующие действия при подключении окружения пользователя
1. **Запуск актуального сервера для работы пользователя**:
   - Если порт `3001` занят старым локальным процессом, завершите его или запустите сервер на другом порту (например PowerShell: `$env:PORT='3005'; npm start`).
   - Внутри песочницы на Windows сервер доступен только текущему процессу; для открытия в браузере пользователя запускайте сервер с правами хоста (вне песочницы).
2. **Подключение боевых ключей (`.env` или настройки интерфейса)**:
   - Укажите реальный `GEMINI_API_KEY` (опционально `AI_MODEL` — не `GEMINI_MODEL`) для живых ИИ-ответов.
   - Укажите `TELEGRAM_BOT_TOKEN` для привязки бота (`/link DP-XXXXXX`) и уведомлений.
3. **Сборка Android APK**:
   - На машине с установленными JDK 17+ и Android SDK (`ANDROID_HOME`) выполните:
     - `npm run build`
     - `npx cap copy android`
     - `cd android; .\gradlew.bat assembleDebug`
   - При тестировании с реального телефона/эмулятора укажите адрес сервера в настройках профиля (для эмулятора `http://10.0.2.2:3001`).
