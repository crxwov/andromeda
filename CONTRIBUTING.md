# Совместная работа — DEEP PROFILE (`andromeda`)

Короткий регламент для работы вдвоём в `crxwov/andromeda` без конфликтов, утечек секретов и сломанной архитектуры.

## 1. Первый запуск на новой машине

```sh
git clone https://github.com/crxwov/andromeda.git
cd andromeda
npm install
cp .env.example .env
npm run build
npm test
```

- Требуется Node.js с `node:sqlite` (`24+` или `26+`). На Windows PowerShell при блокировке `npm.ps1` запускайте `npm.cmd`.
- У каждого разработчика **свой** локальный `.env`, своя `server/data/deep-profile.sqlite` и свой `.encryption.key`.
- Реальные ключи (`GEMINI_API_KEY`, `TELEGRAM_BOT_TOKEN`, `DEEP_PROFILE_ENCRYPTION_KEY`) передаём только вне git и вне PR/ишью.

## 2. Ветки, коммиты и PR

- В `main` напрямую не пушим (в GitHub Settings → Branches → Branch protection rules стоит включить: require PR + require status check `build-and-test` + block force pushes).
- Для каждой задачи создаём короткую ветку от свежего `main`:
  - `feat/<scope>-<short-name>` — новая функциональность (например `feat/phase-b-header-nav`)
  - `fix/<scope>-<short-name>` — багфикс
  - `docs/<short-name>` — документация и спецификации
  - `refactor/<scope>-<short-name>` — рефакторинг без смены поведения
- Перед PR синхронизируемся с `main` (`git pull --rebase origin main`).
- Стиль коммитов (Conventional Commits): `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`.
- Каждое изменение проходит ревью вторым участником и зелёный CI (`npm run build` + `npm test`).

## 3. Обязательные проверки перед PR

```sh
npm run build
npm test
git diff --cached --stat
```

Заполняем чеклист из [`.github/pull_request_template.md`](.github/pull_request_template.md).

## 4. Как делить работу без лишних конфликтов

- Перед началом параллельных задач договариваемся о контрактах в **`shared/types.ts`** — это главный общий файл между frontend и backend.
- Хорошо распараллеливается: UI (`src/components/`, `src/styles/`) ↔ модули сервера (`server/modules/`, `tests/`).
- По одной фазе за раз не правим вдвоём один и тот же большой файл (`server/index.ts`, `src/App.tsx`, `server/db.ts`) без предварительной договорённости.
- После крупных изменений обновляем `ROADMAP.md`, `PROJECT_STATE.md`, `TASKS.md` и (если менялись контракты или решения) `API.md` / `DECISIONS.md` / `CHANGELOG.md`.

## 5. Красные линии (нельзя нарушать в PR)

- **Секреты и данные:** никогда не коммитить `.env`, `server/data/*.sqlite*`, `.encryption.key`, `server/data/voice/`, `server/backups/`, `*.jks`, `*.keystore`, `keystore.properties`, реальные дампы пользователей.
- **Безопасность:** не передавать токены в query-параметрах (`?authToken=`), не обходить `server/security/core.ts`, не отключать фильтры согласий и не включать `CARE_MINORS_ENABLED=true` без отдельного решения (`ADR-004`, `ADR-017`).
- **Голос:** не добавлять новые голосовые функции — `DEEP VOICE` выводится по `ADR-015` / `ADR-017`.
- **Миграции БД:** только аддитивные, с проверенным бэкапом и скриптом отката (образец — `server/migrations/phaseA.ts`).
- **Ссылки в доках:** только относительные пути (`docs/...`, `server/...`), никаких `file:///C:/Users/...`.
- **Настройки кода:** ориентируйтесь на `.editorconfig` и `.gitattributes` (UTF-8, LF, 2 пробела).
