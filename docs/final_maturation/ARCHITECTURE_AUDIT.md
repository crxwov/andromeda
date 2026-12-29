# ARCHITECTURE_AUDIT — DEEP PROFILE 2.0

- **Backend**: `41` TS modules, `293` Express routes across `18` routers, WAL-mode `node:sqlite`, `93` tables (`0` unreferenced), `6` migrations.
- **Modularization Progress**: Extracted `server/modules/universeMappers.ts` (-194 LOC from `universe.ts`) and `src/components/UniverseMinimapHud.tsx` (-28 LOC from `UniverseView.tsx`).
- **Large Modules Remaining (Healthy, Stable — Do Not Blindly Rewrite)**: `server/modules/universe.ts` (`~1364` LOC), `server/db.ts` (`1292` LOC), `server/modules/apiV1.ts` (`1281` LOC), `server/index.ts` (`1196` LOC), `src/proto/universeEngine.ts` (`1366` LOC), `src/components/UniverseView.tsx` (`977` LOC).
- **Schema Note**: `45` legacy/core tables carry explicit SQL `FOREIGN KEY` constraints; `48` newer tables rely on app-level transactional cleanup (`wipeProfileData`, `PairDeletionWorker`). Live schema left intact without destructive table recreation.
- **Concurrency & Recovery**: `recoverInterruptedAgentTasks()` now runs atomically inside `runInSqliteTx` with `WHERE status = 'executing'`.
