# PHASE 5 — Personal Universe (`ASTROCORTEX`) Readiness

Date: 2026-12-30
Inspected files: `src/components/UniverseView.tsx`, `server/modules/universe.ts`, `server/migrations/universeV1.ts`, `src/utils/astrocortexEngine.ts`.

## 1. Current Verified Architecture

- **Data model**: `center -> axis -> star -> entry` stored in `universe_nodes` and `universe_edges` (encrypted `payload_enc`, `archived` soft-delete flag, optimistic `version`, `privacy_scope`, `verification_status`).
- **Implemented view modes (`UniverseSubMode`)**:
  - `space` (default interactive 2D `UniverseCanvas` / `OrbitalCoreCanvas` / `OrbitalRingsGalaxyCanvas` + optional lazy-loaded `Universe3DCanvas` via Three.js)
  - `constellations` (`PersonalityConstellationsView`)
  - `proposals` (reviewable AI/system proposals before adding to Universe)
  - `accessibleListMode` (keyboard/list fallback for accessibility and large sets; windowed at `listWindowLimit = 200`)
- **Integrity & CRUD**:
  - Create/edit/archive/hard-delete/restore all verified end-to-end.
  - Hard-delete atomically nulls `universe_antinomies.pole_a_node_id`/`pole_b_node_id` (PR #15).
  - Restore only un-archives edges whose **both** endpoints have `archived = 0` (PR #15).
  - Offline enqueue rejects stale versions and deleted/cross-user targets with `409 conflict` (Phase 4).
- **Scale verified (Phase 4)**:
  - 2,000 nodes + 10,000 edges served in **58 ms** (996 KB JSON) via `idx_unodes_profile_archived` and `idx_uedges_profile`.
  - Search (`GET /api/universe/search?q=...`) completed in **13 ms**.
  - Client `loadGraph()` requests `limit=1500` with progressive `graphOffset` / `graphTruncated` pagination.

## 2. Specific Gaps Identified (No Speculative Rewrites Done)

| Item | Severity | Finding | Recommended Action |
| --- | --- | --- | --- |
| Unwired UI filter hooks | P2 | `UniverseView.tsx:104-105` declares `const [searchQuery] = useState('')` and `const [includeArchived] = useState(false)` with no setters wired in the UI | Wire search box + archived toggle in a post-RC UX pass so users can filter & restore archived stars without leaving Universe |
| Large-graph payload (>2k nodes) | P2 | `GET /api/universe/graph` returns ~1 MB JSON for 2k/10k | Keep `limit=1500` pagination; consider viewport/cluster LOD only if real users exceed ~3k nodes |
| Real-device WebGL thermals | P1 (device verification) | Headless Chrome passed, but real low-end Android / iPhone GPU frame-rate & battery impact are **NOT VERIFIED** | Execute `PHASE_5_REAL_DEVICE_TEST_PLAN.md` Section 3 |

## 3. Assessment of Proposed Future Modes

Do **NOT** implement before RC launch — evaluate after real-user feedback:
- **Galaxy / Orbital**: Already exists (`OrbitalRingsGalaxyCanvas`, `Universe3DCanvas`).
- **Memory Constellations**: Already exists (`PersonalityConstellationsView`).
- **Personal Knowledge Graph**: Core graph (`universe_nodes` + `universe_edges` + `astrocortexEngine.ts` local neighborhood index) already exists.
- **Tree**: Partially covered by `SoloLivingTree` visual palette/axis hierarchy; standalone interactive tree layout would be a new feature post-RC.
- **Map / Timeline**: Life timeline already exists in `LifeView.tsx`; integrating time-scrubber filtering directly into `UniverseView` is a sensible post-RC enhancement.
