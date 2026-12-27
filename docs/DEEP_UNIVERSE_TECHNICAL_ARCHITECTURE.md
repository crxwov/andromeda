# DEEP UNIVERSE — Technical Architecture

## 1. Schema (`server/migrations/universeV1.ts`)
Additive, idempotent, and reversible (`migrateUniverseV1` / `rollbackUniverseV1`), recorded in `migration_history` as `universe_v1`:
- `universe_nodes`: spatial coordinates (`pos_x`, `pos_y`, `pos_z`), visual params, `node_kind`, `star_type`, `domain_id`, `personality_layer`, `parent_id`, `privacy_scope`, `source_kind`, `source_ref_id`, `verification_status`, `archived`, `version`, AES-256-GCM `payload_enc`.
- `universe_edges`: typed links (`source_id`, `target_id`, `relation_kind`, `weight`, encrypted `label_enc`, `verification_status`, `archived`).
- `universe_antinomies`: opposing-pole pairs (`antinomy_type`, `pole_a_node_id`, `pole_b_node_id`, `status`, `archived`, encrypted `payload_enc` with contexts, evidence, counterevidence, timeline).
- `universe_proposals`: AI hypothesis passport queue (`proposal_kind`, `status`, `consent_epoch`, encrypted `payload_enc`).
- `universe_preferences`: per-profile visual settings (`quality_mode`, `show_labels`, `show_edges`, `immersive_mode`, `motion_paused`, `star_density`, `nebula_intensity`, `accessible_list_mode`).

## 2. API Endpoints (`server/modules/universe.ts`)
Mounted at `/api/universe`, guarded by `resolveProfile` + `requirePersonalUniverse` (rejecting CARE profiles with `403 CARE_MODE_ISOLATED`):
- `GET /bootstrap`, `GET /graph` (supports `minX`, `maxX`, `minY`, `maxY` culling, `domainId`, `layer`, `starType`, `parentId`, `search`, `limit`, `offset`, `includeArchived`).
- `GET /nodes/:id`, `POST /nodes`, `PATCH /nodes/:id`, `DELETE /nodes/:id` (`?hard=true` option), `POST /nodes/:id/restore`, `POST /nodes/:id/merge`.
- `POST /edges`, `DELETE /edges/:id`, `POST /sync-existing`.
- `GET/POST /antinomies`, `PATCH/DELETE /antinomies/:id`, `GET /personality`.
- `GET /proposals`, `POST /proposals/generate`, `POST /proposals/:id/decide`.
- `GET/PUT /preferences`, `GET /search`.

## 3. Rendering Engine (`src/components/UniverseCanvas.tsx`)
Zero external 3D/graph dependencies (`UniverseView` chunk: `52.68 kB` / `15.39 kB` gzip). Uses DPR-scaled Canvas 2D with:
- Viewport frustum culling on both server query and client draw loop.
- Level-of-detail (LOD) label suppression when zoomed out.
- Spring-damped camera transitions + inertia panning.
- 2-pointer touch pinch-zoom and pointer drag repositioning.

## 4. Lifecycle Integration
- `server/db.ts`: `wipeProfileData` removes all 5 `universe_*` tables for the profile; `exportProfileData` exports `universe: { nodes, edges, antinomies }`.
- `server/aiServices.ts`: `buildProfileMemorySnapshot` injects active, non-disputed, non-archived Universe stars/antinomies **only** when `memory_extraction` granular consent is granted.
