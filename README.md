# DEEP PROFILE 2.0 — Personal Intelligence Ecosystem (`v2.0` / `ecosystem_v20`)

> Модель понимания человека: **PERSON × SITUATION × STATE × TIME**  
> «DEEP PROFILE не оценивает человека по продуктивности. Он помогает понимать, созидать, восстанавливаться, развиваться и строить осмысленную жизнь.»

## Архитектура пространств (строго 3 верхних раздела)
1. **DEEP SOLO**: `Вселенная` (3D/2D + `ASTROCORTEX` + `Multiverse & Время`), `Экосистема 2.0` (`Digital Twin`, `Time Machine`, `What-If & Multiverse`, `Anticipation`, `Dream to Reality`, `Self Lab`, `Life Simulator`, `Life Narrative`, `Creative Studio`, `Research Lab`, `Social Intelligence`, `Deep Agent L0–L5`, `Knowledge Engine`, `Memory 2.0`, `Extensions`, `Offline Sync`, `Adaptive UI`), `Инсайты`, `Профиль`, `Исследование`, `Помощник`, `Привычки`, `Цели`, `Календарь`, `Трекер`, `MIND`, `LIFE`, `SKILLS`, `WEAR`, `Отчёты`, `MemoryView` (`BRIDGE 2.0` + SHA-256 экспорт/восстановление).
2. **DEEP DUO**: `DEEP ROMANCE` / `DEEP FRIENDSHIP`, `DuoV1WorkspacePanel` (`/v1/*`), `DUO 2.0` инициативы и согласованные общие сценарии (`/v2/duo/*`).
3. **DEEP CARE**: изолированный профессиональный контур, `CARE 2.0` кейсы (`/v2/care/*`, ИИ-черновик отделён от заключения специалиста), `CARE_MINORS_ENABLED=false`.

`DEEP BRIDGE 2.0` остаётся исключительно внутренним шлюзом целевой передачи (`/v2/bridge/*`). `DEEP VOICE` скрыт (ADR-017 Option A, read-only JSON-экспорт сохранён).

## Локальный запуск и проверка
```bash
npm install
npm run build   # vite build (1.61s) && tsc --noEmit (0 ошибок)
npm test        # 23/23 PASS (3012.60 ms)
npm start       # http://127.0.0.1:3005 (при заданном PORT=3005)
```

## База данных и бэкап
- `server/data/deep-profile.sqlite`: **`89` таблиц** (`phaseA_v5`, `universe_v1`, `core_v1`, `core_v2`, `ecosystem_v20`), `PRAGMA integrity_check = ok`, все `5` существовавших профилей сохранены.
- Резервная копия до v2.0: `server/backups/deep-profile-pre-v2.0.sqlite` (`811008` bytes, SHA-256 `551ed570713bff709f5c0088a46ac9f56c93fdcbaf4a1ee7628f18e84700e7c1`).

## Статус готовности
Локальная сборка и `23/23` автотестов проходят успешно. **НЕ готов к публичному production** без внешнего KMS/Vault, HTTPS/TLS/HSTS, SMTP-провайдера, боевого FCM/Web Push, off-host шифрованных бэкапов, независимого аудита, внешнего пентеста и сертификации `<18`.
