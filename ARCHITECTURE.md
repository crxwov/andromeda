# ARCHITECTURE — DEEP PROFILE (`deep-profile-2.0.0-rc1`)

- **Frontend (`src/`)**: React 19 + TypeScript + Vite 6 (multi-page build: `index.html` Graphite-First + Light Theme, `stellar-proto.html` standalone 3D benchmark). Vite dev proxy configured for `/api`, `/v1`, `/v2`.
  - Строго **3** верхних пространства: `DEEP SOLO` (`Вселенная`, `Экосистема 2.0`, `Инсайты`, и т.д.), `DEEP DUO`, условный `DEEP CARE`.
  - `UniverseView.tsx` + ленивый `Universe3DCanvas.tsx` (Three.js WebGL2, янтарные ветки `Multiverse`, 2D fallback, List mode) + `astrocortexEngine.ts` (`1k–50k`).
  - `EcosystemHubView.tsx`: `DigitalTwinPanel`, `FuturesTimePanel`, `DevelopmentPanel`, `CreativeResearchPanel`, `AgentPlatformPanel` (`.eco-subtabs`, статусы офлайн-синхронизации, загрузка JPEG/PNG/WebP/PDF/TXT/MP3/WAV/WebM).
  - `RelationshipsView.tsx` (`DuoV1WorkspacePanel` + `DuoV2InitiativesPanel`), `CareModeView.tsx` (`CareV2CasesPanel`), `MemoryView.tsx` (`BridgeV2Panel` + SHA-256 export/restore + read-only архив `DEEP VOICE`).
- **Backend (`server/`)**: Node.js + Express + SQLite (`node:sqlite`, WAL, AES-256-GCM с поддержкой ручной ротации `DEEP_PROFILE_PREVIOUS_KEYS`).
  - Миграции (`93` таблицы): `phaseA_v5`, `universe_v1`, `core_v1`, `core_v2`, `ecosystem_v20`, `phase10_hardening`.
  - API: legacy `/api/*`, канонический `/v1/*` (`/v1/auth/otp`, `/v1/graph`, `/v1/ops`, `/v1/ai/assist`), расширенный `/v2/*` (`twin`, `knowledge`, `memory`, `core`, `time`, `scenarios`, `anticipations`, `dreams`, `experiments`, `simulations`, `narratives`, `creative`, `research`, `social`, `agent`, `extensions`, `offline`, `ui-prefs`, `duo`, `care`, `bridge`).
  - Общий auth-guard (`server/middleware.ts`): `requireAuthIfEnabled`, `authorizeAndResolveProfile`, `Cache-Control: no-store`, `care_admin` блок, `CARE_MINORS_ENABLED=false`.
  - Воркеры: `NotificationOutboxWorker`, `PairDeletionWorker`, `BackupRotationService`.
