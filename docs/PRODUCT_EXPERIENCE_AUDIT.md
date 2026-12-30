# ANDROMEDA — Phase 3: Product Experience & Ecosystem Audit

> **Date:** 2026-12-30  
> **Stacked base branch:** `feature/deep-functional-completion` (PR #15 @ `97270e7`, stacked on PR #14 @ `779db4c`)  
> **Backup branch:** `backup/pre-product-experience-audit` (`97270e7`)  
> **Working branch:** `feature/product-experience-completion`  
> **Safety:** PR #14 and PR #15 were **NOT** merged; production (`https://yayca.duckdns.org/`), DB, and encryption key were **NOT** touched.

---

## 1. Product Map & Architecture Coherence

- **Core User Needs:** Private self-reflection without judgment/diagnosis, visual sense-making of personal themes over time (`Personal Universe`), grounded AI dialogue strictly separating facts from hypotheses, optional consented two-person space (`DUO`), and calm data ownership (export, consent revocation, full wipe).
- **Module Dependency Graph:**
  - **Entry & Identity:** `WelcomeSiteView` -> `AuthGate` (`setupToken` / `inviteCode` / login) -> `WelcomeExperience` (ANDROMEDA GUIDE) -> `UniverseView` (default landing hub).
  - **SOLO Shared Entities (`profile_id` scoped, AES-256-GCM at rest):** `universe_nodes` / `universe_edges` / `universe_antinomies`, `state_checkins`, `goals` / `calendar_events`, `habits_*`, `assessment_answers` / `fear_entries`, `ai_conversations` / `ai_messages`, `v2_memory_items`, `reports` / `period_reviews`, `guide_state_sync`.
  - **Cross-Module AI Touchpoints:** `AssistantView` (`"В звезду"` -> `POST /api/universe/nodes` tagged `sourceKind: 'dialogue'`, `verificationStatus: 'reported' | 'hypothesized'`), `GoalsView` (`/api/goals/:id/decompose`), `ReportView` (SSE pipeline), `CalendarView` (`/missed-support`), `UniverseView` proposals queue (`pending` -> user approval).
  - **DUO Boundary (`relationship_id` scoped):** Strict separation between personal SOLO profile tables and `relationship_shared_items` / `/v1/pairs/*` / `/v2/duo/*`. Closing a pair revokes shared visibility while keeping each user's SOLO universe untouched. **Zero compatibility scores, match percentages, or relationship ratings** anywhere in UI or server.
  - **CARE Boundary:** Adult RBAC isolated (`care_admin` cannot view clinical records); minors mode strictly locked (`CARE_MINORS_ENABLED=false`).

---

## 2. First User Experience & Returning User Walkthrough

Verified via live headless Chromium CDP (`390x844` fresh empty storage -> Welcome -> Auth -> Analytics empty state -> authenticated 20-tab sweep):
- **Welcome (`01_fresh_welcome_390.png`)**: Luxury Obsidian entry slider, clear `Войти` / `Начать знакомство` actions, 0 overlap even at `320x568`.
- **First-Run Auth (`02_auth_gate_390.png`)**: Clear Russian onboarding card (`первый запуск / setup-токен сервера / имя пользователя / пароль (от 8 символов) / создать владельца / Экстренная помощь`).
- **Onboarding -> Universe**: Completing/skipping `WelcomeExperience` transitions directly to `switchTab('universe')` (`App.tsx:1013`).
- **Returning / Empty Analytics (`04_analytics_empty_390.png`)**: Before fix, 5 full-width stacked period buttons pushed metrics off-screen; after fix, compact wrapping pills keep both core cards visible above the fold.
- **Offline / Disabled AI**: `offline.html` fallback (zero private cache leakage), `AssistantView` preserves the user's draft text on failure and displays an honest `"Помощник пока не подключён"` notice with a direct `"Настроить"` link.
- **Multi-Device / Session Safety**: Cross-device `guide_state_v1` + `lifeRingsSync` tombstone union merge; logout / 401 wipes in-memory React state (`clearPrivateReactState`).

---

## 3. AI Companion & Epistemic Architecture Review

- **Context & Memory:** Short-term context bounded (`MAX_AI_FRAGMENTS = 10`, `MAX_AI_CHARS = 12,000` in `server/aiOrchestrator.ts`); long-term memory queries strictly non-deleted items with explicit consent (`deleted_at IS NULL AND ai_processing_consent = 1 LIMIT 5` in `server/modules/knowledgeMemoryCore.ts`).
- **Facts vs Hypotheses:** Explicit `EPISTEMIC_TYPES` (`FACT`, `USER_STATEMENT`, `OBSERVATION`, `INTERPRETATION`, `HYPOTHESIS`, `PLAN`, `PREDICTION`); `buildHypothesisPassport` marks AI outputs `is_verified_fact: false` and `HYPOTHESIS`.
- **Forgetting & Correction:** Users can patch (`PATCH /v2/memory/:id`) or soft/hard delete (`DELETE /v2/memory/:id`) inaccurate memories and wipe profile data completely.
- **Failure Honesty & Safety:** `AI_TIMEOUT_MS = 30000`, honest `AI_NOT_CONFIGURED` (never fakes responses), crisis detection triggers safety support screen, zero diagnostic labels or personality scoring.
- **Fixed UX Gap:** `"В звезду"` action in `AssistantView.tsx` now gives inline `"Сохранение..."` -> `"Во Вселенной"` state and prevents duplicate node creation.

---

## 4. Product Gaps Table (Found & Fixed)

| Feature | Expected | Actual (Before) | Issue | Priority | Fix Applied | Verification Test |
|---|---|---|---|---|---|---|
| `AnalyticsView` mobile period selector | Metrics visible above fold on `390x844` | 5 full-width stacked buttons consumed half the viewport | Poor mobile visual hierarchy | P2 | Compact wrapping pill buttons (`flex: 0 0 auto`, `inlineSize: auto`) | `tests/product_experience.test.mjs` + visual screenshot `04_analytics_empty_390.png` |
| `GoalsView` empty state, filter & safe delete | Clear guidance when empty, filtering on large lists, safe delete confirmation | Empty grid with no CTA, no search/filter, instant unconfirmed delete on trash click | Dead-end empty state, scaling friction, accidental deletion risk | P1/P2 | Added `SmartEmptyState`, status pills (`Все` / `Активные` / `Завершённые`), search input, empty-filter reset CTA, and `ConfirmDeleteButton` | `tests/product_experience.test.mjs` |
| `AssistantView` `"В звезду"` action | Immediate confirmation & duplicate-click protection | Silent success (no visual feedback); repeated clicks created duplicate stars; stale `"DEEP UNIVERSE"` error text | Confusing dead-end & duplicate node risk | P2 | Added `savingStarMsgId` / `savedStarMsgIds`, `"Сохранение..."` -> `"Во Вселенной"`, clean `"Личная вселенная"` error text | `tests/product_experience.test.mjs` |
| Brand consistency (`UniverseView`, `EcosystemHubView`) | Unified `ANDROMEDA` product naming in UI & ARIA labels | Stale `"DEEP UNIVERSE — ASTROCORTEX"` and `"DEEP PROFILE 2.0 Экосистема"` labels | Fragmented brand experience | P2 | Unified to `"Личная вселенная ANDROMEDA"`, `"Режимы личной вселенной"`, `"ANDROMEDA 2.0 Экосистема"` | `tests/product_experience.test.mjs` |

---

## 5. Verification Summary
- `npm run build`: **PASS** (3.15s).
- `npm test`: **102/102 PASS**, **0 FAIL** (51.0s).
- `npm audit` & `npm audit --omit=dev`: **0 vulnerabilities**.
- `git diff --check`: **0 issues**.
- Visual re-check on `04_analytics_empty_390.png`: **PASS** (compact period pills + both analytics cards above the fold).
- DUO ethics grep: **0** compatibility scores, match percentages, or relationship ratings.

---

## 6. Remaining Limitations & Next-Stage Recommendations
1. **Physical device QA:** iOS Safari (Dynamic Island, virtual keyboard, Home Screen PWA Web Push) and Android 16/17 hardware (`FLAG_SECURE`, predictive Back, splash/icon, WebGL FPS).
2. **External adapters & keys:** Release keystore for signed Android APK/AAB, `GEMINI_API_KEY` / `OPENAI_API_KEY`, SMTP adapter for Email OTP, `TELEGRAM_BOT_TOKEN`, `google-services.json` for Android FCM.
3. **Future UX polish (non-blocking):**
   - Floating Undo toast after archiving a Universe node (currently recoverable via archive view).
   - Pending-invite cleanup confirmation modal when closing a DUO pair while an invite is still unanswered.
   - Optional DOM list virtualization for extreme accounts (thousands of chat messages / check-in cards rendered simultaneously).
   - Unify AuthGate lowercase `"андромеда"` wordmark styling with Welcome uppercase `"ANDROMEDA"` if desired.
4. **Governance hold:** Keep `CARE_MINORS_ENABLED=false`, keep PR #14 / #15 / #16 unmerged until owner review, and keep production deployment on hold until manual backup + `DEEP_PROFILE_SETUP_TOKEN` steps in `docs/mobile/FRIEND_DEPLOYMENT_GUIDE.md` are approved.
