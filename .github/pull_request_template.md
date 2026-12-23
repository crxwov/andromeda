## Что сделано
<!-- Коротко: какая задача / фаза / фикс и зачем -->

## Связанные доки / ADR
<!-- Если применимо: ROADMAP.md, DECISIONS.md (ADR-xxx), API.md -->

## Чеклист
- [ ] `npm run build` (`vite build && tsc --noEmit`) проходит без ошибок
- [ ] `npm test` проходит (все наборы `PASS`)
- [ ] В диффе нет `.env`, токенов, ключей, `*.sqlite`, `server/backups/`, `*.jks`/`*.keystore`
- [ ] Изменения не обходят `server/security/core.ts`, согласия и `CARE_MINORS_ENABLED=false`
- [ ] Не добавлены новые голосовые функции (`ADR-015`)
- [ ] Если менялась схема БД — миграция аддитивная и с откатом (по образцу `server/migrations/phaseA.ts`)
- [ ] Если менялся UI — проверены тёмная/светлая темы, desktop (`1280px`) и mobile (`390px`), приложены скриншоты
