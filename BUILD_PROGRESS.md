# BUILD_PROGRESS — Andromeda 3D WebGL Engine

## Stage 1 — Backup & 3D Stack [DONE]
- Full pre-WebGL source backup saved at `_backup_pre_webgl/` (`94` files).
- Confirmed `three ^0.188.0`, `@types/three ^0.188.0`, `EffectComposer`, `RenderPass`, `UnrealBloomPass`, `OutputPass`, and `OrbitControls`.

## Stage 2 — Core 3D WebGL Engine & GLSL Shaders [DONE]
- Created `src/webgl/types.ts`, `src/webgl/hudStore.ts`, `src/webgl/Shaders.ts`, `src/webgl/CoreEngine.ts`.
- Built `WebGLRenderer` (`ACESFilmicToneMapping`, `HalfFloatType` HDR `EffectComposer`, `UnrealBloomPass` calibrated at threshold `0.85` / radius `0.48` / strength `glow * 0.72` for crisp `#030303` obsidian contrast, `OutputPass`), `FogExp2(0x030303, 0.0115)`, `OrbitControls` with damping & wheel pass-through, `Raycaster`/screen-space hub picking with white 3D laser `LineSegments` + camera fly-to + `Reset View`, and direct DOM `translate3d` 3D-to-2D projected labels with anti-overlap culling.
- Replaced GLSL ES 3.00 `gl_VertexID` with explicit `aIndex` attribute for universal GLSL ES 1.00/WebGL2 compatibility.

## Stage 3 — Mathematical 3D MorphSystem (6,400 particles) [DONE]
- Created `src/webgl/MorphSystem.ts` morphing a single 6,400-particle cloud with `cubic-bezier(0.16, 1, 0.3, 1)` + 3D curl noise swirl across:
  - Scene 0 (`ANDROMEDA` — Fibonacci sphere core, 9 clustered tilted rings, guide filaments, 14 outer comets)
  - Scene 1 (`ПАУТИНА` — multi-shell geodesic k-NN network, 30 edge-running comets with 15-segment trails & node pulse flashes)
  - Scene 2 (`ВИХРЬ` — logarithmic 3D spiral funnel, `v ~ 1/r` inner swirl, live velocity-aligned shader streaks)
  - Scene 3 (`ДЕРЕВО` — procedural 8-level recursive `CatmullRomCurve3` World Tree with 9 braided trunk streams flaring seamlessly into 5 primary boughs, 14 roots over concentric ground ripples, frosty canopy, breeze sway, upward energy pulses, falling pollen, and `Regrow` wave)

## Stage 4 — Interactive 3D Human Hologram [DONE]
- Created `src/webgl/BodyView3D.ts` and replaced `src/components/HumanModelCanvas.tsx` 2D implementation.
- Renders dual-hemisphere brain cortex, 24-vertebra spine + peripheral nervous system, anatomical torso/ribcage/limbs contour, upward neuro-impulses, and rotating holographic scan rings with `OrbitControls` and theme sync.

## Stage 5 — Architectural UI & Live Studio HUD Inspector [DONE]
- Replaced `src/components/ObsidianHeroCanvas.tsx` 2D implementation with `CoreEngine` wrapper.
- Created `src/components/StudioHudInspector.tsx` (themes: `Obsidian Pure`, `Frost`, `Aurora`, `Ember`; live sliders: `Glow / Bloom`, `Node Size`, `Links`, `Rings`, `Light Beams`, `Orbit Speed`, `Spread`; toggles: `Comets`, `Labels`, `Auto Spin`; buttons: `Reset View`, `Regrow`).
- Updated `src/components/WelcomeSiteView.tsx` (all existing Russian copy/headings preserved untouched) and appended studio CSS to `src/styles/obsidian.css`.
- Final production build `npm run build` (`vite build && tsc --noEmit`): passed cleanly (`✓ built in 2.17s`).

## Stage 6 — Browser Visual & Stress Audit [DONE]
- Audited live app at Desktop `1440×900` and Mobile `390×844` via browser subagent:
  - Console errors: `0` (50/50 HTTP 200).
  - Performance (`NODES: 6,400 · WEBGL`): Scene 01 `90–127 FPS` idle (`76–86` orbit), Scene 02 `64 FPS`, Scene 03 `49 FPS`, Scene 04 `88–90 FPS` settled.
  - Polished after visual inspection of screenshots: tightened HDR/Bloom washout, added 2D label collision culling & max-7 limit, synced right arrow `›` offset with Inspector open/collapsed state (`min-width: 721px`), added `user-select: none` on hero drag layer, compacted mobile header to single `50.4px` row with zero overlaps, and rebuilt World Tree trunk into 9 continuous braided streams feeding 5 symmetrical primary boughs.
  - Re-verified Desktop `1440×900` (`final_step_53.png`: `90 FPS`, `0` errors, right arrow visible & unoccluded) and Mobile `390×844` (single-row header, zero overlap, zero horizontal overflow).
  - Confirmed lower sections (`#spaces` tabs) and footer remain fully clickable.

## Stage 7 — Full Andromeda Ecosystem Integration [DONE]
- `EditionSwitcher.tsx`: synced visual editions (`Моно` -> `obsidian`, `Классика` -> `frost`, `Люкс` -> `ember`) directly into shared `hudStore` WebGL themes.
- `CoreEngine.ts` + `ObsidianHeroCanvas.tsx` + `types.ts`: added `externalNodes` / `setExternalHubLabels()` so workspace views bind real Andromeda node IDs and titles to 3D interactive hubs and click-to-focus events.
- `LandingView.tsx` + `obsidian.css`: enabled `pointer-events: auto` on `.obs-hero-canvas-layer`, added `tree` (`Дерево`, scene `3`) mode pill, and mounted collapsible `StudioHudInspector`.
- `UniverseView.tsx`: synced `visualPalette` (`monochrome` / `frost` / `aurora` / `aurora_soft` / `obsidian_amber`) and `glowLevel` into `hudStore`, wired live `displayedNodes` into `ObsidianHeroCanvas`, wired click-to-select (`selectAndTrack`), and added `Reset View` pill.
- Confirmed `SpaceShowcase3D.ts` / `SpaceShowcaseCanvas.tsx` integrated cleanly in `WelcomeSiteView.tsx` (`solo`, `duo`, `care`) and `RelationshipsView.tsx`.
- Verified `npm run build` (`vite build && tsc --noEmit`) green (`2.02s`).

## Stage 8 — User Feedback Fixes & Deep Ecosystem Polish [DONE]
- Permanently locked site to obsidian dark (`src/utils/theme.ts`, `public/theme-init.js`); removed light/dark toggle from `Header.tsx` and added live `Цвет` accent swatch popover + RGB picker syncing CSS vars and all WebGL shaders (`resolveThemePalette` in `src/webgl/types.ts`).
- Removed `classic` edition (`visualEdition.ts`, `EditionSwitcher.tsx`, `WelcomeSiteView.tsx`), leaving only `Моно` and `Люкс` (`#e2b47c`).
- Removed `Гид` and `Настроить ИИ` buttons from `Header.tsx`; reframed `ServerAiSettingsDialog` (`Dialogs.tsx`) as optional external model setup with disclaimer, kept only under `MemoryView.tsx` ("Подключить свою нейросеть (опционально)").
- Cleaned DUO mode (`DuoV1WorkspacePanel.tsx`, `RelationshipsView.tsx`): replaced `DEEP ROMANCE`/`DEEP FRIENDSHIP` with `Пара`/`Дружба`, removed `Заблокированные контакты` UI block.
- Rebuilt `SpaceShowcase3D.ts` `duo` mode into two full tilted Andromeda Galaxy Vault spheres (Fibonacci core + 7 clustered orbital rings + guide filaments + 7 sweeping tidal bridge arcs).
- Upgraded `UniverseView.tsx`: replaced 2D `SoloLivingTree` with 3D WebGL `SpaceShowcaseCanvas mode="solo"`, replaced brownish `nebula` spiral with interactive 3D `ObsidianHeroCanvas`, renamed `Граф 2 шага` -> `Рядом (2 шага)`, wired live `Плотность` (`setDrawRange` + size boost) and `Цвет света`/`Палитра` into `hudStore`.
- Styled native `.field-select` dropdowns in obsidian (`obsidian.css`).
- Verified `npm run build` green (`2.14s`) and live browser audit at `1440×900` (`0` console errors; all 5 checks passed: `Моно`/`Люкс`, new Twin Andromeda DUO, clean header + `Цвет`, clean DUO labels & no blocks card, 3D World Tree with live `Плотность` & violet `#c084fc` recolor).

## Stage 9 — 8-Point UX Simplification & Cleanup [DONE]
- Photo 1–3 (`AndromedaOnboarding.tsx`): enabled global `Enter` key to advance steps cleanly; replaced flat yellow 2D `SoloLivingTree` (Step 3) and flat 2D `DuoTwinGalaxiesCanvas` (Step 4) with 3D WebGL `SpaceShowcaseCanvas` (`solo` and `duo`).
- Photo 4 (`LandingView.tsx`, `AssistantView.tsx`, `App.tsx`): centered quick-nav pills cleanly at the top of the orbital stage; wired the quick prompt input to carry the user's exact text straight into `AssistantView` (`initialPrompt`, auto-sends if consent granted).
- Photo 5 (`UniverseView.tsx`): stripped all toolbar clutter (search, sync, Insight Center, duplicate Идеи AI, undo/redo, pause, style/view, 3D Космос, Рядом, Сценарии, Список, Весь экран, quality dropdown, Архив, Focus mode, Центр); added sleek `‹`/`›` side arrows cycling `01 · Сфера и кольца`, `02 · Паутина`, `03 · Вихрь`, `04 · Дерево`.
- Photo 6 (`InsightCenterView.tsx`, `Header.tsx`): renamed `Инсайты` -> `Идеи`, defaulted period to `Все дни`, removed `Все темы` dropdown and `Только проверенные мной` checkbox.
- Photo 7 (`HabitsView.tsx`): simplified default screen to a clean `+ Добавить привычку` chat input + vertical list (`ПРИВЫЧКА 1`, `ПРИВЫЧКА 2`, ...) with inline `Сформировать план ИИ` per habit; removed `Опросник`/`Журнал` tabs from main strip; added `Enter` submit inside chat input.
- Photo 8 (`Header.tsx`): simplified `Ещё ▾` dropdown from a 12-item grid to a single vertical column of 6 clear entries (`Календарь`, `Цели`, `Исследование`, `Аналитика`, `Состояние`, `Все модули`).
- Verified `npm run build` green (`2.19s`, 0 TS errors) and live browser audit at `1440×900` (`final_step_14.png`, `0` console errors).

## Stage 10 — Progressive Growth, Self-Harm Safety Guard & Deep Simplification [DONE]
- `CoreEngine.ts` + `ObsidianHeroCanvas.tsx` + `UniverseView.tsx`: removed `Вихрь` (`vortex`), left only `01 · Сфера`, `02 · Паутина`, `03 · Дерево`; added `setGrowthCap(0.06..1.5)` + `seedStage` (`dp:universe-seed-stage`) so inside `UniverseView` all 3 shapes start from ONE single core star / nucleus / sprout and physically grow outward on each `Сделать тык` -> `Вырастить ещё (1/3..3/3)` -> `Вырастить дальше`, with `Сбросить к ростку`.
- `HabitsView.tsx` + `App.tsx`: fixed critical self-harm detection bug (`SELF_HARM_REGEX` immediately renders warm emergency crisis card with 112 / 8-800-2000-122 / 8-495-989-50-50 and `Открыть экран поддержки`, never labeling as `Обычный ритуал`); simplified ordinary habit creation to 1-step input + `Enter`/`Добавить`.
- `AssistantView.tsx`: removed theoretical topic `<select>` dropdown and canned chips; kept clean `+ Новый диалог` + real dialog history + calm empty state.
- `TrackerView.tsx`: replaced scattered 10-field wall with ordered 3-question check-in (`Дата`, `1. Как ты себя чувствуешь?`, `2. Напряжение`, `3. Сколько сил?`, short optional note) + collapsed `<details>` for sleep/anxiety/safety extras.
- `DashboardView.tsx` (`Профиль`): removed redundant mood graph and period comparison cards; merged into 3 clean top cards (`Состояние сегодня`, `Физиология и сон`, `Мои привычки`) + 2 bottom cards (`Ближайшие дела`, prominent `Последний отчёт`).
- `CalendarView.tsx`: added clear labels (`Дата`, `Время уведомления (во сколько напомнить)`, `Цель (если нужно)`).
- `Header.tsx`: removed `Состояние` and `Все модули` from `Ещё ▾` (now 4 crisp items: `Календарь`, `Цели`, `Исследование`, `Аналитика`).
- Verified `npm run build` green (`2.44s`, 0 TS errors) and live browser audit (`7/7 PASS`, `0` console errors, `final_step_36.png` showing sprout `1/3` over ripples).

## Stage 11 — DUO Single-Couple Redesign, Invite Links & Alive 3D Link-Up [DONE]
- `SpaceShowcase3D.ts` + `SpaceShowcaseCanvas.tsx`: raised `duo` camera angle (`autoRotateSpeed: 0.42`), sped up counter-rotating galaxy swirl (`0.28 / -0.25`) + harmonic binary breathing/sway + blazing bridge pulses (`1.85x`), added `duoLinked` state so unlinked shows bright left Andromeda + dimmed breathing waiting right silhouette (`Ждёт партнёра`), pulling physically together with igniting tidal bridges once linked.
- `DuoV1WorkspacePanel.tsx`: strictly for couples (`relationship_type: 'romance'`, removed `Дружба` / `DEEP FRIENDSHIP` / `DEEP ROMANCE` labels), replaced raw code flow with shareable invite links (`/?tab=relationships&invite=...`) with 1-click copy + auto-read from URL, and added `onPairChange`.
- `RelationshipsView.tsx`: deleted the multi-pair `<select>` (`5× Наше пространство пары`), deleted the duplicate legacy create/join cards, streamlined copy to concise 2-line privacy note, passed `duoLinked={isLinked}`, and gated all 6 heavy sub-tabs until a partner is actually connected.
- Verified `npm run build` green (`2.33s`, 0 TS errors) and live browser check (`0` console errors, `final_step_49.png`, `visibleSelectCount = 0`, shareable invite link created cleanly).


## Stage 12 — Calm Universe Mode, Life Rings Folders & Scroll Fix
- `src/webgl/CoreEngine.ts` + `src/components/ObsidianHeroCanvas.tsx`: added `setLabelsEnabled(boolean)` and `setCalmMode(boolean)`. In `calmMode`, bloom strength drops (`<= 0.28`, radius `0.32`, threshold `0.94`), particle glow/size dampen, halo dims to `0.16x`, comets hide, and `pickHubNode`/`updateLaserBeams` return early (also guarding un-grown hubs when `smoothedGrowth < 1.0`). Public hero stays full brightness.
- `src/components/LifeRingsOverlay.tsx` + `src/styles/universe.css`: built customizable non-glare foreground Life Rings (`dp:life-rings:v1` in `localStorage`) with presets (`Отношения`, `Учёба`, `Работа`, `Здоровье`, `Семья`, `Привычки`) + custom names. Each ring displays an upright horizontal planet pill gliding on a static tilted elliptical track via counter-rotated GPU CSS (`life-ring-spin`/`life-ring-unspin` + `scaleY(2.2727)`), and opens a calm folder card (`Хорошие моменты`, `Трудности`, `Проблемы`, `Что доработать`) positioned clear of `›` (`right: 3.8rem`, `z-index: 24`).
- `src/components/UniverseView.tsx` + `src/styles/universe.css`: applied `.universe-shell--scrollable` whenever `subMode !== 'space'` (fixed scroll lock in `Созвездия (9)` and `Разобрать с ИИ`), removed `Антиномии` tab and unused `AntinomiesView` import, turned `Предложения AI` into user-driven `Разобрать с ИИ` prompt form, passed `showLabels={false}` and `calmMode={true}` to both `ObsidianHeroCanvas` instances.
- Verified `npm run build` green (`3.14s`, 0 TS errors) and live browser check (`0` console/WebGL errors, `final_step_78.png`, `final_step_86.png`: scroll delta `700px` in `Созвездия (9)`, 0 `N##` labels, 0 stray laser beams in `03 · Дерево`, upright horizontal `Отношения` pill, zero overlap between `›` arrow and folder `+` buttons).


## Stage 13 — True 3D Life-Rings Orrery (Zero Dust), Page Scroll & Constellation Mini-Tests
- `src/webgl/LifeRings3D.ts`: replaced the fake 2D CSS ring overlay with a dedicated true 3D Three.js + `OrbitControls` orrery (zero dust particles, pure `#030303` background, single calm glowing core, 1 tilted hairline placeholder ring after `Сделать тык`, distinct colored 3D rings + 3D spheres + halo rings per added sphere, golden-angle initial spacing to prevent stacking, locked 3D->2D crisp horizontal pill labels with vertical anti-overlap, raycast hover/click, `+`/`−`/`⌖` zoom/reset, `Ctrl+Wheel` zoom so plain wheel scrolls page).
- `src/components/LifeRingsOverlay.tsx` + `src/styles/universe.css`: mounted `LifeRings3D`, removed all 2D `scaleY` CSS ring hacks, removed `.universe-shell` height/overflow lock so the page scrolls naturally everywhere, sized stage to `clamp(420px, 60dvh, 520px)`.
- `src/webgl/CoreEngine.ts` + `src/components/UniverseView.tsx`: routed `01 · Сфера` exclusively to `LifeRingsOverlay`, enabled plain-wheel page scroll pass-through in `calmMode` for `02 · Паутина` / `03 · Дерево`, set `allowWheelPassThrough={true}`.
- `src/components/PersonalityConstellationsView.tsx`: removed the `"8 механизмов исследования личности"` section (including `"Деятельностный механизм личности"`) and added a `"Пройти тест"` button on all 9 layers opening a 3-question mini-test that saves answers directly into the layer via `onAddStarToLayer` (`dp:constellation-tests:v1`).
- Verified `npm run build` green (`2.09s`, 0 TS errors) and live browser stress-test (`0` console/WebGL errors, `final_step_111.png`: all 6 spheres separated clearly in true 3D, dragging rotated rings & labels together, wheel scroll passed through, `"Пройти тест"` opened 3 textboxes on `Ядро идентичности`).
