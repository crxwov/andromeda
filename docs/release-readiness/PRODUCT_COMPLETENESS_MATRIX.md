# Product Completeness Matrix

| Module | UI Location | Backend | Real DB | Loading/Empty/Error | Mobile | Tests | Status |
|---|---|---|---|---|---|---|---|
| Landing / Hero | Default entry | N/A | Static + WebGL | N/A | Yes | E2E | VERIFIED |
| Auth / Setup / Invites | `AuthGate`, `OwnerAccessPanel` | `/api/auth/*` | `auth_*` | Yes | Yes | Unit + API + E2E | VERIFIED |
| SOLO Universe & Life Rings | Header `Вселенная` | `/api/universe/*` | `universe_*` | Yes | Yes (`320×568` fixed) | Unit + 2-tab E2E | VERIFIED |
| AI Assistant | Header `Диалог` | `/api/conversations/*`, `/api/report/*` | Encrypted | Honest unconfigured banner | Yes | API + screenshot | PARTIALLY VERIFIED (no live LLM key in CI) |
| Insights | Header `Идеи` | `/api/insights/*` | Yes | Empty state | Yes | API | VERIFIED |
| Habits & Cravings | Header `Привычки` | `/api/habits/*` | Yes | Yes | Yes | API + safety | VERIFIED |
| Tracker / Calendar / Goals | `Ещё` menu | `/api/*` | Yes | Yes | Yes | API + E2E | VERIFIED |
| Assessment / Analytics | `Ещё` menu | `/api/assessments/*` | Yes | `SmartEmptyState` | Yes | Unit + API | VERIFIED |
| DUO (v1 + v2 initiatives) | Space switch `Для двоих` | `/v1/pairs*`, `/v2/duo/*` | `v1_*`, `v2_duo_*` | Yes | Yes | 2-account API + E2E | VERIFIED |
| CARE (adult only) | Care profile mode | `/api/care/*`, `/v2/care/*` | `v2_care_*` | Yes | Yes | RBAC + minors `403` | PARTIALLY VERIFIED (minors off; clinical review pending) |
| Settings / Memory / Bridge 2.0 | Header `Настройки` / `Профиль` | `/api/profile*`, `/v2/bridge/*` | Yes | Yes | Yes | API + E2E | VERIFIED |
| ANDROMEDA GUIDE | `Гид` button + onboarding | `/api/guide/state` | `guide_state_sync` | Yes | Yes | Unit + E2E | VERIFIED |
| Digital Twin (17 models) | `?tab=ecosystem` | `/v2/twin/*` | `dt_*` | ConfirmDelete + errors added | Yes | API | PARTIALLY VERIFIED (unlinked in nav) |
| Time Machine / What-If / Anticipation | `?tab=ecosystem` | `/v2/time`, `/v2/scenarios`, `/v2/anticipations` | `v2_scenarios`, `v2_anticipations` | ConfirmDelete + errors added | Yes | API | PARTIALLY VERIFIED (unlinked in nav) |
| Dreams / Self Lab / Life Sim / Narrative | `?tab=ecosystem` | `/v2/dreams`, `/v2/experiments`, `/v2/simulations`, `/v2/narratives` | Yes | ConfirmDelete + errors added | Yes | API | PARTIALLY VERIFIED (unlinked in nav) |
| Creative / Research / Social | `?tab=ecosystem` | `/v2/creative`, `/v2/research`, `/v2/social` | Yes | ConfirmDelete + errors added | Yes | API | PARTIALLY VERIFIED (unlinked in nav) |
| Deep Agent L0–L5 / Knowledge / Memory 2.0 / Extensions / Offline / Adaptive UI | `?tab=ecosystem` | `/v2/agent`, `/v2/knowledge`, `/v2/memory`, `/v2/extensions`, `/v2/offline`, `/v2/ui-prefs` | Yes | ConfirmDelete + errors + empty states | Yes | API + E2E | PARTIALLY VERIFIED (unlinked in nav; no background SW sync) |
| Legacy tabs (`mind`, `studio`, `voice`, `life`, `skills`, `wear`, `analyzing`) | `?tab=<name>` only | `/api/mind`, `/api/assessment-studio`, `/api/voice`, `/api/life`, `/api/skills`, `/api/wear` | Yes | Mixed | NOT VERIFIED individually | API tests | PARTIALLY VERIFIED (0 Header links) |
| FCM Push Notifications | Native mobile | `pushService.ts` | Partial | Needs `google-services.json` | NOT VERIFIED | Static only | BLOCKED (external config) |

## Navigation Architecture ADR (Summary)
Do **not** stuff `EcosystemHubView` and 6 legacy tabs directly into the top header (would break calm editorial density). Recommended pre-release decision: add a single grouped `Лаборатория` / `Экосистема` entry inside the existing `Ещё` menu (and Profile drawer) pointing to `EcosystemHubView`, and explicitly decide whether `mind`/`studio`/`voice`/`life`/`skills`/`wear` remain internal power-user routes or retire after data migration.
