# ARCHITECTURE_HEALTH

- **Backend**: Express + `node:sqlite` (WAL, `93` tables, `6` applied migrations, `0` FK check errors). Clean router split across `18` files (`~280` routes). Large files noted for future modularization (do NOT rewrite blindly while stable): `server/modules/universe.ts` (`1559` LOC), `server/db.ts` (`1293` LOC), `server/modules/apiV1.ts` (`1272` LOC), `server/index.ts` (`1192` LOC).
- **Frontend**: React 19 + Vite 6 + Three.js (`Universe3DCanvas` lazy-loaded, `579 KB` chunk). Largest files: `src/proto/universeEngine.ts` (`1366` LOC), `src/components/UniverseView.tsx` (`1006` LOC), `src/App.tsx` (`880` LOC).
- **Security**: AES-256-GCM at rest, `DEEP_PROFILE_PREVIOUS_KEYS` rotation read support, session-bound `x-profile-id` isolation, `CARE_MINORS_ENABLED=false`, `care_admin` clinical access denied, `consent_epoch` revocation across Bridge/AI.
- **Dependencies**: `0` production vulnerabilities (`npm audit --omit=dev`).
