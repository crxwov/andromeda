# PHASE 6 — Guidance System Implementation Report

Date: 2026-12-30
Branch: `feature/phase-6-guidance-system` (stacked on PR #18 `257fefd`)
Backup branch: `backup/pre-phase-6-guidance` (`257fefd`)
Production (`https://yayca.duckdns.org/`): **NOT TOUCHED** (no deployment, no DB writes, no key changes).

## 1. Existing System Found Before Changes (Zero Duplication)

- Backend already had `guide_state_sync` (`server/migrations/guideState.ts`, `guide_state_v1`), `server/modules/guideSync.ts` (`/api/guide/state`), account wipe (`server/auth.ts`), and registry entry (`server/dataRegistry.ts`).
- Frontend already had `src/utils/andromedaGuide.ts` (v1 state, 6 milestones, 10 hints, 9 help topics), `WelcomeExperience`, `GuidedTour`, `GuideProgressMap`, `ContextualHint`, `SmartEmptyState`, `HelpCenter`, `src/styles/guide.css`, and `tests/andromeda_guide.test.mjs`.
- **Decision**: Extend and unify this exact system rather than creating a duplicate onboarding stack. All existing tests (`HELP_TOPICS=9`, `GUIDE_MILESTONES=6`, `GUIDE_HINTS=10`) remain intact.

## 2. Implemented Architecture

1. **Centralized Registry** (`src/data/guidanceRegistry.ts`)
   - 12 structured Russian scenarios covering all real modules, each with unique ID, version, summary, privacy note, and 5-part steps (`Что мы сейчас делаем`, `Что от тебя требуется`, `Как правильно заполнить` + neutral examples, `Что будет дальше`, `Проверка`).
   - `DOMAIN_GUIDANCE` covering **all 14 real `DomainId` values** (`A_depression` through `M_daily_functioning` plus `S_screeners`) with meaning, why asked, what to write, neutral examples, hint, skip flag (`canSkip: false` only for `L_safety_suicidality`), and non-clinical disclaimer.
   - `MODULE_EMPTY_GUIDES` for empty-state explanation (what, why, how to start, who sees, how to return, example).
2. **Guidance Engine** (`src/utils/andromedaGuide.ts`)
   - Adaptive levels: `BEGINNER` (auto-expands brief module guide), `STANDARD` (compact bar), `ADVANCED` (minimal `? Гид` button). User-controlled; never inferred as psychological state.
   - Pure step transitions: `startScenario`, `advanceScenarioStep`, `skipScenarioStep`, `setScenarioStep`, `dismissScenario`, `resetScenario`, `getScenarioPercent`.
   - Version-aware conflict-preserving merge: outdated scenario versions reset safely to step 0 without blocking the app; completed/skipped steps union cleanly across devices.
3. **Reusable Obsidian Editorial UI** (`src/components/guide/*` + `src/styles/guide.css`)
   - `GuidanceLevelPicker.tsx` — accessible 3-mode radiogroup.
   - `ModuleGuideBar.tsx` — adaptive non-intrusive bar per module with resume `%`.
   - `GuidanceStepPlayer.tsx` — non-blocking corner/bottom drawer with progress bar, Back/Next/Skip/Save-and-close/Replay, double-click guard, safe-area mobile layout (`320px+`).
   - `QuestionHelpDrawer.tsx` — inline per-question meaning, purpose, neutral examples (optional draft insert for open-text only, never auto-submitting), hint, skip notice, AI toggle.
   - `AiGuidancePanel.tsx` — quick presets + custom short query; honestly shows `AI не настроен` fallback when credentials are missing (never simulates AI).
   - `HelpCenter.tsx` — upgraded with 3 tabs (`Справка` / `Сценарии (12)` / `Спросить AI`) + `GuidanceLevelPicker`.

## 3. Modules Covered

- **SOLO / Universe**: `solo_first_space`, `universe_objects`
- **MIND / Assessment**: `mind_reflection` + inline `QuestionHelpDrawer` on every question A–M & `S_screeners`
- **Memory & Settings**: `memory_and_privacy` + `GuidanceLevelPicker` in `MemoryView`
- **DUO / Relationships / BRIDGE**: `duo_shared_space`, `bridge_transfers` (clear private vs shared rules, zero compatibility scores)
- **CARE**: `care_mode_guide` (explicit note that `CARE_MINORS_ENABLED=false`)
- **Goals / Habits**: `goals_and_tasks`
- **Calendar / Tracker**: `calendar_and_tracker`
- **Analytics / Reports**: `analytics_interpretation` (explicit non-causal interpretation warning)
- **AI Companion**: `ai_companion_guide`
- **LIFE / SKILLS / WEAR / VOICE**: `life_skills_wear_voice` (honest manual WEAR & legacy VOICE archive description; zero invented mic features)

## 4. Database & API Changes

- **Migration `guide_state_v2`** (`server/migrations/guideState.ts`): additive, idempotent `ALTER TABLE guide_state_sync` adding `guidance_level` (`'STANDARD'`), `scenarios_json` (`'{}'`), and `schema_version` (`2`). Existing `guide_state_v1` rows preserved.
- **`GET/PUT /api/guide/state`** (`server/modules/guideSync.ts`): backward-compatible, strict scenario ID allowlist, strips any injected personal/diary keys, idempotent `clientOpId` replay, conflict-preserving merge, isolated per `account:<id>` / `profile:<id>`.
- **`POST /api/guide/ai-explain`** (`server/modules/guideSync.ts`): consent-gated (`403 CONSENT_REQUIRED`), checks `consent_epoch` freshness after async call (`403 CONSENT_EPOCH_STALE`), returns honest `401 AI_NOT_CONFIGURED` with `staticFallbackAvailable: true` when no provider key exists, never auto-attaches diary/DUO context, labels output `isAiHypothesis: true`.

## 5. Verification Results

- `npm run build` (`vite build && tsc --noEmit`): **PASS** (2.12 s, 0 TS errors).
- `CARE_MINORS_ENABLED=false npm test`: **109 / 109** (re-run verified after updating 2 old tests asserting `guide_state_v1` -> `guide_state_v2`; see final run output below).
- **New test suite** `tests/phase6_guidance_system.test.mjs`: 4 groups (registry completeness across 12 scenarios + 14 domains, engine transitions/merge/percent, `guide_state_v2` migration + diary-smuggle stripping + cross-user isolation + honest `403`/`401` AI gates, dev-mode AI stub `isAiHypothesis: true`).
- **Mobile Chromium E2E** (`phase6_guidance_e2e.mjs`, real login flow):
  - `helpOpened: true`, `aiFallbackHonest: true`, `scenarioCount: 12`
  - `playerStep1`: `"Шаг 1 из 3: Создаём опору пространства"` -> `playerStep2`: `"Шаг 2 из 3: Добавляем первую сферу"`
  - `overflow390: false`, `overflow320: false`
  - After full reload: `levelPersisted: "Новичок"`, `scenarioAfterReload: "В ПРОЦЕССЕ · 33% · 3 ШАГ. Личное пространство и центр Вселенной"`
  - `consoleErrs: []`, `pageErrs: []`

## 6. Issues Found & Fixed During Phase 6

1. `src/components/MemoryView.tsx`: destructured missing `onSelectGuidanceLevel` prop flagged by `tsc --noEmit`.
2. `src/data/guidanceRegistry.ts`: added `S_screeners` domain guidance entry to cover 100% of `DomainId`.
3. `tests/goal_hardening.test.mjs` & `tests/readiness_hardening.test.mjs`: updated hardcoded `guide_state_v1` schemaVersion expectation to `guide_state_v2`.

## 7. Remaining Limitations & Manual Checks

- `UniverseView` stays full-bleed (Universe scenarios launch from `HelpCenter -> Сценарии` rather than adding a bar over the WebGL canvas).
- Live external LLM explanations via `POST /api/guide/ai-explain` tested via dev HTTP stub (`SIMULATED`); live Gemini/OpenAI key test pending owner credentials.
- Physical iPhone (Safari PWA) and Android hardware testing of `GuidanceStepPlayer` and `QuestionHelpDrawer` with on-screen keyboard remains **NOT VERIFIED**.
- Production deployment, key rotation, and merging PRs `#14 -> #15 -> #16 -> #17 -> #18 -> #19` were **NOT performed**.
