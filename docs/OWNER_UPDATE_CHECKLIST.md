# Краткий чеклист обновления и проверки `yayca.duckdns.org` (commit `0a16040`)

Полные команды: [FOR_FRIEND.md](./FOR_FRIEND.md) · Тех. runbook: [FIRST_SERVER_UPDATE.md](./FIRST_SERVER_UPDATE.md).

## До обновления
| # | Проверка | Ожидаемый результат | PASS / FAIL |
|---|---|---|---|
| 1 | `git rev-parse --short HEAD` и `.last_good_commit` | Записан прошлый рабочий commit | [ ] |
| 2 | Способ запуска приложения (`pm2`/`systemctl`/`docker`/другое) | Известны команды stop и start | [ ] |
| 3 | Имена переменных в `.env` (без вывода значений) | Нет `DEV_MODE=1`, `ALLOW_NEW_DB=1`, `SKIP_STARTUP_GUARD=1`, `ALLOW_PUBLIC_SIGNUP=true`, `REGISTRATION_OPEN=true` | [ ] |
| 4 | Фактический `$DB_FILE` и число строк (read-only) | Файл не пустой, посчитаны `profiles`, `auth_accounts`, `universe_nodes` | [ ] |
| 5 | Ключ шифрования (64 hex-символа) | Найден в `DEEP_PROFILE_ENCRYPTION_KEY` или `server/data/.encryption.key` | [ ] |
| 6 | Запись остановлена, снят `VACUUM INTO` вне репо | `chmod 700/600`, `.sha256` создан, `integrity_check: ok` | [ ] |
| 7 | Отдельная копия ключа | Сохранена **не** рядом с бэкапом БД | [ ] |
| 8 | `DEEP_PROFILE_SETUP_TOKEN` задан в `.env` (32+ симв.) | Добавлен (критично при `accountCount: 0`), права `.env` = `600` | [ ] |
| 9 | `tools/verify_backup_decrypt.mjs --check` | `"ok":true,"readOnly":true,"integrity":"ok"`, `decryptedOk == encryptedRowsChecked` | [ ] |

## После обновления до `0a16040`
| # | Проверка | Ожидаемый результат | PASS / FAIL |
|---|---|---|---|
| 10 | `GET /api/health` | `200`, `storageReady:true`, `encryptionEnabled:true`, `minorsCareEnabled:false`, `singleUserDemoMode:false` | [ ] |
| 11 | `GET /api/auth/status` (до создания owner) | `hasAccount:false`, `setupTokenRequired:true`, `setupTokenConfigured:true`, `username:null` | [ ] |
| 12 | `migration_history` (read-only) | Есть `auth_session_hashing_v1`, `auth_invites_v1`, `data_hygiene_v1`; `PRAGMA integrity_check: ok` | [ ] |
| 13 | Первичная регистрация `owner` с неверным/пустым токеном | Отказ `403 SETUP_TOKEN_REQUIRED` | [ ] |
| 14 | Первичная регистрация `owner` с верным токеном | Вход успешен, роль `owner` | [ ] |
| 15 | `GET /api/auth/status` (без токена, после создания owner) | `hasAccount:true`, `accountCount:1`, `authenticated:false`, `username:null` | [ ] |
| 16 | `POST /api/auth/register` без инвайта | `403 REGISTRATION_CLOSED` | [ ] |
| 17 | Выход и повторный вход `owner` | Старый токен отклонён (`401`), повторный вход успешен | [ ] |
| 18 | SOLO: создать → изменить → обновить страницу (`F5`) → удалить | Изменение сохранилось после `F5`, удаление чистое | [ ] |
| 19 | Панель `OwnerAccessPanel` в настройках | Создание, отображение, копирование и отзыв инвайта работают | [ ] |
| 20 | DUO-изоляция и согласия (если есть 2-й тест-аккаунт) | Чужой профиль `403`, черновики скрыты до согласия, отзыв работает | [ ] |
| 21 | Основные экраны и кнопка «Помощь» | Главная, Вселенная (3D), Диалог, Трекер, Настройки открываются; «Помощь» открывает контакты | [ ] |
| 22 | Мобильный интерфейс (реальный iOS / Android) | Нет горизонтального скролла, поля не авто-зумят на iOS, клавиатура не перекрывает кнопки | [ ] |
| 23 | Логи сервера | Нет `startup-guard`, `Decryption failed`, `SQLITE_ERROR`, `EPERM` | [ ] |
| 24 | Повторный `PRAGMA integrity_check` | `ok`, записи на месте | [ ] |

**Стоп-условие:** если любой из пунктов 9, 10, 12, 16, 17, 23 или 24 дал **FAIL** — не оставляй так, выполни откат по разделу R в [FOR_FRIEND.md](./FOR_FRIEND.md).
