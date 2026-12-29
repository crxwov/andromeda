# Инструкция по первому безопасному обновлению `yayca.duckdns.org` до commit `0a16040`

Написано для человека, который работает с терминалом сервера, но не обязан знать внутреннее устройство ANDROMEDA.

**Главные правила (не нарушать):**
- Не присылай в чат, логи или Git значения `.env`, `DEEP_PROFILE_ENCRYPTION_KEY`, содержимое `server/data/.encryption.key`, `DEEP_PROFILE_SETUP_TOKEN` и файлы базы данных `.sqlite`.
- Не удаляй исходную базу и не заменяй существующий ключ шифрования новым случайным.
- Не отключай `startupGuard` (`DEEP_PROFILE_SKIP_STARTUP_GUARD`) и не включай `DEEP_PROFILE_DEV_MODE=1` на сервере.
- Не ставь `DEEP_PROFILE_ALLOW_NEW_DB=1` на рабочем сервере (иначе приложение может тихо создать пустую базу рядом с настоящей).

> **Важно про публичный снимок `yayca.duckdns.org` (только чтение, 2026-12-29):**
> `/api/health` вернул `schemaVersion: "data_hygiene_v1"`, `encryptionEnabled: true`, `singleUserDemoMode: false`, бандл `main-BApOnAuY.js`.
> `/api/auth/status` вернул **`hasAccount: false, accountCount: 0`** (поле `setupTokenRequired` ещё отсутствует — значит сервер работает на коде до `830b4ae`).
> **`accountCount: 0` НЕ означает, что в базе нет данных!** В SQLite могут лежать старые профили и записи. Когда создаётся первый `owner`, `server/auth.ts` автоматически привязывает к нему все существующие не-детские профили (`NOT (mode = 'care' AND age_group != 'adult')`). Поэтому задать `DEEP_PROFILE_SETUP_TOKEN` **обязательно** до запуска `0a16040`.

---

## A. Проверка сервера, окружения и процесса

- **Где выполнять:** на сервере, через SSH/консоль.
- **Команда:**
```bash
id
ps aux | grep -iE 'node|tsx|andromeda|deep-profile|nginx|docker' | grep -v grep
for c in pm2 docker systemctl supervisorctl screen tmux nginx node; do command -v "$c" && echo "OK: $c" || echo "нет: $c"; done
df -h
```
- **Ожидаемый результат:** видишь процесс приложения (и его PID/путь/способ запуска — `pm2`, `docker`, `systemctl`, `supervisorctl`, `screen`/`tmux` или ручной `node`/`tsx`), версию `node` и свободное место (минимум 3× размера БД + 500 МБ).
- **Если ошибка / процесс не найден:** остановись и найди, на каком хостинге или в каком контейнере запущено приложение.
- **Можно ли дальше:** да, когда точно знаешь, как остановить и запустить приложение обратно.

## B. Рабочий каталог и текущий commit

- **Где выполнять:** в папке проекта (где лежит `package.json`, путь видно в `ps aux` / `pm2 list` / конфиге сервиса).
- **Команда:**
```bash
cd "$APP_DIR"   # замени $APP_DIR на реальный путь к папке проекта
pwd
ls -la package.json server/index.ts
git rev-parse --short HEAD
git status -s
node -v
```
- **Ожидаемый результат:** видны `package.json` и `server/index.ts`, короткий хэш текущего commit (запиши его себе), чистый или понятный `git status`, `node` с поддержкой `node:sqlite` (в CI используется Node 24).
- **Если ошибка:** нет `.git` или непонятные локальные правки кода — сделай копию папки перед обновлением и не делай `git reset --hard`.
- **Можно ли дальше:** да.

## C. Проверка `.env` без вывода секретов

- **Где выполнять:** в `$APP_DIR`.
- **Команда:**
```bash
grep -E '^(NODE_ENV|DEEP_PROFILE_PRODUCTION|DEEP_PROFILE_DB_PATH|DEEP_PROFILE_ENCRYPTION_KEY|DEEP_PROFILE_PREVIOUS_KEYS|DEEP_PROFILE_DELETION_JOURNAL_PATH|DEEP_PROFILE_SETUP_TOKEN|DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP|REGISTRATION_OPEN|DEEP_PROFILE_DEV_MODE|DEEP_PROFILE_ALLOW_NEW_DB|DEEP_PROFILE_SKIP_STARTUP_GUARD|DEEP_PROFILE_TRUST_PROXY|EMAIL_OTP_ENABLED|PORT|HOST)=' .env 2>/dev/null | cut -d= -f1
```
- **Ожидаемый результат:** выводятся **только имена** переменных (без значений).
- **На что обратить внимание (из `server/loadEnv.ts`):** начиная с `0a16040`, `.env` читается **до** `startupGuard.ts`, `crypto.ts` и `db.ts`.
  - Убедись, что в `.env` **нет** `DEEP_PROFILE_DEV_MODE=1`, `DEEP_PROFILE_ALLOW_NEW_DB=1`, `DEEP_PROFILE_SKIP_STARTUP_GUARD=1`, `DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP=true`, `REGISTRATION_OPEN=true`.
  - Если в `.env` есть `DEEP_PROFILE_DB_PATH` или `DEEP_PROFILE_ENCRYPTION_KEY`, которые раньше могли игнорироваться, проверь (без отправки в чат), что они указывают именно на рабочую базу и рабочий ключ.
- **Если ошибка:** непонятные/конфликтующие пути в `.env` — **стоп**, сначала разберись на шаге D.
- **Можно ли дальше:** да.

## D. Проверка фактической SQLite БД, ключа и содержимого

- **Где выполнять:** в `$APP_DIR`.
- **Команда (определяет точные пути так же, как `server/db.ts` и `server/migrations/dataHygiene.ts`, и считает строки в режиме только чтение):**
```bash
DB_FILE="$(node --input-type=module -e "
  import fs from 'node:fs'; import path from 'node:path';
  if (fs.existsSync('.env')) { try { process.loadEnvFile?.('.env'); } catch {} }
  const p = process.env.DEEP_PROFILE_DB_PATH?.trim();
  process.stdout.write(p ? path.resolve(p) : path.resolve('server/data/deep-profile.sqlite'));
")"
JOURNAL_FILE="$(node --input-type=module -e "
  import fs from 'node:fs'; import path from 'node:path';
  if (fs.existsSync('.env')) { try { process.loadEnvFile?.('.env'); } catch {} }
  const jp = process.env.DEEP_PROFILE_DELETION_JOURNAL_PATH?.trim();
  if (jp) { process.stdout.write(path.resolve(jp)); }
  else {
    const dp = process.env.DEEP_PROFILE_DB_PATH?.trim();
    const base = dp ? path.dirname(path.resolve(dp)) : path.resolve('server/data');
    process.stdout.write(path.join(base, 'deletion-journal.jsonl'));
  }
")"
ENV_KEY_LEN="$(node --input-type=module -e "
  import fs from 'node:fs';
  if (fs.existsSync('.env')) { try { process.loadEnvFile?.('.env'); } catch {} }
  const k = process.env.DEEP_PROFILE_ENCRYPTION_KEY?.trim() || '';
  process.stdout.write(String(k.length));
")"
echo "DB_FILE=$DB_FILE"
echo "JOURNAL_FILE=$JOURNAL_FILE"
echo "ENV_KEY_LEN=$ENV_KEY_LEN (должно быть 64, либо 0 если ключ в файле)"
ls -lh "$DB_FILE" "${DB_FILE}-wal" "${DB_FILE}-shm" "$JOURNAL_FILE" server/data/.encryption.key 2>/dev/null
```
Затем посмотри число записей и миграции **только чтением** (содержимое и ключи не выводятся):
```bash
node --input-type=module -e "
  import { DatabaseSync } from 'node:sqlite';
  import fs from 'node:fs';
  const dbPath = process.argv[1];
  if (!fs.existsSync(dbPath)) { console.error('ERROR: DB file missing:', dbPath); process.exit(1); }
  const ro = new DatabaseSync(dbPath, { readOnly: true });
  for (const t of ['profiles','auth_accounts','universe_nodes','mind_nodes','life_events','answers','checkins']) {
    const ok = ro.prepare(\"SELECT 1 FROM sqlite_master WHERE type='table' AND name=?\").get(t);
    console.log(t + ':', ok ? ro.prepare('SELECT COUNT(*) AS c FROM \"' + t + '\"').get().c : 'no-table');
  }
  const hasMh = ro.prepare(\"SELECT 1 FROM sqlite_master WHERE type='table' AND name='migration_history'\").get();
  if (hasMh) {
    console.log('migrations:', ro.prepare('SELECT id, applied_at FROM migration_history ORDER BY rowid').all());
  }
  ro.close();
" "$DB_FILE"
```
- **Ожидаемый результат:** файл `$DB_FILE` существует и не пустой; либо `ENV_KEY_LEN=64`, либо существует `server/data/.encryption.key` (ровно 64 hex-символа). Видно реальное количество записей в `profiles`, `auth_accounts`, `universe_nodes` и список `migration_history`.
- **Важный нюанс (`server/crypto.ts`):** если нет **ни** `DEEP_PROFILE_ENCRYPTION_KEY`, **ни** `server/data/.encryption.key`, старый или пустой запуск может **сгенерировать новый ключ**. Поэтому не запускай сервер, пока не убедишься, что исходный ключ на месте.
- **Если ошибка:** `$DB_FILE` указывает не туда (или пустой файл рядом с непустым `server/data/deep-profile.sqlite`) — **стоп**, исправь путь и не продолжай.
- **Можно ли дальше:** да.

## E. Остановка записи и резервное копирование SQLite (`VACUUM INTO`)

- **Где выполнять:** в `$APP_DIR`.
- **Сначала сохрани текущий commit и останови приложение тем способом, которым оно запущено:**
  - `pm2`: `pm2 stop <имя_процесса>`
  - `systemctl`: `sudo systemctl stop <имя_сервиса>`
  - `docker`: `docker stop <имя_контейнера>`
  - `supervisorctl`: `sudo supervisorctl stop <имя>`
  - `screen`/`tmux`: зайди в сессию и нажми `Ctrl+C` (убедись, что процесс завершился через `ps aux`)
  - ручной `node`/`tsx`: `kill <PID>` и подожди, пока исчезнет из `ps aux`

```bash
PREV_COMMIT="$(git rev-parse HEAD)"
echo "$PREV_COMMIT" > .last_good_commit
echo "Saved PREV_COMMIT=$PREV_COMMIT"

TS="$(date -u +%Y%m%dT%H%M%SZ)"
BK_DIR="$HOME/andromeda-backups/pre-0a16040-$TS"
mkdir -p "$BK_DIR" && chmod 700 "$HOME/andromeda-backups" "$BK_DIR"

node --input-type=module -e "
  import { DatabaseSync } from 'node:sqlite';
  import fs from 'node:fs';
  const [src, dst] = process.argv.slice(1);
  if (!fs.existsSync(src)) { console.error('ERROR: source DB missing:', src); process.exit(1); }
  const db = new DatabaseSync(src);
  db.exec(\"VACUUM INTO '\" + dst.replace(/'/g, \"''\") + \"'\");
  db.close();
  const check = new DatabaseSync(dst, { readOnly: true });
  const ic = check.prepare('PRAGMA integrity_check;').get();
  check.close();
  if (ic?.integrity_check !== 'ok') { console.error('ERROR: integrity failed:', ic); process.exit(1); }
  console.log('Backup created and integrity OK:', dst);
" "$DB_FILE" "$BK_DIR/deep-profile.sqlite"

chmod 600 "$BK_DIR/deep-profile.sqlite"
sha256sum "$BK_DIR/deep-profile.sqlite" > "$BK_DIR/deep-profile.sqlite.sha256"
ls -lh "$BK_DIR"
```
- **Ожидаемый результат:** `Backup created and integrity OK: ...`, папка бэкапа **вне** `$APP_DIR`, права `700`/`600`, файл `.sha256` создан.
- **Если ошибка:** нет места, ошибка блокировки (процесс ещё не остановлен!) или `integrity failed` — **стоп**, НЕ обновляй код! Проверь, что все процессы Node остановлены.
- **Можно ли дальше:** да.

## F. Отдельная резервная копия ключа шифрования

- **Где выполнять:** на сервере (и сохранить копию в отдельное безопасное хранилище: менеджер паролей или офлайн-хранилище).
- **Правило:** **никогда** не клади копию ключа в `$BK_DIR` рядом с `deep-profile.sqlite`.
- **Действия:**
  - Если ключ в файле `server/data/.encryption.key`: скопируй его в отдельное место вне `$BK_DIR` (например, `mkdir -p "$HOME/andromeda-keys" && chmod 700 "$HOME/andromeda-keys" && cp -p server/data/.encryption.key "$HOME/andromeda-keys/encryption-$TS.key" && chmod 600 "$HOME/andromeda-keys/encryption-$TS.key"`), а также сохрани в свой менеджер паролей.
  - Если ключ задан в `.env` через `DEEP_PROFILE_ENCRYPTION_KEY`: сохрани значение в менеджер паролей / отдельное зашифрованное хранилище. Не печатай его в общий чат и логи.
- **Проверка (без вывода ключа):** длина строки ровно 64 hex-символа (`wc -c` около 64–65 байт для файла).
- **Можно ли дальше:** да, только когда отдельная копия ключа сохранена.

## G. Проверка резервной копии и расшифровки (только чтение)

- **Где выполнять:** в `$APP_DIR`.
- **Важно:** `tools/verify_backup_decrypt.mjs --check` **не читает `.env` сам** — если ключ хранится в `.env`, передай его в окружении одной команды (без печати в терминал). На старой версии файла `tools/verify_backup_decrypt.mjs` может ещё не быть — тогда выполни шаг **I** (только `git checkout`, **не** запуская сервер!) и сразу вернись к этой команде до первого запуска новой версии.
- **Команда (если ключ в файле `server/data/.encryption.key`):**
```bash
node ./node_modules/tsx/dist/cli.mjs tools/verify_backup_decrypt.mjs \
  --check "$BK_DIR/deep-profile.sqlite" server/data/.encryption.key
```
- **Команда (если ключ в `.env` в `DEEP_PROFILE_ENCRYPTION_KEY`):**
```bash
node --input-type=module -e "
  import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
  if (fs.existsSync('.env')) { try { process.loadEnvFile?.('.env'); } catch {} }
  const out = execFileSync(process.execPath, [
    './node_modules/tsx/dist/cli.mjs', 'tools/verify_backup_decrypt.mjs',
    '--check', process.argv[1]
  ], { stdio: 'inherit', env: process.env });
" "$BK_DIR/deep-profile.sqlite"
```
- **Ожидаемый результат:** JSON с `"ok":true,"mode":"check","readOnly":true,"integrity":"ok","tablesChecked":...,"encryptedRowsChecked":...,"decryptedOk":...`, где `decryptedOk` равно `encryptedRowsChecked` (скрипт проверяет целостность SQLite и до 500 строк `enc:v1:` на таблицу по 9 таблицам).
- **Если ошибка:** `Decryption failed` или нет `"ok":true` — **СТОП! Не запускай новую версию.** Проверь, что выбран верный ключ (или задай старый ключ в `DEEP_PROFILE_PREVIOUS_KEYS`).
- **Можно ли дальше:** да, только при `"ok":true`.

## H. Установка `DEEP_PROFILE_SETUP_TOKEN` (обязательно, т.к. `accountCount: 0`)

- **Где выполнять:** в `$APP_DIR/.env` (на сервере, не в Git и не в чате).
- **Зачем:** когда в базе `0` аккаунтов, `0a16040` **полностью блокирует** первичную регистрацию без `DEEP_PROFILE_SETUP_TOKEN` (`403 SETUP_TOKEN_NOT_CONFIGURED`). Как только первый `owner` будет создан, регистрация для посторонних автоматически закроется (`403 REGISTRATION_CLOSED`).
- **Команда (генерирует токен прямо в `.env`, не печатая его в историю и чат, права `600`):**
```bash
# 1) Сгенерируй токен и добавь его в .env (только если строки DEEP_PROFILE_SETUP_TOKEN ещё нет!)
grep -q '^DEEP_PROFILE_SETUP_TOKEN=' .env 2>/dev/null \
  && echo "ALREADY_SET (проверь вручную, не печатая в чат)" \
  || { printf '\nDEEP_PROFILE_SETUP_TOKEN=%s\n' "$(node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))")" >> .env; chmod 600 .env; echo "ADDED"; }
```
- **Чтобы самому один раз ввести его при регистрации owner:** посмотри строку локально в своём приватном терминале и сразу закрой/очисти экран (`grep '^DEEP_PROFILE_SETUP_TOKEN=' .env`). Не отправляй этот токен в мессенджеры/логи.
- **Убедись, что публичная регистрация не открыта:**
```bash
grep -E '^(DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP|REGISTRATION_OPEN|DEEP_PROFILE_DEV_MODE)=' .env 2>/dev/null || echo "OK: открытой регистрации и dev-режима нет"
```
- **Если ошибка:** нет прав на `.env` — проверь владельца файла (`ls -la .env`).
- **Можно ли дальше:** да.

## I. Обновление Git до commit `0a16040`

- **Где выполнять:** в `$APP_DIR`.
- **Команда:**
```bash
git fetch origin main --tags
git checkout --detach 0a16040
git rev-parse --short HEAD
```
- **Ожидаемый результат:** `0a16040`.
- **Если ошибка:** конфликт незакоммиченных правок — **стоп**, сохрани diff в отдельный файл, не делай `git reset --hard`.
- **Примечание:** если на шаге G не было `tools/verify_backup_decrypt.mjs`, **прямо сейчас** выполни шаг **G** (не переходя к запуску сервера!).
- **Можно ли дальше:** да.

## J. Установка зависимостей

- **Где выполнять:** в `$APP_DIR`.
- **Команда:**
```bash
npm ci --no-audit --no-fund
```
- **Ожидаемый результат:** завершается с кодом `0`, без ошибок.
- **Если ошибка:** проверь версию `node -v`, наличие интернета и права на `node_modules`.
- **Можно ли дальше:** да.

## K. Сборка приложения

- **Где выполнять:** в `$APP_DIR`.
- **Команда:**
```bash
npm run build
```
- **Ожидаемый результат:** `✓ built in ...` и 0 ошибок TypeScript (информационное предупреждение Vite о размере чанка `three-vendor > 500 kB` — это нормально).
- **Если ошибка:** **не запускай** новую версию, смотри текст ошибки; при необходимости откатись по разделу «Откат».
- **Можно ли дальше:** да.

## L. Запуск приложения

- **Где выполнять:** в `$APP_DIR` (или через процесс-менеджер, найденный на шаге A).
- **Команда:**
  - `pm2`: `pm2 restart <имя_процесса> --update-env` (или `pm2 start ...`, если останавливал через `delete`)
  - `systemctl`: `sudo systemctl start <имя_сервиса>`
  - `docker`: `docker start <имя_контейнера>` (если образ собирается локально — пересобери тем же способом, что раньше)
  - `supervisorctl`: `sudo supervisorctl start <имя>`
  - `screen`/`tmux`: запусти `npm start` внутри той же сессии (приложение слушает `HOST:PORT`, по умолчанию `127.0.0.1:3001`)
- **Ожидаемый результат в логах:** строка `DEEP PROFILE Ecosystem listening at http://...` и **нет** ошибок `[startup-guard]` или `EADDRINUSE`.
- **Если `[startup-guard]` отказался запускать сервер:**
  - Он **защитил данные** до миграций и записи! Прочитай причину:
    - Неверный `DEEP_PROFILE_ENCRYPTION_KEY` -> верни исходный ключ из резервной копии (или старый ключ в `DEEP_PROFILE_PREVIOUS_KEYS`). **Не ставь `DEEP_PROFILE_SKIP_STARTUP_GUARD=1`!**
    - `DEEP_PROFILE_DB_PATH` указывает на новую пустую базу рядом с существующей -> исправь путь в `.env`.
- **Можно ли дальше:** да, когда сервис слушает порт и нет ошибок старта.

## M. Проверка миграций

- **Где выполнять:** в `$APP_DIR`.
- **Команда (только чтение):**
```bash
node --input-type=module -e "
  import { DatabaseSync } from 'node:sqlite';
  const ro = new DatabaseSync(process.argv[1], { readOnly: true });
  console.log('integrity:', ro.prepare('PRAGMA integrity_check;').get());
  console.log('migrations:', ro.prepare('SELECT id, applied_at FROM migration_history ORDER BY rowid').all());
  for (const t of ['profiles','auth_accounts','auth_invites','profile_bind_consents','deletion_tombstones','pending_file_deletions','universe_nodes']) {
    const ok = ro.prepare(\"SELECT 1 FROM sqlite_master WHERE type='table' AND name=?\").get(t);
    console.log(t + ':', ok ? ro.prepare('SELECT COUNT(*) AS c FROM \"' + t + '\"').get().c : 'MISSING');
  }
  ro.close();
" "$DB_FILE"
```
- **Ожидаемый результат:** `integrity: { integrity_check: 'ok' }`, в `migration_history` присутствуют `auth_session_hashing_v1`, `auth_invites_v1`, `data_hygiene_v1`; все 7 таблиц существуют (не `MISSING`); число `profiles` и `universe_nodes` не уменьшилось.
- **Если ошибка:** любая таблица `MISSING` или упало число записей — **стоп**, переходи к разделу **R (Откат)**.
- **Можно ли дальше:** да.

## N. Первоначальная регистрация `owner` (если `accountCount: 0`)

- **Где выполнять:** в браузере на `https://yayca.duckdns.org/` (сразу после запуска — не оставляй окно без owner!).
- **Сначала проверь статус:**
```bash
curl -sf --max-time 10 https://yayca.duckdns.org/api/auth/status
```
- **Ожидаемый результат до создания owner:** `"hasAccount":false,"accountCount":0,"setupTokenRequired":true,"setupTokenConfigured":true,"singleUserDemoMode":false`.
- **Что сделать в браузере:**
  1. На экране «первый запуск» введи значение `DEEP_PROFILE_SETUP_TOKEN` (из `.env`), логин владельца и надёжный пароль (минимум 8 символов, лучше 14+).
  2. Нажми кнопку создания.
- **Если ввести неверный или пустой токен:** сервер вернёт `403 SETUP_TOKEN_REQUIRED` (аккаунт не создаётся).
- **Если `setupTokenConfigured: false`:** значит `DEEP_PROFILE_SETUP_TOKEN` не попал в окружение процесса — проверь `.env` и перезапусти сервис.
- **Можно ли дальше:** да, когда вошёл в систему под созданным `owner`.

## O. Проверка авторизации и закрытия регистрации

- **Где выполнять:** на сервере или локально.
- **Команды:**
```bash
curl -sf --max-time 10 https://yayca.duckdns.org/api/health
echo ""
curl -sf --max-time 10 https://yayca.duckdns.org/api/auth/status
echo ""
curl -s -o /dev/null -w "closed_reg_http=%{http_code}\n" -X POST \
  -H "Content-Type: application/json" \
  -d '{"username":"probe_should_fail","password":"WrongPassword123!"}' \
  https://yayca.duckdns.org/api/auth/register
```
- **Ожидаемый результат:**
  - `/api/health`: `"storageReady":true,"encryptionEnabled":true,"minorsCareEnabled":false,"singleUserDemoMode":false`.
  - `/api/auth/status` (без токена): `"hasAccount":true,"accountCount":1,"authenticated":false,"username":null`.
  - `closed_reg_http=403` (регистрация для посторонних закрыта; при желании проверь тело — `"code":"REGISTRATION_CLOSED"`).
- **В браузере:** выйди и снова войди под `owner`; проверь, что кнопка **«Помощь»** видна и открывает горячие линии.
- **Можно ли дальше:** да.
- *По желанию:* после того как `accountCount >= 1`, `DEEP_PROFILE_SETUP_TOKEN` больше не используется — его можно оставить или удалить из `.env` при следующем перезапуске.

## P. Проверка SOLO, DUO и сохранения записей

- В браузере под `owner`: создай тестовую сферу/заметку SOLO → отредактируй → обнови страницу (`F5`) → убедись, что запись на месте → удали тестовую запись.
- Проверь, что старые записи (если они были в БД) открываются без ошибок расшифровки.
- В настройках (`Настройки, безопасность и данные`) открой блок **«Одноразовые приглашения»** — создай тестовый код, отзови его; убедись, что блок **«Согласие на привязку профиля»** открывается.
- Для DUO (если есть второй тестовый аккаунт по инвайту): проверь, что второй аккаунт не видит чужие личные записи и черновик партнёра скрыт до отдельного согласия.
- На телефоне (реальный iPhone / Android, если под рукой): открой сайт, проверь шапку, меню, форму входа, отсутствие авто-зума в полях ввода и отсутствие горизонтального скролла.

## Q. Проверка логов и nginx

- Посмотри последние логи процесса (`pm2 logs`, `journalctl -u <сервис> -n 100`, `docker logs --tail 100 <контейнер>`): не должно быть `Decryption failed`, `SQLITE_ERROR`, `EPERM`, `startup-guard`.
- Если перед приложением стоит `nginx`: встроенный gzip в Node жмёт только JSON/текстовые ответы (`res.send`), пропуская SSE (`/api/report/analyze`), скачивания и `Range`. Для статики `/assets/*.js` и `*.css` оставь `gzip on;` в `nginx`.

## R. Полный откат vs исправление конфигурации

### Когда достаточно исправить `.env` и перезапустить (без отката БД)
- `[startup-guard]` не дал серверу стартовать **до** любых миграций и записи (неправильный `DEEP_PROFILE_DB_PATH`, неверный/пропущенный `DEEP_PROFILE_ENCRYPTION_KEY`, отсутствует `DEEP_PROFILE_SETUP_TOKEN` при `accountCount: 0`). В этом случае база **не изменялась**.

### Когда нужен полный откат (код + БД + `deletion-journal.jsonl`)
- Приложение запустилось, но появились ошибки миграции, `SQLITE_ERROR`, пропали/не расшифровываются записи, критически сломалась авторизация или UI.

**Пошаговый полный откат (в `$APP_DIR`):**
1. **Останови приложение** (тем же способом, что на шаге E).
2. **Сохрани проблемную БД (не удаляй!) и восстанови проверенную копию:**
   ```bash
   FAIL_TS="$(date -u +%Y%m%dT%H%M%SZ)"
   mv "$DB_FILE" "${DB_FILE}.failed-$FAIL_TS"
   rm -f "${DB_FILE}-wal" "${DB_FILE}-shm"
   cp -p "$BK_DIR/deep-profile.sqlite" "$DB_FILE"
   chmod 600 "$DB_FILE"
   ```
3. **Если существует `$JOURNAL_FILE` (`deletion-journal.jsonl`), повторно примени журнал удалений** (чтобы удалённые пользователями данные не «воскресли» из бэкапа):
   ```bash
   if [ -f "$JOURNAL_FILE" ]; then
     node ./node_modules/tsx/dist/cli.mjs tools/verify_backup_decrypt.mjs \
       --replay-only "$DB_FILE" "$JOURNAL_FILE"
   fi
   ```
4. **Проверь восстановленную БД (целостность + расшифровка):** повтори команду шага **G** (подставив `"$DB_FILE"` вместо `"$BK_DIR/deep-profile.sqlite"`).
5. **Верни прошлый код, пересобери и запусти:**
   ```bash
   PREV_COMMIT="$(cat .last_good_commit)"
   git checkout --detach "$PREV_COMMIT"
   npm ci --no-audit --no-fund
   npm run build
   # запусти приложение тем же способом, что и раньше
   ```
6. **Проверь после отката:** `curl -sf --max-time 10 https://yayca.duckdns.org/api/health`, вход и чтение записей.
   *(Примечание: миграции `auth_invites_v1` и `data_hygiene_v1` только добавляют таблицы и не меняют старые таблицы, но полный откат гарантирует 100% совпадение версии кода и БД.)*
