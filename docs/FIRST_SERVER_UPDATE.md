# Пошаговая инструкция первого обновления сервера (`yayca.duckdns.org`, target `0a16040`)

> **Быстрая пошаговая версия для человека без знания архитектуры:** [docs/FOR_FRIEND.md](./FOR_FRIEND.md).
> **Краткий чеклист PASS/FAIL:** [docs/OWNER_UPDATE_CHECKLIST.md](./OWNER_UPDATE_CHECKLIST.md).
> **Запрещено:** выводить реальные секреты/ключи в логи и чат, перезаписывать/генерировать новый encryption key, отключать `startupGuard` (`DEEP_PROFILE_SKIP_STARTUP_GUARD=1`), ставить `DEEP_PROFILE_DEV_MODE=1` или `DEEP_PROFILE_ALLOW_NEW_DB=1` на production.

## 1. Проверки ДО обновления (только чтение)

```bash
cd "$APP_DIR"
# 1) Фактический commit и статус
git rev-parse --short HEAD
git status -s

# 2) Имена переменных окружения (без значений!)
grep -E '^(NODE_ENV|DEEP_PROFILE_PRODUCTION|DEEP_PROFILE_DB_PATH|DEEP_PROFILE_ENCRYPTION_KEY|DEEP_PROFILE_PREVIOUS_KEYS|DEEP_PROFILE_DELETION_JOURNAL_PATH|DEEP_PROFILE_SETUP_TOKEN|DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP|REGISTRATION_OPEN|DEEP_PROFILE_DEV_MODE|DEEP_PROFILE_ALLOW_NEW_DB|DEEP_PROFILE_SKIP_STARTUP_GUARD|DEEP_PROFILE_TRUST_PROXY|EMAIL_OTP_ENABLED|PORT|HOST)=' .env 2>/dev/null | cut -d= -f1

# 3) Точные пути БД и журнала удалений (совпадает с server/db.ts и server/migrations/dataHygiene.ts)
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
ls -lh "$DB_FILE" "$JOURNAL_FILE" server/data/.encryption.key 2>/dev/null
df -h "$APP_DIR"
```

**Факты, проверенные по коду `0a16040` и публичному read-only API (2026-12-29):**
- Живой `https://yayca.duckdns.org/api/health` вернул `schemaVersion: "data_hygiene_v1"`, `singleUserDemoMode: false`, бандл `main-BApOnAuY.js` (новее старого снимка `2d08c1e` / `main-NO3Fl7Bi.js`).
- Живой `/api/auth/status` вернул **`hasAccount: false, accountCount: 0`** без поля `setupTokenRequired` (значит сервер ещё не на `0a16040`).
- **`accountCount: 0` не означает пустую базу:** в `server/auth.ts` первый `owner`, зарегистрированный через `DEEP_PROFILE_SETUP_TOKEN`, автоматически получает доступ ко всем существующим не-детским профилям (`NOT (mode = 'care' AND age_group != 'adult')`). Поэтому перед запуском `0a16040` обязательно задай `DEEP_PROFILE_SETUP_TOKEN` (и проверь счётчики строк в SQLite).
- **`server/loadEnv.ts`** загружает `.env` первой строкой `server/index.ts`, **до** `startupGuard.ts`, `crypto.ts` и `db.ts`.
- **`server/crypto.ts`:** если нет ни `DEEP_PROFILE_ENCRYPTION_KEY`, ни `server/data/.encryption.key`, модуль может сгенерировать новый ключ. `startupGuard.ts` блокирует старт при наличии строк `enc:v1:` в БД, но проверь ключ заранее!
- **Публичная регистрация** закрыта по умолчанию независимо от `NODE_ENV` (если не заданы `DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP=true` или `REGISTRATION_OPEN=true`).
- **Email OTP:** авто-создание аккаунта при закрытой регистрации заблокировано коммитом `20a7c25` (`403 REGISTRATION_CLOSED`). Без SMTP в production OTP выключен (`503 OTP_DISABLED`).
- **`deploy.yml`** читает `DEEP_PROFILE_DB_PATH`, `DEEP_PROFILE_DELETION_JOURNAL_PATH` и факт наличия `DEEP_PROFILE_ENCRYPTION_KEY` из `.env` через Node `process.loadEnvFile` (секреты не печатает).

## 2. Остановка записи и согласованные копии БД и ключа

```bash
PREV_COMMIT="$(git rev-parse HEAD)"
echo "$PREV_COMMIT" > "$APP_DIR/.last_good_commit"

# Остановить запись в SQLite (pm2 / systemctl / docker / supervisorctl / Ctrl+C / kill)
$DEPLOY_STOP_CMD

TS="$(date -u +%Y%m%dT%H%M%SZ)"
BK_DIR="$(dirname "$APP_DIR")/andromeda-backups/manual-$TS"
mkdir -p "$BK_DIR" && chmod 700 "$BK_DIR"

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
  if (r?.integrity_check !== 'ok') process.exit(1);
  console.log('Backup OK:', r);
" "$DB_FILE" "$BK_DIR/deep-profile.sqlite"
chmod 600 "$BK_DIR/deep-profile.sqlite"
sha256sum "$BK_DIR/deep-profile.sqlite" > "$BK_DIR/deep-profile.sqlite.sha256"
```

**Отдельная копия ключа шифрования (НЕ рядом с `$BK_DIR`!):**
- Скопируй `server/data/.encryption.key` (или значение `DEEP_PROFILE_ENCRYPTION_KEY`) в **отдельное** зашифрованное хранилище (менеджер паролей / офлайн-флешка / отдельная директория `chmod 700`, файл `chmod 600`).
- Никогда не клади `.encryption.key` рядом с `deep-profile.sqlite` и никогда не коммить его в Git.

## 3. Проверка backup, обновление до `0a16040` и запуск

1. Если в `.env` ещё нет `DEEP_PROFILE_SETUP_TOKEN` (критично при `accountCount: 0`), сгенерируй его (48+ hex-символов) и добавь в `.env` (`chmod 600 .env`) без вывода в чат/логи.
2. Обнови код (пока **не** запуская сервер!):
   ```bash
   git fetch origin main --tags
   git checkout --detach 0a16040
   ```
3. Проверь копию БД **только чтением** (до первого запуска сервера!):
   ```bash
   # Если ключ в файле:
   node ./node_modules/tsx/dist/cli.mjs tools/verify_backup_decrypt.mjs \
     --check "$BK_DIR/deep-profile.sqlite" server/data/.encryption.key

   # Если ключ только в .env (verify_backup_decrypt.mjs не читает .env сам):
   node --input-type=module -e "
     import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
     if (fs.existsSync('.env')) { try { process.loadEnvFile?.('.env'); } catch {} }
     execFileSync(process.execPath, [
       './node_modules/tsx/dist/cli.mjs', 'tools/verify_backup_decrypt.mjs',
       '--check', process.argv[1]
     ], { stdio: 'inherit', env: process.env });
   " "$BK_DIR/deep-profile.sqlite"
   ```
   Ожидается `"ok":true,"mode":"check","readOnly":true,"integrity":"ok"`. При ошибке — стоп!
   (Самотест механизма на временной синтетической БД: `node ./node_modules/tsx/dist/cli.mjs tools/verify_backup_decrypt.mjs`.)
4. Собери и запусти сервис:
   ```bash
   npm ci --no-audit --no-fund
   npm run build
   $DEPLOY_START_CMD
   curl -sf --max-time 10 https://yayca.duckdns.org/api/health
   ```
5. Проверь чеклист [OWNER_UPDATE_CHECKLIST.md](./OWNER_UPDATE_CHECKLIST.md):
   - `/api/auth/status` до создания owner: `setupTokenRequired: true`, `setupTokenConfigured: true`, `username: null`.
   - Создай первого `owner` с `DEEP_PROFILE_SETUP_TOKEN` (и не оставляй сервер без owner).
   - После создания: регистрация без инвайта возвращает `403 REGISTRATION_CLOSED`, вход/выход работают, кнопка `Помощь` открывает горячие линии.
   - Потоковый `/api/report/analyze` (SSE), скачивания (`.ics`, JSON export) и `Range`-запросы не сжимаются gzip.
   - Для статики `/assets/*.js|css` (`express.static` отдаёт потоком) оставь `gzip on;` в `nginx`.
6. (По желанию позже) Для автодеплоя через GitHub Actions задай секреты: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PORT` (опц., default 22), `DEPLOY_SSH_KEY`, `DEPLOY_APP_DIR`, `DEPLOY_STOP_CMD`, `DEPLOY_START_CMD`, `DEPLOY_BACKUP_DIR` (опц.).

## 4. Ручной откат

**Когда НЕ нужен откат БД:** `startupGuard` отказался запускаться до миграций (неверный путь/ключ в `.env`, отсутствует `DEEP_PROFILE_SETUP_TOKEN`). Исправь `.env` и перезапусти сервис.

**Когда нужен полный откат (код + БД + `deletion-journal.jsonl`):**

```bash
cd "$APP_DIR"
# 1) Остановить сервис
$DEPLOY_STOP_CMD

# 2) Сохранить проблемную БД и восстановить проверенную копию
FAIL_TS="$(date -u +%Y%m%dT%H%M%SZ)"
mv "$DB_FILE" "${DB_FILE}.failed-$FAIL_TS"
rm -f "${DB_FILE}-wal" "${DB_FILE}-shm"
cp -p "$BK_DIR/deep-profile.sqlite" "$DB_FILE"
chmod 600 "$DB_FILE"

# 3) Повторно применить журнал удалений (если есть), чтобы удалённые данные не вернулись
if [ -f "$JOURNAL_FILE" ]; then
  node ./node_modules/tsx/dist/cli.mjs tools/verify_backup_decrypt.mjs \
    --replay-only "$DB_FILE" "$JOURNAL_FILE"
fi

# 4) Проверить целостность и расшифровку восстановленной БД
node ./node_modules/tsx/dist/cli.mjs tools/verify_backup_decrypt.mjs \
  --check "$DB_FILE" server/data/.encryption.key

# 5) Вернуть прошлый commit, пересобрать и запустить
PREV_COMMIT="$(cat .last_good_commit)"
git checkout --detach "$PREV_COMMIT"
npm ci --no-audit --no-fund
npm run build
$DEPLOY_START_CMD
```

## 5. Итоги предрелизной репетиции (на синтетической копии, без прода)

- Репетиция `2d08c1e` → `HEAD` → откат на `2d08c1e` выполнена на временной синтетической БД:
  - `VACUUM INTO` + `PRAGMA integrity_check`: `ok`.
  - Подменённый `DEEP_PROFILE_ENCRYPTION_KEY`: `startupGuard` отказался стартовать, ключ в лог не попал.
  - После обновления: `/api/auth/status` без входа вернул `username: null`, регистрация закрыта (`403 REGISTRATION_CLOSED`), вход владельца и расшифровка старых записей работают, таблицы `auth_invites`, `deletion_tombstones`, `pending_file_deletions` созданы.
  - Откат к бэкапу: `PRAGMA integrity_check: ok`, вход и расшифровка старых записей работают.
- Сценарии `0a16040` (`tests/final_remediation.test.mjs`, Chrome E2E `OwnerAccessPanel` `13/13`, `stage_g_walkthrough` `35/35`, `npm test` `70 passed, 0 failed, 2 skipped`) проверены локально и в GitHub Actions CI (`main` `#52524560643`).
