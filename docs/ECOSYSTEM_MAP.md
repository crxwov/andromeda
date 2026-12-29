# ANDROMEDA — Ecosystem Map (Verified State)

> Living architectural map of the verified repository state on `feature/total-ecosystem-overhaul` (stacked on `feat/android-v1` → `feat/andromeda-guide` → `main` `89aec7b`). Production (`yayca.duckdns.org`) has **not** been updated.

## 1. Core Stack & Health Metrics
- **Frontend:** React 19, TypeScript 5.7, Vite 6.0, Three.js 0.188 WebGL (`LifeRings3D`, `ObsidianHeroCanvas`, `Universe3DCanvas`, `SpaceShowcase3D`).
- **Backend:** Express 4, SQLite (`node:sqlite`, `WAL`, `synchronous=NORMAL`, `busy_timeout=5000`, `foreign_keys=ON`), AES-256-GCM encrypted payload columns, `startupGuard.ts`.
- **Android Client:** Hardened Capacitor 9.2.1 (`AndromedaSecurePlugin.java`, Android Keystore AES-256-GCM, `FLAG_SECURE`, HTTPS-only `network_security_config`, `allowBackup=false`, ProGuard `-keep`, CI APK build).
- **Supply Chain & Hygiene (2026-12-29):**
  - `npm audit --omit=dev`: **0 vulnerabilities**.
  - Explicit `any` casts across `src/` & `server/`: **2**.
  - `innerHTML` / `dangerouslySetInnerHTML` / `eval` sinks across `src/`: **0** (last sink in `LifeRings3D.ts` replaced with safe DOM APIs).

## 2. Subsystems & Real Status
| Subsystem | Primary Files | Server API | Status |
|---|---|---|---|
| Auth, Sessions, Invites, Bind Consents | `AuthGate.tsx`, `OwnerAccessPanel.tsx`, `server/auth.ts` | `/api/auth/*`, `/v1/auth/otp` | Verified (`scrypt`, `timingSafeEqual`, fail-closed empty DB without setup token) |
| Personal Universe (SOLO) & Life Rings | `UniverseView.tsx`, `LifeRingsOverlay.tsx`, `lifeRingsSync.ts`, `LifeRings3D.ts` | `/api/universe/*`, `/v1/graph/*` | Verified; cross-device hydration from `/api/universe/graph` + `ConfirmDeleteButton` |
| Studio 3D Inspector | `StudioHudInspector.tsx`, `src/webgl/hudStore.ts` | Local prefs | Simplified default (presets + 2 sliders) + collapsible Advanced mode |
| ANDROMEDA GUIDE | `src/utils/andromedaGuide.ts`, `src/components/guide/*` | Local (`dp:guide:v1:*`) | Verified (`52/52` Chromium E2E, all 10 hints, focus trap, per-account isolation, cross-tab sync) |
| Tracker, Calendar, Analytics, Goals | `TrackerView.tsx`, `CalendarView.tsx`, `AnalyticsView.tsx`, `GoalsView.tsx` | `/api/checkins`, `/api/calendar`, `/api/goals`, `/api/reports` | `Tracker` promoted into Header `Ещё` menu; `SmartEmptyState` in Analytics/Tracker |
| AI Companion | `AssistantView.tsx`, `server/aiOrchestrator.ts`, `server/aiServices.ts` | `/api/assistant/*`, `/api/report/analyze` | Honest `AI_NOT_CONFIGURED`, explicit consent gate, SSE |
| DUO & BRIDGE | `RelationshipsView.tsx`, `DuoV1WorkspacePanel.tsx`, `server/modules/duoCareBridgeV2.ts` | `/api/relationships`, `/api/bridge`, `/v2/duo`, `/v2/bridge` | Romance + Friendship unlocked; `consentEpoch` enforced on preview/approve/execute |
| CARE (Minors) | `CareModeView.tsx`, `server/modules/careEnhanced.ts` | `/api/care`, `/v2/care` | Strictly gated behind `CARE_MINORS_ENABLED=false` |
| Android Security & CI | `android/`, `secureTokenVault.ts`, `androidDemoEnv.ts`, `.github/workflows/android-build.yml` | Strict CORS (`https://localhost`) | Real Debug APK verified in GitHub Actions (`7.28 MB`) |
| Deferred V2 Tools (`time`, `scenarios`, `simulations`, `creative`, `research`, `social`, `agent`, `extensions`, `voice`) | `server/modules/*`, legacy views | `/v2/*` | Exist on server; kept out of core mobile V1 nav (Voice intentionally disabled) |

## 3. Known Gaps (Honest)
- Cross-device server sync for `ANDROMEDA GUIDE` progress (requires additive migration or dedicated prefs store; currently `localStorage` + cross-tab `storage`).
- Multi-device 3-way conflict resolution UI for Life Ring notes (current merge preserves richer local copy without silent data loss).
- Physical iOS Safari and Android hardware testing (`NOT VERIFIED` on this Windows host).
- Production server (`yayca.duckdns.org`) update pending owner/friend manual rollout (`docs/FOR_FRIEND.md`).
