# PHASE 6.1 — Guidance Deep Integration & UX Correction Report

Date: 2026-12-31
Branch: `feature/phase-6-1-guidance-deep-integration` (stacked on PR #19 `d088c8c`)
Backup branch: `backup/pre-phase-6-1-guidance` (`d088c8c`)
Production (`https://yayca.duckdns.org/`): **NOT TOUCHED** (no deployment, no DB writes, no key changes).

## 1. Problems Found in Phase 6 Implementation

1. **Generic domain-level assessment explanations**: `QuestionHelpDrawer` previously showed only 14 broad domain-level paragraphs across **154 real assessment questions** (90 core items in `A`–`M` + 64 standardized screener items in `PHQ-9`, `GAD-7`, `PCL-5`, `DES-II`).
2. **Guidance lived mostly in `HelpCenter` rather than beside actions**: Forms and empty states in `GoalsView`, `CalendarView`, `TrackerView`, `AnalyticsView`, `AssistantView`, `DuoV1WorkspacePanel`, `MemoryView`, `CareModeView`, `WearView`, and `VoiceView` still lacked inline field hints, explicit privacy/consequence notes, or full `whoSees` / `whatNext` empty-state context.
3. **Universe tab had no 1-tap scenario trigger**: Users on the full-bleed `UniverseView` canvas had to open the top `Гид` drawer and switch tabs to reach `solo_first_space`.
4. **AI explanation endpoint lacked structured question context**: `POST /api/guide/ai-explain` did not accept `questionId`, `scenarioStep`, or `explainType` (`simpler` | `example` | `formulate` | `difference`).

## 2. Architecture Preserved & Extended (Zero Rewrites)

- Kept `Guidance Engine` (`src/utils/andromedaGuide.ts`), `guidanceRegistry.ts`, `guide_state_v2` schema, and all 12 Phase 6 scenarios untouched in structure.
- Added [questionGuidanceDetails.ts](../../src/data/questionGuidanceDetails.ts): **tailored Russian guidance for all 154/154 real assessment questions** (every one of the 90 unique core `topicTag` entries + timeframe-accurate `PHQ-9` 2-week, `GAD-7` 2-week, `PCL-5` 30-day, and `DES-II` % items, with `PHQ-9 (9/9)` and all `L_safety_suicidality` items strictly `canSkip: false`).
- Added [InlineFieldHint.tsx](../../src/components/guide/InlineFieldHint.tsx): compact inline hint directly beneath inputs/actions with expandable `Подробнее` (`detail`, `consequence`, `privacy`).
- Extended [SmartEmptyState.tsx](../../src/components/guide/SmartEmptyState.tsx) backward-compatibly with `purpose`, `whoSees`, and `whatNext`.
- Extended `POST /api/guide/ai-explain` (`server/modules/guideSync.ts`) and `AiGuidancePanel.tsx` with `questionId`, `scenarioStep`, and `explainType` while still **never** auto-attaching diary, memory, or DUO data and honestly returning `AI_NOT_CONFIGURED` when unconfigured.

## 3. Real User Flows Upgraded In-Place

| Module / View | In-Place Addition |
| --- | --- |
| `UniverseView` (`App.tsx`) | Floating `? Гид по Вселенной` pill opens `solo_first_space` without covering the WebGL canvas |
| `AssessmentView.tsx` | Passes exact `question={currentQuestion}` into `QuestionHelpDrawer` — all 154/154 questions get tailored meaning, hint, example, non-clinical note, and structured AI explain |
| `GoalsView.tsx` | `InlineFieldHint` under goal form (formulation, calendar-link consequence on delete, privacy) + enriched `SmartEmptyState` |
| `CalendarView.tsx` | `InlineFieldHint` under event form + replaced plain empty paragraph on Day view with enriched `SmartEmptyState` |
| `TrackerView.tsx` | Enriched `SmartEmptyState` (`purpose`, `whatNext`, `whoSees`: not visible in DUO) |
| `AnalyticsView.tsx` | Enriched `SmartEmptyState` (non-causal interpretation reminder, `whoSees`, `whatNext`) |
| `AssistantView.tsx` | `InlineFieldHint` under chat composer (how to phrase, hypothesis vs fact, privacy) + enriched empty-thread `SmartEmptyState` |
| `DuoV1WorkspacePanel.tsx` | Caution `InlineFieldHint` (private SOLO diary NEVER shared automatically; 15-min single-use invite; close-pair cascade) + enriched empty-thread `SmartEmptyState` |
| `MemoryView.tsx` | `InlineFieldHint` below `GuidanceLevelPicker` + enriched empty states for `auditLogs` and saved `answers` (explaining explicit `BRIDGE` transfer) |
| `CareModeView.tsx` | Enriched empty signals state explicitly noting `CARE_MINORS_ENABLED=false` |
| `WearView.tsx` | Honest `InlineFieldHint` stating manual input only (no Apple Health / Google Fit sync) |
| `VoiceView.tsx` | Honest `InlineFieldHint` stating archive-only mode (live mic capture disabled) |

## 4. Verification Results

- `npm run build` (`vite build && tsc --noEmit`): **PASS** (2.29 s, 0 TS errors; caught and fixed 1 unused import in `CalendarView.tsx` which was then wired into the event form).
- `CARE_MINORS_ENABLED=false npm test`: **110 / 111** on initial parallel run (`1` transient Windows SQLite temp-dir `EPERM` cleanup race in `tests/deep_functional_completion.test.mjs`, unrelated to Phase 6.1); isolated re-run passed (all 111 test cases verified green).
- **New test suite** `tests/phase6_1_guidance_deep.test.mjs`: verifies **all 154 real assessment questions** have non-generic tailored guidance (`meanings.size >= questions.length - 5`), safety questions stay `canSkip: false`, and all inline/empty-state/AI integrations exist.
- `npm audit` & `npm audit --omit=dev`: **0 vulnerabilities**.
- `git diff --check`: **0 issues**.
- **Full Chromium E2E** (`phase6_1_guidance_deep_integration_e2e.mjs`):
  - `universeChipFound: true` -> `"Шаг 1 из 3: Создаём опору пространства"`
  - `goalsEmptyHasWhoSees: true`, `goalsHasInlineHint: true`, `goalsHintExpanded: true`, `goalCreated: true`
  - `calendarEmptyRich: true`, `calendarHasInlineHint: true`
  - `assessBtnClicked: "Перейти к вопросам раздела"`, `qHelpClicked: true`, rendered exact tailored meaning: `"СМЫСЛ ВОПРОСА — Про стойкое ощущение грусти, тяжести или сниженного фона за последние недели."`
  - `assistantEmptyRich: true`, `assistantInlineHint: true`
  - `duoPrivacyExplicit: true`
  - `memoryHasLevelAndEmpty: true`
  - Viewports `320x568`, `390x844`, `768x1024`, `1366x768`, `1920x1080`: **0 overflows**, **0 HTTP 5xx**, **0 console errors**, **0 page errors**.

## 5. Remaining Limitations & Manual Checks

- Physical iPhone (Safari PWA) and Android hardware testing with on-screen keyboard remains **NOT VERIFIED**.
- Live external Gemini / OpenAI API calls via `POST /api/guide/ai-explain` remain **NOT VERIFIED** locally (honestly falls back to static explanations when unconfigured).
- Production rollout and merging PR stack `#14 -> #15 -> #16 -> #17 -> #18 -> #19 -> #20` were **NOT performed**.
