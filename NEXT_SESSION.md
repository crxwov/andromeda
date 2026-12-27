# NEXT_SESSION — Памятка запуска и дальнейшего развития DEEP PROFILE

Дата обновления: 2026-12-23 (**PERSONAL UNIVERSE × CINEMATIC EXPERIENCE `v4.3.0-universe`** реализован и проверен локально; production gates открыты)  
Каталог проекта: `C:\Users\user\.gemini\antigravity\scratch\deep-profile`

## 1. Статус текущей сборки (`v4.3.0-universe`)
- Выполнена реструктуризация around **Personal Universe × Cinematic Experience** с Graphite-First тёмной темой по умолчанию и полным паритетом светлой темы.
- Навигация сжата строго до **3 пространств** (`DEEP SOLO`, `DEEP DUO`, условный `DEEP CARE`). `DEEP VOICE` скрыт из активной навигации; записи сохранены для read-only JSON-экспорта в `MemoryView.tsx` (`ADR-017` Option A).
- База данных [deep-profile.sqlite](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/server/data/deep-profile.sqlite): миграции `phaseA_v5` + `universe_v1` (`52` таблицы, `5` профилей сохранены, `PRAGMA integrity_check = ok`). Pre-restructure backup: `server/backups/deep-profile-pre-universe-restructure.sqlite` (SHA-256 `5262093e9e17f8c7be31599f260540df83f8225cc8bd8a843d614638ca4e12e4`).
- Тесты и сборка: `npm test` `15/15` PASS (`3027 ms`), `tsc --noEmit` и `vite build` exit `0`.
- Новая документация: 10 файлов в `docs/` (`DEEP_PROFILE_MASTER_ARCHITECTURE.md`, `DEEP_UNIVERSE_SPECIFICATION.md`, `DEEP_UNIVERSE_UX_SPECIFICATION.md`, `DEEP_UNIVERSE_TECHNICAL_ARCHITECTURE.md`, `DEEP_PERSONALITY_CONSTELLATIONS_SPECIFICATION.md`, `DEEP_ANTINOMIES_SPECIFICATION.md`, `DEEP_INSIGHT_CENTER_SPECIFICATION.md`, `DEEP_UNIVERSE_PRIVACY_AND_SECURITY.md`, `DEEP_PROFILE_RESTRUCTURING_REPORT.md`, `DEEP_PROFILE_ERROR_REMEDIATION_REPORT.md`).
- **Важно**: проект НЕ готов к публичному production без внешнего KMS/Vault, HTTPS/TLS/HSTS, ротации шифрованных бэкапов, независимого аудита, внешнего пентеста и сертификации `<18`.

## 2. Предыдущий контекст (`v4.1.1-hotfix` / `v4.2.1-closure`)
Выполнен ограниченный этап **SECURITY HOTFIX**: закрыты исправимые P0/P1 проблемы серверной авторизации `CARE`/`DUO`, согласий, `Safety Boundary`, приглашений `DUO` (128-бит SHA-256 `48h` single-use + `429`), изоляции `Shared AI` / `Prompt Injection` / `Output Privacy Validator`, удаления `req.query.authToken` (Blob-экспорт), проверки `magic bytes`, нейтральных уведомлений с подавлением при `Separation`, скоупинга экспорта и запрета `singleUserDemoMode` в production (`13/13` тестовых наборов в `npm test`, вкл. 20/20 проверок в [tests/security.test.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/tests/security.test.mjs)).
- База данных [deep-profile.sqlite](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/server/data/deep-profile.sqlite) сохранена без DDL-миграций (`phaseA_v5`, `47` таблиц, `5` профилей, `PRAGMA integrity_check = ok`) и с верифицированным бэкапом [deep-profile-pre-phaseA.sqlite](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/server/backups/deep-profile-pre-phaseA.sqlite).
- Утверждены финальные решения **`ADR-017`** ([DECISIONS.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/DECISIONS.md)): вывод `DEEP VOICE` по **Варианту A** (разовый экспорт в Phase B + отключение `/api/voice` в Phase C), `duo_invites TTL = 48h`, сохранение блока `CARE_MINORS_ENABLED=false`, предварительный порог исследований `k >= 10` + small-cell suppression + re-ID оценка, vendor-agnostic `KMS/Vault` и раздельные права медиа `DUO LEGACY` (без автоперехода прав и с `90`-дн. клирингом буфера).
- Полные матрицы Closure Audit зафиксированы в [DEEP_BRIDGE_SPECIFICATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_BRIDGE_SPECIFICATION.md) (6 переходов × 10 атрибутов), [DEEP_DUO_SPECIFICATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_DUO_SPECIFICATION.md) (`LEGACY` 9×8), [DEEP_CARE_MASTER_SPECIFICATION.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_CARE_MASTER_SPECIFICATION.md) (`middleware.ts:81` `care_admin` P0 + `<18`), [SECURITY.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/SECURITY.md) (22 вектора аудита) и [DEEP_PROFILE_TRACEABILITY_MATRIX.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/DEEP_PROFILE_TRACEABILITY_MATRIX.md) (8-звенная трассировка).
- **Следующий шаг**: ожидать отдельного разрешения пользователя на старт **Phase B** (`Graphite-First + Light`, навигация `<=3` пространств с сокрытием `CARE` по роли и UX-этап вывода `DEEP VOICE` по Варианту A `ADR-017`). Предстоящие работы Phase B–G, внешний `KMS/Vault`, `TLS/HSTS`, ротация бэкапов и внешний пентест остаются в плановых задачах.

## 2. Следующие действия при подключении окружения пользователя
1. **Запуск актуального сервера для работы пользователя**:
   - Проверьте, занят ли порт `3001` старым процессом v2 (`task-321` в ОС); при необходимости завершите старый процесс `node` и запустите `npm start` (или запустите на порту `3005`: `$env:PORT='3005'; npm start`).
   - Внутри песочницы на Windows сервер доступен только текущему процессу; для открытия в браузере пользователя запускайте сервер с правами хоста (вне песочницы).
2. **Подключение боевых ключей (`.env` или настройки интерфейса)**:
   - Укажите реальный `GEMINI_API_KEY` (опционально `GEMINI_MODEL`) для живых ИИ-ответов.
   - Укажите `TELEGRAM_BOT_TOKEN` для привязки бота (`/link DP-XXXXXX`) и уведомлений.
3. **Сборка Android APK**:
   - На машине с установленными JDK 17+ и Android SDK (`ANDROID_HOME`) выполните:
     - `npm run build`
     - `npx cap copy android`
     - `cd android; .\gradlew.bat assembleDebug`
   - При тестировании с реального телефона/эмулятора укажите адрес сервера в настройках профиля (для эмулятора `http://10.0.2.2:3001`).
