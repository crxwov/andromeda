# Инструкция для обновления `yayca.duckdns.org` (для друга)

Всё коротко и без магии: **ничего не присылай в чат или git** из `.env`, ключа шифрования и базы данных.

## 1. Сначала выясни, как всё запущено (только чтение)

```bash
id
ps aux | grep -iE 'node|tsx|andromeda|deep-profile|nginx|docker' | grep -v grep
for c in pm2 docker systemctl supervisorctl screen tmux nginx node; do command -v "$c" && echo "OK: $c" || echo "нет: $c"; done
df -h .
```

Перейди в папку проекта (путь увидишь в `ps aux` или там, где лежит `package.json`), и посмотри состояние:

```bash
pwd
git rev-parse --short HEAD
git status -s
ls -lh server/data/deep-profile.sqlite server/data/.encryption.key 2>/dev/null
grep -E '^[A-Z0-9_]+=' .env 2>/dev/null | cut -d= -f1
```

Важно:
- В новой версии `.env` читается **раньше** запуска базы и шифрования. Если в `.env` указан другой `DEEP_PROFILE_DB_PATH` или старый `DEEP_PROFILE_ENCRYPTION_KEY`, сервер специально не запустится — сначала проверь эти значения (не печатая их в чат).
- Если база **пустая** (0 аккаунтов), обязательно добавь в `.env` одноразовый `DEEP_PROFILE_SETUP_TOKEN=<32+ случайных символа>`.
- Регистрация новых пользователей теперь закрыта по умолчанию.

## 2. Сделай копии базы и ключа (ДО обновления)

Сначала запомни текущий коммит и **останови приложение** тем же способом, которым оно запущено (например `pm2 stop ...`, `docker stop ...`, `kill <PID>` из `ps aux`, или `screen`/`tmux` -> Ctrl+C):

```bash
PREV_COMMIT="$(git rev-parse HEAD)"
echo "$PREV_COMMIT" > .last_good_commit
```

Сними чистую копию базы **вне папки проекта**:

```bash
TS="$(date -u +%Y%m%dT%H%M%SZ)"
BK_DIR="$HOME/andromeda-backups/manual-$TS"
ENV_DB="$(node --input-type=module -e "import fs from 'node:fs'; if(fs.existsSync('.env')){try{process.loadEnvFile?.('.env')}catch{}}; if(process.env.DEEP_PROFILE_DB_PATH) process.stdout.write(process.env.DEEP_PROFILE_DB_PATH.trim());")"
DB_FILE="${DEEP_PROFILE_DB_PATH:-${ENV_DB:-server/data/deep-profile.sqlite}}"
mkdir -p "$BK_DIR" && chmod 700 "$BK_DIR"

node --input-type=module -e "
  import { DatabaseSync } from 'node:sqlite';
  const db = new DatabaseSync(process.argv[1]);
  db.exec(\"VACUUM INTO '\" + process.argv[2].replace(/'/g, \"''\") + \"'\");
  db.close();
" "$DB_FILE" "$BK_DIR/deep-profile.sqlite"
chmod 600 "$BK_DIR/deep-profile.sqlite"
```

Ключ шифрования (`server/data/.encryption.key` или `DEEP_PROFILE_ENCRYPTION_KEY` из `.env`) сохрани **отдельно** (НЕ в `$BK_DIR` рядом с базой — например, в менеджер паролей или в отдельную папку с `chmod 600`).

Проверь копию в режиме **только чтение** (ключ и данные в консоль не выводятся). Если на старом коммите `tools/verify_backup_decrypt.mjs` ещё нет — сначала сделай проверку `PRAGMA integrity_check;`, а `--check` запусти сразу после `git checkout` (до первого запуска сервера!):

```bash
node ./node_modules/tsx/dist/cli.mjs tools/verify_backup_decrypt.mjs \
  --check "$BK_DIR/deep-profile.sqlite" server/data/.encryption.key
# Если ключ задан только через env DEEP_PROFILE_ENCRYPTION_KEY (не файлом) — второй аргумент не нужен
# (если ключ лежит только в .env — предварительно экспортируй его в текущей сессии shell)
```

Если в ответе нет `"ok":true` — **стоп**, дальше не обновляйся.

## 3. Обновись вручную

```bash
git fetch --all --tags
git checkout --detach "<НУЖНЫЙ_КОММИТ>"
npm ci --no-audit --no-fund
npm run build
```

Запусти приложение **тем же способом**, что оно работало раньше (и убедись, что версия Node поддерживает `node:sqlite`, как сейчас).

## 4. Проверь результат

```bash
curl -sf --max-time 10 https://yayca.duckdns.org/api/health
curl -sf --max-time 10 https://yayca.duckdns.org/api/auth/status
```

Должно быть:
- В `/api/auth/status` без входа: `"username": null`.
- Попытка регистрации без кода приглашения возвращает `403 REGISTRATION_CLOSED`.
- Владелец заходит со старым паролем, старые записи открываются.
- Кнопка `Помощь` видна и открывает горячие линии.
- Если есть `nginx` перед приложением — проверь, что для статики `/assets/*.js|css` включён `gzip on;` (встроенный gzip в Node жмёт только обычные JSON/текстовые ответы, не трогая SSE, скачивания и `Range`).

## 5. Если что-то сломалось — откат

1. Останови приложение.
2. Сохрани проблемную базу и верни проверенную копию:
   ```bash
   mv "$DB_FILE" "${DB_FILE}.failed-$TS"
   rm -f "${DB_FILE}-wal" "${DB_FILE}-shm"
   cp -p "$BK_DIR/deep-profile.sqlite" "$DB_FILE"
   chmod 600 "$DB_FILE"
   ```
3. Если появился `server/data/deletion-journal.jsonl`, примени его (чтобы удалённые записи не вернулись):
   ```bash
   node ./node_modules/tsx/dist/cli.mjs tools/verify_backup_decrypt.mjs \
     --replay-only "$DB_FILE" server/data/deletion-journal.jsonl
   ```
4. Верни старый код, пересобери и запусти:
   ```bash
   git checkout --detach "$(cat .last_good_commit)"
   npm ci --no-audit --no-fund
   npm run build
   # запусти приложение тем же способом, что раньше
   ```
5. Проверь `curl -sf https://yayca.duckdns.org/api/health` и вход владельца.
