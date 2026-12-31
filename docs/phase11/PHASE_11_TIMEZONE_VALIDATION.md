# PHASE 11 — Timezone & DST Validation

Module: `server/pushService.ts` (`resolveZonedDayAndMinutes`, `runReminderSchedulerTick`).

## Fix Applied (`P11-03`)

- `runReminderSchedulerTick()` previously evaluated `todayStr` / `nowMinutes` in server-local time while slicing `cfg.lastNotifiedAt.slice(0, 10)` in UTC — causing duplicate triggers around midnight across zones like `Europe/Moscow`.
- Now both `now` and `lastNotifiedAt` are converted through `resolveZonedDayAndMinutes(date, tz)` using `Intl.DateTimeFormat`, plus a midnight wrap-around guard (`Math.min(rawDiff, 1440 - rawDiff) <= 1`).

## Scenarios Automatically Verified (`tests/phase11_security_integration_hardening.test.mjs`)

- DST spring forward (`Europe/Helsinki` `2026-03-29`: `02:59` -> `04:01`): PASS.
- DST fall back (`America/New_York` `2026-11-01`: both `05:30Z` & `06:30Z` map to `2026-11-01` `01:30`; deduped by `lastDate === todayStr`): PASS.
- Midnight crossing (`Europe/Moscow` `2026-02-28T21:30Z` -> `2026-03-01`): PASS.
- Leap day (`2028-02-29`, `Asia/Tokyo`) & year-end (`2026-12-31T23:30Z` -> `2027-01-01`): PASS.
- Invalid IANA timezone string (`Mars/Olympus_Mons`): falls back cleanly without throwing: PASS.

## Note

Adding a user-facing `timezone` selector column inside `reminder_settings` UI remains an optional future product improvement; the scheduler already honors `cfg.timezone` safely when provided.
