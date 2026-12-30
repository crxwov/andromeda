# PHASE 7 — First User Experience & Complete User Journey Report

Date: 2026-12-31
Branch: `feature/phase-7-first-user-journey` (stacked on PR #20 `4e981e2`)
Backup branch: `backup/pre-phase-7-fux` (`4e981e2`)
Production (`https://yayca.duckdns.org/`): **NOT TOUCHED** (no deployment, no DB writes, no key changes).

## 1. Executive Summary

Phase 7 upgraded the real new-user and returning-user path directly inside ANDROMEDA's existing `Personal Universe` / monochrome Obsidian architecture — zero rewrites, zero duplicate tutorial engines, zero corporate dashboard clutter, zero fake ratings or compatibility scores.

Key real improvements delivered:
1. **Starting Direction Picker on First Launch** (`src/components/guide/WelcomeExperience.tsx`): new users can now choose directly where to start (`Личная вселенная`, `Записать состояние`, `Психологические опросники`, `AI-помощник`, `Обзор разделов`) instead of being dropped unconditionally into Universe; includes explicit SOLO/DUO privacy and non-medical notice.
2. **Calm Smart First-User Experience Strip** (`src/components/DashboardView.tsx`): surfaces one clear contextual next step (`С чего начать` when empty, `Продолжить · N%` when a Phase 6 scenario is `IN_PROGRESS`, `Незавершённое исследование` when partial answers exist, or quiet `С возвращением` for returning users) — zero obligations, zero fake progress scores.
3. **Profile-Scoped Draft Recovery & Logout Wipe** (`src/utils/draftStore.ts`): saves unsaved form/composer drafts and assessment position (`assessment_domain`, `assessment_qidx`, `assessment_q:<id>`, `assistant_input`, `goal_title`, `goal_desc`) scoped per profile, restoring them across reloads and wiping **all** drafts on logout or `401` session expiry inside `clearPrivateReactState()`.
4. **Reduced Motion & Accessibility** (`src/styles/guide.css`): added `@media (prefers-reduced-motion: reduce)` handling for onboarding/guidance animations and verified `0/45` unlabeled buttons in Chromium.
5. **Windows `EPERM` Test Infrastructure Fix** (`tests/deep_functional_completion.test.mjs`): awaits child `exit` event and uses `fs.rmSync(..., { maxRetries: 6, retryDelay: 150 })`, eliminating the transient SQLite temp-dir unlink race.

## 2. User Journey Table (Before vs After)

| User Journey | Before Changes | After Changes | Verification | Status |
| --- | --- | --- | --- | --- |
| First visit & welcome concept | Clear landing site | Preserved + real screenshot captured | Chrome CDP `01_first_visit_desktop.png` | `VERIFIED` |
| Onboarding & direction choice | Only 2 buttons (`Начать знакомство` / `Сначала самостоятельно`) forcing Universe | 5 optional starting directions + SOLO/DUO & non-medical notice | Chrome CDP `02_onboarding_directions.png` | `VERIFIED` |
| Return / First-Action Dashboard | Generic empty cards with no resume strip | Calm `p7-fux-strip` (`FIRST ACTION` / `CONTINUE` / `RETURN`) driven by real `guideState` & DB counts | Chrome CDP `03_dashboard_first_action.png` | `VERIFIED` |
| Universe empty state & guide access | WebGL canvas only; guide buried in top drawer | Floating `? Гид по Вселенной` pill opens `solo_first_space` cleanly | Chrome CDP `04_universe_empty.png` | `VERIFIED` |
| Assessment question guidance & resume | Position reset to A/0 on reload; open draft lost | Restores `domainId`, `questionIndex`, and unsaved open-text draft; all 154/154 tailored explanations intact | Chrome CDP `05_assessment_question_help.png` + unit test | `VERIFIED` |
| Goals draft recovery & lifecycle | Typed goal title/desc lost on reload | Saved per profile, restored on reload, cleared only on `createGoal` success | Chrome CDP `06_goals_draft_restored.png` (`ALICE_UNSAVED_DRAFT`) | `VERIFIED` |
| Calendar & Analytics | Enriched empty states (Phase 6.1) | Verified live screenshots (`07_calendar.png`, `08_analytics.png`) | Chrome CDP | `VERIFIED` |
| Assistant draft & honest fallback | Unsent prompt lost on reload | Persisted per profile (`assistant_input`); unconfigured banner honestly says AI is not connected | Chrome CDP `09_assistant.png` + Phase 4/6 stubs | `VERIFIED` (fallback), `SIMULATED` (AI stub) |
| Help Center & 12 scenarios | Upgraded in Phase 6 | Visually verified monochrome drawer (`Справка` / `Сценарии (12)` / `Спросить AI`) | Chrome CDP `10_help_center_scenarios.png` | `VERIFIED` |
| Logout & cross-profile draft wipe | Active profile key cleared | `clearAllProfileDrafts()` wipes all local drafts on logout/`401` | Unit test + E2E `draftWipedOnLogout: true` | `VERIFIED` |
| Return session | Forced through Welcome again | Clean re-entry (`11_return_session.png`) with persisted server guide progress | Chrome CDP | `VERIFIED` |
| DUO privacy & isolation | Verified in Phase 4 (`18/18 IDOR`) | Unchanged & confirmed zero regression (`113/113`) | `tests/phase4_real_world_simulation.test.mjs` | `VERIFIED` |
| Mobile 7-viewport sweep | 5–8 viewports checked in earlier phases | 7 viewports (`320x568`, `360x800`, `390x844`, `412x915`, `768x1024`, `1366x768`, `1920x1080`) | `overflowCount: 0`, `12_mobile_390x844.png` | `VERIFIED` |
| Accessibility spot check | Partial | `0` unlabeled buttons out of `45`, `focus-visible`, `prefers-reduced-motion` | Chrome CDP + static test | `VERIFIED` |
| Live external AI / Push / Telegram / SMTP | No credentials locally | Honestly gated; SMTP transport `NOT_IMPLEMENTED` | Read-only config audit | `NOT TESTED` |
| Physical iPhone / Android hardware | No devices locally | Checklist ready in `PHASE_5_REAL_DEVICE_TEST_PLAN.md` | Not available locally | `NOT TESTED` |

## 3. Changed Files

- `src/utils/draftStore.ts` (new)
- `src/components/guide/WelcomeExperience.tsx`
- `src/components/DashboardView.tsx`
- `src/components/AssessmentView.tsx`
- `src/components/AssistantView.tsx`
- `src/components/GoalsView.tsx`
- `src/App.tsx`
- `src/styles/guide.css`
- `tests/deep_functional_completion.test.mjs` (Windows `EPERM` cleanup fix)
- `tests/phase7_first_user_journey.test.mjs` (new)
- `docs/phase7/PHASE_7_FIRST_USER_EXPERIENCE_REPORT.md` (this report)

## 4. Verification Results

- `npm run build` (`vite build && tsc --noEmit`): **PASS** (2.32 s, 0 TS errors).
- `CARE_MINORS_ENABLED=false npm test`: **113 / 113 PASS** (`fail 0`, `skipped 0`, 46.4 s — including Phase 6, Phase 6.1, Phase 7, and fixed Phase 2 Windows cleanup).
- `npm audit`: **0 vulnerabilities**.
- `npm audit --omit=dev`: **0 vulnerabilities**.
- `git diff --check`: **0 issues**.
- **Full Chromium `FIRST_USER_JOURNEY` E2E**:
  - `landedDashboardFux: true`, `universeOk: true`, `assessmentOk: true`, `goalDraftRestored: true`, `draftWipedOnLogout: true`
  - `a11yCheck`: `unlabeledButtons: 0 / 45`
  - `overflowCount: 0 / 7` (`320x568` .. `1920x1080`)
  - `shotsCount: 12` (stored locally in conversation artifacts directory `phase7-shots/` so Git stays clean)
  - 3-round navigation stability cycle (`dashboard` -> `goals` -> `calendar` via full `Page.navigate`): `heapMB: 10.63 -> 12.19` (`+1.56 MB`), `listeners: 1891 -> 2622`, `http5xx: []`, `consoleErrs: []`, `pageErrs: []`.
  - Note on `onboardingVisible: false` flag in E2E script: purely a case-sensitive check against CSS `text-transform: uppercase` (`С ЧЕГО ХОЧЕШЬ НАЧАТЬ?`) — visually confirmed clearly rendered in `02_onboarding_directions.png`.

## 5. Honest UX & Technical Observations (Logged for Future Polish)

1. **P2 — Dual first-visit banner on Calendar**: Visually caught in `12_mobile_390x844.png`: on first visit to `CalendarView`, both `ModuleGuideBar` (`КАК ПОЛЬЗОВАТЬСЯ РАЗДЕЛОМ`) and legacy `ContextualHint` (`КАЛЕНДАРЬ / Записи в контексте времени`) appear on the same screen. Both are dismissible, but consolidating legacy `ContextualHint` into `ModuleGuideBar` will make first visit even calmer.
2. **P2 — Boot API fan-out on full page reload**: 9 full `Page.navigate` reloads + initial auth flow emitted `693` `/api/`/`/v1/`/`/v2/` requests (expected per-reload parallel hydration across modules, zero 5xx). Client-side SPA tab switching avoids full reloads; a single `/api/bootstrap` endpoint could reduce cold-load requests post-RC.
3. **P2 — `UniverseView` search/archived UI hooks**: Unwired `searchQuery` / `includeArchived` noted in Phase 5 remain backlog.

## 6. Screenshot References (Local Artifact Directory)

Stored outside Git under `phase7-shots/` to avoid bloating the repository:
`01_first_visit_desktop.png`, `02_onboarding_directions.png`, `03_dashboard_first_action.png`, `04_universe_empty.png`, `05_assessment_question_help.png`, `06_goals_draft_restored.png`, `07_calendar.png`, `08_analytics.png`, `09_assistant.png`, `10_help_center_scenarios.png`, `11_return_session.png`, `12_mobile_390x844.png`.

## 7. Remaining Limitations & Production Confirmation

- Production (`https://yayca.duckdns.org/`) was **NOT touched**; PRs `#14`–`#21` were **NOT merged**.
- Live external LLM, Web Push/FCM, Telegram Bot API, SMTP transport, signed Android Release APK/AAB, and physical iPhone/Android device testing remain **NOT TESTED** / blocked on external credentials and hardware.
