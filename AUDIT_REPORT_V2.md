# AUDIT_REPORT_V2.md — DEEP PROFILE 2.0 / ANDROMEDA
Date: 2026-12-26

## 1. Executive Summary
Second full end-to-end audit comparing the live application (`http://127.0.0.1:5173/`) against the **DEEP PROFILE 2.0 Master Project Context (TZ)**, the **3D WebGL visual spec (v1–v5)**, and **engineering/reliability standards**.

- **TypeScript (`npx tsc --noEmit`):** Exit `0` (clean).
- **Production build (`npx vite build`):** Exit `0`, **2.13s**, chunk-split via `manualChunks`:
  - `main`: `440.43 kB` (`133.65 kB` gzip)
  - `react-vendor`: `223.22 kB` (`69.24 kB` gzip)
  - `three-vendor`: `588.09 kB` (`146.62 kB` gzip)
  - Lazy workspace routes: `13–104 kB`
- **Automated test suite (`npm test`):** **51 / 51 PASS** (resolved 2 real failures during this pass: `astrocortex_webgl_stress.test.mjs`, `goal_hardening.test.mjs`, plus Windows `EPERM` WAL cleanup retry in `duo_realworld_e2e.test.mjs`).
- **Runtime health (Desktop `1440×900` + Mobile `390×844`):** `0` console errors, `0` failed HTTP requests, `0` horizontal overflow (`390/390`).

## 2. TZ Alignment Matrix (DEEP PROFILE 2.0)

| TZ Requirement | Status | Evidence / Implementation |
|---|---|---|
| Core formula `PERSON × SITUATION × STATE × TIME` | Complete | Interactive 19,749-pt 3D volumetric human hologram (`BodyView3D.ts`) with 4 distinct visual layers (`person`, `situation`, `state`, `time`), zero leg hoops, balanced HDR bloom. |
| 18 SOLO domains ("not 18 static questionnaires") | Complete | New interactive `#domains` section in `WelcomeSiteView.tsx` showcasing all 18 Russian domains + single calm explanation bar; full backend/workspace universe preserved. |
| Cautious hypothesis flow (`Observation → Interpretation → User Check → Optional Action`) | Complete | Added 4-step pipeline (`Замечаем → Предполагаем → Проверяем с тобой → Маленький шаг`) below `#domains` + honored across insights copy. |
| Three clear spaces (`SOLO`, `DUO`, `CARE`) + internal `BRIDGE` | Complete | All 3 powered by live HDR Three.js WebGL showcases (`SpaceShowcase3D.ts` / `SpaceShowcaseCanvas.tsx`): 3D World Tree, Twin 4-arm Spiral Galaxies, and interactive Privacy Bridge Vault. |
| Adaptive Disclosure (5 levels) | Complete | Interactive `УР. 0` (`Полная приватность`) → `УР. 4` (`Общая история`) control inside `CARE` mode physically driving the 12-blade 3D iris gate aperture and selective packet pass-through fraction (`0% → 22% → 48% → 78% → 100%`). |
| Private Companion vs Shared Companion + Duo safety | Complete | Preserved in `RelationshipsView.tsx` & `DuoV1WorkspacePanel.tsx`; verified with 2-user isolated browser E2E (`duo_realworld_e2e.test.mjs`). |
| Plain Russian copy, zero developer jargon | Complete | Cleaned `/v1`, `Idempotency-Key`, `Outbox`, `EXIF`, `SHA-256`, `AES-256-GCM`, `CARE_MINORS_ENABLED`, and `ADR-017` from `DuoV1WorkspacePanel.tsx`, `MemoryView.tsx`, `ConstellationMap.tsx`, `UniverseView.tsx`, `VoiceView.tsx`, and `RelationshipsView.tsx`. Automated scan returned `SETTINGS_DEV_JARGON: false` and `WS_DUO_DEV_JARGON: false`. |
| Unauthenticated Welcome + step-by-step Onboarding | Complete | `WelcomeSiteView.tsx` greets new visitors; `AndromedaOnboarding.tsx` walks 7 steps and `Создать себя` lands on crisp 3D WebGL galaxy (`preferredShape: 'rings'`), zero `EditionSwitcher` overlap (`EDITION_SWITCHER_IN_WORKSPACE: false`). |
| Minors CARE isolation | Preserved | `CARE_MINORS_ENABLED=false` remains strictly enforced on server and UI options remain disabled with plain-Russian explanation. |

## 3. 3D WebGL Quality & Technical Upgrades Completed in Pass 2
1. **Hero Engine (`src/webgl/CoreEngine.ts`, `src/webgl/MorphSystem.ts`):**
   - `9,600` live GPU particles across all 4 scenes (`01` Rings, `02` Plexus Web, `03` Vortex, `04` Tree).
   - Fixed `Сфера и кольца` initial frame-1 luminance (`haloGoal = 0.62`).
   - Added real `onContextLostChange` recovery hook + visible monochrome WebGL recovery banner inside `ObsidianHeroCanvas.tsx` (verified by `astrocortex_webgl_stress.test.mjs`).
2. **Human Hologram (`src/webgl/BodyView3D.ts`):**
   - ~19,749 volumetric micro-particles, custom Fresnel silhouette shader, softened head/shoulder balance, 3-axis armillary rings, 4 harmonic ribbons, 3,600-pt astrolabe terrain wave.
3. **Space Showcases (`src/webgl/SpaceShowcase3D.ts`, `src/components/SpaceShowcaseCanvas.tsx`):**
   - `solo`: 8-level luminous 3D World Tree with delicate pinpoint star buttons (no dark bubble clutter, expands on hover/click).
   - `duo`: Twin tilted 4-arm 3D spiral galaxies (~11,000 stars) with 5-strand tidal bridge & 28 animated light pulses.
   - `care`: Live 5-level Adaptive Disclosure 3D iris gate + responsive top header wrapping + automatic portrait-mobile camera distance scaling so all 3 chambers stay uncropped on `390×844` screens.
4. **Code Splitting & Build (`vite.config.ts`):**
   - Added `manualChunks` splitting `three-vendor`, `react-vendor`, and `@fontsource` fonts; build runs in `2.13s`.
5. **Tests Fixed (`tests/goal_hardening.test.mjs`, `tests/duo_realworld_e2e.test.mjs`):**
   - Updated stale hardcoded `schemaVersion` expectation to match current migrated DB (`auth_session_hashing_v1`).
   - Added retry + safe `try/catch` for Windows SQLite WAL handle cleanup in `duo_realworld_e2e.test.mjs`.

## 4. Verification Screenshots (Latest Pass)
- `scratch/verify_v7/01_hero_frame1_bright.png` — Bright frame-1 `Сфера и кольца` (9,600 nodes).
- `scratch/verify_v7/02_domains_18.png` — Interactive 18 domains + 4-step insight chain.
- `scratch/verify_v7/03_care_lvl0.png`, `04_care_lvl2.png`, `05_care_lvl4.png` — Progressive 3D iris gate opening from level `0` to `4`.
- `scratch/verify_v7/06_mobile_domains.png`, `07_mobile_care.png` — Mobile `390×844`, `0` horizontal overflow.
- `scratch/verify_v7/08_settings_clean.png` — Clean jargon-free Russian settings view.
- `scratch/verify_v6/09_solo_pinpoints_final.png` — Crisp pinpoint stars on 3D World Tree.

## 5. Remaining Future Opportunities (Optional)
- In `UniverseView.tsx`, returning users who previously saved `dp:universe-shape` in `localStorage` keep their chosen view (`2D` / `3D` / `rings`); new users automatically start in `rings` 3D WebGL.
- Further deep product expansion beyond the welcome/workspace shells (e.g., interactive live knowledge-graph hypothesis verifier UI and specialist `CARE` portal session templates) can be added incrementally on top of the verified backend APIs.
- Keep `AUDIT_REPORT_V2.md`, `HANDOFF_STATE.md`, `ROADMAP*.md`, and `AGENTS.md` untracked/uncommitted per repo safety rules.
