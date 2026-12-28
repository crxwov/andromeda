# Пошаговая инструкция первого обновления сервера (`yayca.duckdns.org`)

## 1. Проверки ДО обновления (только чтение)

```bash
cd "$APP_DIR"
# 1) Какой коммит сейчас реально крутится
git rev-parse --short HEAD
git status -s

# 2) Какие переменные окружения заданы (значения ключей НЕ выводить в общий чат/логи!)
grep -E '^(NODE_ENV|DEEP_PROFILE_DB_PATH|DEEP_PROFILE_ENCRYPTION_KEY|DEEP_PROFILE_SETUP_TOKEN|DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP|DEEP_PROFILE_TRUST_PROXY)=' .env 2>/dev/null | cut -d= -f1

# 3) Где лежат БД и файл ключа, права доступа и свободное место
ls -lh server/data/deep-profile.sqlite server/data/.encryption.key 2>/dev/null
df -h "$APP_DIR"
```

**Важно про `.env`:** начиная с этого обновления `server/loadEnv.ts` загружает `.env` **до** `crypto.ts` и `db.ts`.
- Если в `.env` раньше лежал старый/другой `DEEP_PROFILE_ENCRYPTION_KEY` или `DEEP_PROFILE_DB_PATH`, проверь их сейчас — иначе новый `startupGuard.ts` специально откажется запускаться (это защита, а не поломка).
- Если база **пустая** (0 аккаунтов), обязательно задай одноразовый `DEEP_PROFILE_SETUP_TOKEN` (32+ случайных символа).
- Публичная регистрация теперь закрыта по умолчанию независимо от `NODE_ENV`.

## 2. Остановка записи и согласованные копии БД и ключа

```bash
# 1) Сохранить текущий коммит
PREV_COMMIT="$(git rev-parse HEAD)"
echo "$PREV_COMMIT" > "$APP_DIR/.last_good_commit"

# 2) Остановить сервис (чтобы остановить запись в SQLite)
# Пример: sudo systemctl stop andromeda   или   pm2 stop andromeda
$DEPLOY_STOP_CMD

# 3) Снять согласованный бэкап SQLite вне папки проекта
TS="$(date -u +%Y%m%dT%H%M%SZ)"
BK_DIR="$(dirname "$APP_DIR")/andromeda-backups/manual-$TS"
mkdir -p "$BK_DIR" && chmod 700 "$BK_DIR"

node --input-type=module -e "
  import { DatabaseSync } from 'node:sqlite';
  const db = new DatabaseSync('$APP_DIR/server/data/deep-profile.sqlite');
  db.exec(\"VACUUM INTO '$BK_DIR/deep-profile.sqlite'\");
  db.close();
  const c = new DatabaseSync('$BK_DIR/deep-profile.sqlite', { readOnly: true });
  const r = c.prepare('PRAGMA integrity_check;').get();
  c.close();
  if (r?.integrity_check !== 'ok') process.exit(1);
  console.log('Backup OK:', r);
"
chmod 600 "$BK_DIR/deep-profile.sqlite"
```

**Отдельная копия ключа шифрования (НЕ рядом с бэкапом БД!):**
- Скопируй `server/data/.encryption.key` (или значение `DEEP_PROFILE_ENCRYPTION_KEY`) в **отдельное** зашифрованное хранилище (менеджер паролей / офлайн-флешка / `/etc/andromeda/encryption.key` с правами `chmod 600`).
- Не клади `.encryption.key` в `$BK_DIR` рядом с `deep-profile.sqlite` и никогда не коммить его в git.

## 3. Проверка и обновление

1. Убедись, что бэкап читается и расшифровывается твоим ключом (скрипт самопроверки без реального ключа: `node ./node_modules/tsx/dist/cli.mjs tools/verify_backup_decrypt.mjs`).
2. Задай GitHub Secrets перед включением автодеплоя:
   `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PORT` (если не 22), `DEPLOY_SSH_KEY`, `DEPLOY_APP_DIR`, `DEPLOY_STOP_CMD`, `DEPLOY_START_CMD`, опционально `DEPLOY_BACKUP_DIR`.
   Без `DEPLOY_STOP_CMD` и `DEPLOY_START_CMD` workflow специально завершится с ошибкой и ничего не тронет.
3. Обнови код, собери и запусти:
   ```bash
   git fetch --all --tags
   git checkout --detach "<TARGET_COMMIT>"
   npm ci --no-audit --no-fund
   npm run build
   $DEPLOY_START_CMD
   curl -sf --max-time 10 https://yayca.duckdns.org/api/health
   ```
4. Проверь в браузере:
   - `/api/auth/status` без входа возвращает `"username": null`.
   - Регистрация без кода приглашения возвращает `403 REGISTRATION_CLOSED`.
   - Вход владельца работает, старые записи расшифровываются, кнопка `Помощь` открывает горячие линии.

## 4. Ручной откат (если что-то пошло не так)

```bash
cd "$APP_DIR"
# 1) Остановить сервис
$DEPLOY_STOP_CMD

# 2) Сохранить проблемную БД для разбора и восстановить проверенную копию
TS="$(date -u +%Y%m%dT%H%M%SZ)"
mv server/data/deep-profile.sqlite "server/data/deep-profile.sqlite.failed-$TS"
rm -f server/data/deep-profile.sqlite-wal server/data/deep-profile.sqlite-shm
cp -p "$BK_DIR/deep-profile.sqlite" server/data/deep-profile.sqlite
chmod 600 server/data/deep-profile.sqlite

# 3) Повторно применить журнал удалений (если есть), чтобы удалённые данные не вернулись
if [ -f server/data/deletion-journal.jsonl ]; then
  node ./node_modules/tsx/dist/cli.mjs tools/verify_backup_decrypt.mjs \
    --replay-only server/data/deep-profile.sqlite server/data/deletion-journal.jsonl
fi

# 4) Вернуть прошлый коммит, пересобрать и запустить сервис
PREV_COMMIT="$(cat .last_good_commit)"
git checkout --detach "$PREV_COMMIT"
npm ci --no-audit --no-fund
npm run build
$DEPLOY_START_CMD

# 5) Проверить здоровье
curl -sf --max-time 10 https://yayca.duckdns.org/api/health
```
