# Инструкция для ручного обновления production-сервера `https://yayca.duckdns.org/`

> **Назначение:** пошаговая инструкция для администратора сервера (без необходимости разбираться в коде ANDROMEDA).
> **Текущий целевой релиз кода (web + PWA + backend + Android):** после ревью и слияния стека PR #14 → #15 → #16 → #17 → #18 (RC) в `main` — развёртывать **актуальный `HEAD` ветки `main`** (проверить `git rev-parse main` перед выкладкой; предыдущая база до RC-стека: `c222f2d` / тег `handoff-ready-v1.0.0`, а Android debug pre-release собран с `32d4289`). Подробный чек-лист передачи см. в `docs/phase5/PHASE_5_DEPLOYMENT_HANDOFF_FINAL.md`.
> **Read-only проверка прода на 2026-12-30:** `https://yayca.duckdns.org/api/health` вернул `schemaVersion: "data_hygiene_v1"`, `encryptionEnabled: true`, `storageReady: true`, `minorsCareEnabled: false`, `singleUserDemoMode: false`. `/api/auth/status` вернул `hasAccount: false, accountCount: 0` (при этом в SQLite могут уже лежать старые профили — **`DEEP_PROFILE_SETUP_TOKEN` обязателен!**).

## Главные правила безопасности
1. **НЕ** присылай в чат, логи или Git: `.env`, `DEEP_PROFILE_ENCRYPTION_KEY`, содержимое `server/data/.encryption.key`, `DEEP_PROFILE_SETUP_TOKEN` и файлы `.sqlite`.
2. **НЕ** меняй и не пересоздавай `DEEP_PROFILE_ENCRYPTION_KEY` / `server/data/.encryption.key`.
3. **НЕ** включай `DEEP_PROFILE_DEV_MODE=1`, `DEEP_PROFILE_ALLOW_NEW_DB=1`, `DEEP_PROFILE_SKIP_STARTUP_GUARD=1`, `DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP=true`, `REGISTRATION_OPEN=true`.
4. **НЕ** меняй `CARE_MINORS_ENABLED` — должно остаться `false`.
5. Перед любым обновлением **сначала останови запись** (приложение) и сними проверенный бэкап **вне папки репозитория**.

---

## 1. Требования к серверу и проверка Node.js / npm
Репозиторий в CI работает на **Node.js 24** (`node:sqlite` + `process.loadEnvFile`), reverse proxy на проде — `nginx` (HTTPS + HSTS уже включены).

```bash
id
node -v
npm -v
ps aux | grep -iE 'node|tsx|andromeda|deep-profile|nginx|docker' | grep -v grep
for c in pm2 docker systemctl supervisorctl screen tmux nginx node npm git curl sha256sum; do command -v "$c" && echo "OK: $c" || echo "нет: $c"; done
df -h
```

Нужно:
- Node.js **24.x** (либо версия с поддержкой встроенного `node:sqlite` и `process.loadEnvFile`).
- Свободное место: минимум `3 × размер БД + 500 МБ`.
- Понимание, **как именно** сейчас запущен и перезапускается backend (`pm2`, `systemctl`, `docker`, `supervisorctl`, `screen`/`tmux` или ручной процесс `node`/`tsx`).

---

## 2. Проверка папки проекта, текущего commit и `.env` (без вывода секретов)

Замени `APP_DIR` на реальный путь к проекту (виден в `ps aux` / `pm2 list` / unit-файле сервиса):

```bash
export APP_DIR="/путь/к/andromeda"
cd "$APP_DIR"
pwd
ls -la package.json server/index.ts server/loadEnv.ts server/startupGuard.ts
git rev-parse HEAD
git status -s
```

Затем проверь **только имена** переменных в `.env` (значения не печатаются):

```bash
grep -E '^(NODE_ENV|DEEP_PROFILE_PRODUCTION|DEEP_PROFILE_DB_PATH|DEEP_PROFILE_ENCRYPTION_KEY|DEEP_PROFILE_PREVIOUS_KEYS|DEEP_PROFILE_DELETION_JOURNAL_PATH|DEEP_PROFILE_SETUP_TOKEN|DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP|REGISTRATION_OPEN|DEEP_PROFILE_DEV_MODE|DEEP_PROFILE_ALLOW_NEW_DB|DEEP_PROFILE_SKIP_STARTUP_GUARD|DEEP_PROFILE_TRUST_PROXY|EMAIL_OTP_ENABLED|CARE_MINORS_ENABLED|GEMINI_API_KEY|OPENAI_API_KEY|AI_BASE_URL|AI_MODEL|TELEGRAM_BOT_TOKEN|VAPID_PUBLIC_KEY|VAPID_PRIVATE_KEY|PORT|HOST)=' .env 2>/dev/null | cut -d= -f1
```

Что важно про `server/loadEnv.ts` и `server/startupGuard.ts`:
- Начиная с PR #4+, `.env` загружается **первой строкой** `server/index.ts` (до `startupGuard.ts`, `crypto.ts` и `db.ts`).
- `startupGuard.ts` **не даст серверу стартовать**, если:
  - `DEEP_PROFILE_DB_PATH` указывает на новый/пустой файл при существующем `server/data/deep-profile.sqlite`;
  - активный ключ шифрования не расшифровывает существующие строки `enc:v1:`.
- Проверь, что в `.env` **нет** `DEEP_PROFILE_DEV_MODE=1`, `DEEP_PROFILE_ALLOW_NEW_DB=1`, `DEEP_PROFILE_SKIP_STARTUP_GUARD=1`, `DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP=true`, `REGISTRATION_OPEN=true`.
- **Обязательные переменные / секреты для сохранения:**
  - `DEEP_PROFILE_ENCRYPTION_KEY` (64 hex-символа) — **либо** существующий файл `server/data/.encryption.key` (НЕ менять и НЕ удалять!).
  - `DEEP_PROFILE_DB_PATH` — если задан, оставить тем же путём к боевой БД (по умолчанию `server/data/deep-profile.sqlite`).
  - `DEEP_PROFILE_SETUP_TOKEN` — **критически важно при `accountCount: 0`** (32–48+ случайных hex-символов; без него регистрация первого `owner` заблокирована, либо нельзя оставлять регистрацию открытой!).
  - `CARE_MINORS_ENABLED=false`
  - `NODE_ENV=production` (или `DEEP_PROFILE_PRODUCTION=1`)
  - `HOST=127.0.0.1`, `PORT=3001` (или текущий рабочий порт за `nginx`).
  - `DEEP_PROFILE_TRUST_PROXY=1` (первый хоп `nginx`, чтобы `req.ip` работал для rate limit).
  - По желанию (сохранить текущие, если уже настроены): `GEMINI_API_KEY` / `OPENAI_API_KEY` / `AI_BASE_URL` / `AI_MODEL`, `TELEGRAM_BOT_TOKEN`, `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`, `DEEP_PROFILE_PREVIOUS_KEYS`, `DEEP_PROFILE_DELETION_JOURNAL_PATH`.

---

## 3. Определение точных путей БД, ключа и read-only диагностика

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
  process.stdout.write(String((process.env.DEEP_PROFILE_ENCRYPTION_KEY?.trim() || '').length));
")"
echo "DB_FILE=$DB_FILE"
echo "JOURNAL_FILE=$JOURNAL_FILE"
echo "ENV_KEY_LEN=$ENV_KEY_LEN (должно быть 64, либо 0 если ключ лежит в server/data/.encryption.key)"
ls -lh "$DB_FILE" "${DB_FILE}-wal" "${DB_FILE}-shm" "$JOURNAL_FILE" server/data/.encryption.key 2>/dev/null
```

Read-only проверка количества записей и применённых миграций:

```bash
node --input-type=module -e "
  import { DatabaseSync } from 'node:sqlite'; import fs from 'node:fs';
  const dbPath = process.argv[1];
  if (!fs.existsSync(dbPath)) { console.error('ERROR: DB missing:', dbPath); process.exit(1); }
  const ro = new DatabaseSync(dbPath, { readOnly: true });
  for (const t of ['profiles','auth_accounts','universe_nodes','mind_nodes','life_events','answers','checkins']) {
    const ok = ro.prepare(\"SELECT 1 FROM sqlite_master WHERE type='table' AND name=?\").get(t);
    console.log(t + ':', ok ? ro.prepare('SELECT COUNT(*) AS c FROM \"' + t + '\"').get().c : 'no-table');
  }
  const hasMh = ro.prepare(\"SELECT 1 FROM sqlite_master WHERE type='table' AND name='migration_history'\").get();
  if (hasMh) console.log('migrations:', ro.prepare('SELECT id, applied_at FROM migration_history ORDER BY rowid').all());
  ro.close();
" "$DB_FILE"
```

---

## 4. Остановка записи и полный Backup (БД + конфиг + ключ отдельно)

1. Сохрани текущий commit SHA:
```bash
PREV_COMMIT="$(git rev-parse HEAD)"
echo "$PREV_COMMIT" > "$APP_DIR/.last_good_commit"
echo "Saved PREV_COMMIT=$PREV_COMMIT"
```

2. **Останови процесс приложения**, чтобы в SQLite не шла запись во время снимка (выбери свой вариант):
   - `pm2 stop <имя_процесса>`
   - `sudo systemctl stop <имя_сервиса>`
   - `docker stop <имя_контейнера>`
   - `sudo supervisorctl stop <имя>`
   - или `kill <PID>` / `Ctrl+C` в `screen`/`tmux` (проверь через `ps aux`, что процесс завершился).

3. Создай бэкап SQLite через `VACUUM INTO` **вне `$APP_DIR`** и проверь целостность:
```bash
TS="$(date -u +%Y%m%dT%H%M%SZ)"
BK_DIR="$(dirname "$APP_DIR")/andromeda-backups/pre-mobile-$TS"
mkdir -p "$BK_DIR" && chmod 700 "$(dirname "$APP_DIR")/andromeda-backups" "$BK_DIR"

node --input-type=module -e "
  import { DatabaseSync } from 'node:sqlite'; import fs from 'node:fs';
  const [src, dst] = process.argv.slice(1);
  if (!fs.existsSync(src)) { console.error('ERROR: source DB missing:', src); process.exit(1); }
  const db = new DatabaseSync(src);
  db.exec(\"VACUUM INTO '\" + dst.replace(/'/g, \"''\") + \"'\");
  db.close();
  const c = new DatabaseSync(dst, { readOnly: true });
  const r = c.prepare('PRAGMA integrity_check;').get();
  c.close();
  if (r?.integrity_check !== 'ok') { console.error('Integrity FAILED:', r); process.exit(1); }
  console.log('Backup OK & integrity verified:', dst);
" "$DB_FILE" "$BK_DIR/deep-profile.sqlite"

chmod 600 "$BK_DIR/deep-profile.sqlite"
sha256sum "$BK_DIR/deep-profile.sqlite" > "$BK_DIR/deep-profile.sqlite.sha256"
[ -f "$JOURNAL_FILE" ] && cp -p "$JOURNAL_FILE" "$BK_DIR/deletion-journal.jsonl" && chmod 600 "$BK_DIR/deletion-journal.jsonl"
```

4. **Резервная копия конфигураций (отдельно от Git):**
   - Скопируй `.env` (с правами `chmod 600`) и конфиг nginx сайта (например из `/etc/nginx/sites-enabled/` или `/etc/nginx/conf.d/` — проверь реальный путь командой `sudo nginx -T 2>/dev/null | grep '# configuration file'`).
5. **Отдельная резервная копия ключа шифрования (НЕ рядом с бэкапом БД!):**
   - Сохрани `server/data/.encryption.key` или значение `DEEP_PROFILE_ENCRYPTION_KEY` в зашифрованное хранилище (менеджер паролей / офлайн-диск / отдельная папка `chmod 700`, файл `chmod 600`).

---

## 5. Обновление кода до точного commit и проверка расшифровки backup

1. Если `accountCount: 0` и в `.env` ещё нет `DEEP_PROFILE_SETUP_TOKEN`, добавь его (без вывода в чат/логи) и выставь `chmod 600 .env`:
```bash
# Пример генерации без печати в консоль:
# node -e "console.log('DEEP_PROFILE_SETUP_TOKEN=' + require('node:crypto').randomBytes(24).toString('hex'))" >> .env
chmod 600 .env
```

2. Получи код нужного релиза (не запускай сервер до шага 6!):
```bash
git fetch origin main --tags
git checkout --detach 32d4289a8566982ae16f8f54730c39d04e27e03a
# Если в архиве передачи указан тег handoff-ready-v1.0.0 — можно использовать его:
# git checkout --detach handoff-ready-v1.0.0
```

3. **ВАЖНО — правильный синтаксис `verify_backup_decrypt.mjs` (позиционные аргументы, БЕЗ `--db`/`--key`!):**
```bash
# Если ключ лежит в файле server/data/.encryption.key:
node ./node_modules/tsx/dist/cli.mjs tools/verify_backup_decrypt.mjs \
  --check "$BK_DIR/deep-profile.sqlite" server/data/.encryption.key

# Если ключ задан только через DEEP_PROFILE_ENCRYPTION_KEY в .env:
node --input-type=module -e "
  import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
  if (fs.existsSync('.env')) { try { process.loadEnvFile?.('.env'); } catch {} }
  execFileSync(process.execPath, [
    './node_modules/tsx/dist/cli.mjs', 'tools/verify_backup_decrypt.mjs',
    '--check', process.argv[1]
  ], { stdio: 'inherit', env: process.env });
" "$BK_DIR/deep-profile.sqlite"
```

Ожидаемый результат: `"ok":true,"mode":"check","readOnly":true,"integrity":"ok"` и `decryptedOk == encryptedRowsChecked`. **Если ошибка — СТОП, сервер не запускай.**

---

## 6. Установка зависимостей, сборка и запуск

```bash
npm ci --no-audit --no-fund
npm run build
```

(Убедись, что `dist/index.html`, `dist/manifest.webmanifest`, `dist/sw.js`, `dist/offline.html`, `dist/apple-touch-icon.png`, `dist/icon-192.png`, `dist/icon-512.png`, `dist/icon-maskable-512.png` на месте.)

Затем **запусти backend** тем же способом, которым он работал до обновления (`pm2 start ...`, `sudo systemctl start ...`, `docker start ...`, или `npm start`).

Ожидаемая миграция при первом старте:
- Выполняется автоматически и идемпотентно **после** прохождения `startupGuard.ts`.
- Новая таблица (добавочная, ничего не удаляет): `guide_state_sync` (миграция `guide_state_v1` — только allowlisted метаданные онбординга, без дневников и секретов).

---

## 7. Post-deployment проверки (API, HTTPS, PWA, логи)

```bash
# 1. Health & security headers
curl -sS -D - --max-time 10 https://yayca.duckdns.org/api/health
# Ожидается: HTTP 200, Cache-Control: no-store, Permissions-Policy: ... microphone=(),
# schemaVersion: "guide_state_v1", encryptionEnabled: true, minorsCareEnabled: false, singleUserDemoMode: false

# 2. Auth status (до создания owner должно быть setupTokenRequired: true, setupTokenConfigured: true)
curl -sS --max-time 10 https://yayca.duckdns.org/api/auth/status

# 3. PWA файлы и правильные заголовки
curl -sSI --max-time 10 https://yayca.duckdns.org/manifest.webmanifest | grep -iE 'HTTP/|content-type|cache-control'
# Ожидается: HTTP 200, application/manifest+json, Cache-Control: no-cache
curl -sSI --max-time 10 https://yayca.duckdns.org/sw.js | grep -iE 'HTTP/|cache-control'
# Ожидается: HTTP 200, Cache-Control: no-cache
curl -sS --max-time 10 https://yayca.duckdns.org/sw.js | grep -m1 'andromeda-shell-v3'
curl -sSI --max-time 10 https://yayca.duckdns.org/offline.html | grep -iE 'HTTP/|cache-control'
curl -sSI --max-time 10 https://yayca.duckdns.org/apple-touch-icon.png | grep -iE 'HTTP/|content-type'
curl -sSI --max-time 10 https://yayca.duckdns.org/icon-192.png | grep -iE 'HTTP/|content-type'
curl -sSI --max-time 10 https://yayca.duckdns.org/icon-512.png | grep -iE 'HTTP/|content-type'
curl -sSI --max-time 10 https://yayca.duckdns.org/icon-maskable-512.png | grep -iE 'HTTP/|content-type'

# 4. Проверка HTTPS / сертификата
echo | openssl s_client -servername yayca.duckdns.org -connect yayca.duckdns.org:443 2>/dev/null | openssl x509 -noout -dates -subject
```

5. **Проверка логов** (выбери свой менеджер процессов):
   - `pm2 logs --lines 80`
   - `sudo journalctl -u <имя_сервиса> -n 80 --no-pager`
   - `docker logs --tail 80 <имя_контейнера>`
   В логах **не должно быть**: `startup-guard`, `Decryption failed`, `SQLITE_ERROR`, `EPERM`, unhandled exceptions.

6. **Проверка в браузере и на iPhone Safari:**
   - Создай первого `owner` с `DEEP_PROFILE_SETUP_TOKEN` (если `accountCount: 0`). После создания проверь, что `POST /api/auth/register` без инвайта возвращает `403 REGISTRATION_CLOSED`.
   - Проверь существующие аккаунты, SOLO, DUO (приватность черновиков и дневников), Universe 3D, Календарь, Аналитику, AI (честный `AI_NOT_CONFIGURED`, если ключ не задан).
   - На iPhone: открой `https://yayca.duckdns.org/` в **Safari** → **Поделиться** → **На экран «Домой»** → открой с иконки (standalone-режим без панели браузера).

---

## 8. Полный откат (Rollback)

1. Останови новый процесс приложения (`pm2 stop ...` / `systemctl stop ...` / `docker stop ...`).
2. Верни сохранённый предыдущий commit:
```bash
cd "$APP_DIR"
PREV_COMMIT="$(cat .last_good_commit)"
git checkout --detach "$PREV_COMMIT"
npm ci --no-audit --no-fund
npm run build
```
3. **Если нужно откатить только новую таблицу (не обязательно — она безопасна):**
```sql
DROP TABLE IF EXISTS guide_state_sync;
DELETE FROM migration_history WHERE id = 'guide_state_v1';
```
4. **Если нужно восстановить SQLite из бэкапа (ключ НЕ менять!):**
```bash
mv "$DB_FILE" "${DB_FILE}.failed-$TS"
rm -f "${DB_FILE}-wal" "${DB_FILE}-shm"
cp -p "$BK_DIR/deep-profile.sqlite" "$DB_FILE"
chmod 600 "$DB_FILE"
# Прогнать журнал удалений, чтобы удалённые пользователем данные не воскресли:
[ -f "$JOURNAL_FILE" ] && node ./node_modules/tsx/dist/cli.mjs tools/verify_backup_decrypt.mjs --replay-only "$DB_FILE" "$JOURNAL_FILE"
# Read-only проверка после восстановления:
node ./node_modules/tsx/dist/cli.mjs tools/verify_backup_decrypt.mjs --check "$DB_FILE" server/data/.encryption.key
```
5. Запусти процесс снова и проверь `https://yayca.duckdns.org/api/health`.

---

## 9. Подготовка подписанного Android Release APK и AAB (без фейковой подписи)

В репозитории **нет** release keystore. Для реальной подписи выполни на доверенной машине **вне Git**:

```sh
keytool -genkeypair -v -keystore ~/andromeda-release.jks -alias andromeda -keyalg RSA -keysize 4096 -validity 10000
```

Вариант А — локальная сборка (требует JDK 21 + Android SDK):
1. Создай `android/app/keystore.properties` (уже в `.gitignore`):
   ```properties
   storeFile=/abs/path/to/andromeda-release.jks
   storePassword=YOUR_STORE_PASSWORD
   keyAlias=andromeda
   keyPassword=YOUR_KEY_PASSWORD
   ```
2. Выполни:
   ```sh
   npm ci
   npm run build
   npx cap sync android
   cd android
   ./gradlew assembleRelease bundleRelease
   ```
3. Проверь подпись и хэши:
   - `android/app/build/outputs/apk/release/app-release.apk`
   - `android/app/build/outputs/bundle/release/app-release.aab`
   - `apksigner verify --verbose --print-certs android/app/build/outputs/apk/release/app-release.apk`
   - `sha256sum android/app/build/outputs/apk/release/app-release.apk android/app/build/outputs/bundle/release/app-release.aab`

Вариант Б — автоматическая сборка в GitHub Actions (`Android APK Build`):
Добавь 4 GitHub Secrets и перезапусти workflow:
- `ANDROID_KEYSTORE_BASE64` (base64 от `.jks`)
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

---

## 10. Безопасная публикация APK через nginx (по желанию)

Если решишь раздавать подписанный APK с домена вместо GitHub Releases:

```nginx
location /downloads/ {
    alias /var/www/andromeda-downloads/;
    autoindex off;
    limit_except GET HEAD { deny all; }
    location ~* \.(apk|sha256)$ {
        add_header X-Content-Type-Options "nosniff" always;
        add_header Content-Disposition "attachment" always;
        types {
            application/vnd.android.package-archive apk;
            text/plain sha256;
        }
    }
    return 403;
}
```

Папка `/var/www/andromeda-downloads/` должна быть read-only для пользователя nginx (без права загрузки из веба и без выполнения скриптов).
