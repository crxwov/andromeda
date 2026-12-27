# ANDROMEDA — Three-Branch Integration Report

Date: 2026-12-28
Repository: `https://github.com/crxwov/andromeda`
Integration branch: `integrate/master-upgrade` (created from `origin/main` `0157683`, merging `origin/feat/master-upgrade` `85fae84`)
Production rollback baseline: `origin/webgl-life-rings` (`2d08c1e` — currently live on `https://yayca.duckdns.org/`)

## 1. Branch Topology & Backup Refs
- Common merge-base: `753753a` (`feat: upload DEEP PROFILE ecosystem (Phase A + Security Hotfix v4.1.1)`)
- Local safety backups created before merging (none deleted, zero force-push):
  - `backup/pre-integration-main` -> `0157683` (`origin/main`)
  - `backup/pre-integration-prod` -> `2d08c1e` (`origin/webgl-life-rings`)
  - `backup/pre-integration-upgrade` -> `85fae84` (`origin/feat/master-upgrade`)
- `origin/main` commits (`18ac602`, `0157683`): collaboration config, CI workflow, CSP font directive, local timezone fix, ADR-017 voice export wording, editorial cosmic CSS/AuthGate, deletion of `VoiceView.tsx`.
- `origin/webgl-life-rings` (`2d08c1e`): live production release with full Three.js WebGL engine (`CoreEngine`, `MorphSystem`, `Shaders`, `BodyView3D`, `SpaceShowcase3D`, `LifeRings3D`), Constellation mini-tests, DUO invite-link couples flow, dark obsidian lock.
- `origin/feat/master-upgrade` (`85fae84`): mobile bottom nav (`createPortal`), Bottom Sheets, single-row mobile Universe toolbar, RU localization (`i18n.ts`), grouped Studio HUD Inspector with 4 presets, Life Rings `/api/universe/nodes` sync, WebGL context-loss fallback, Onboarding `preferredShape` fix, Assistant starter prompts, `51/51` tests.

## 2. File-by-File Conflict Resolution (All 19 Conflicts)

| File | Origin | Conflict Nature | Resolution & Rationale |
|---|---|---|---|
| `src/main.tsx` | Both | `origin/main` imported `cosmic.css`; `upgrade` imported `obsidian.css` + `universe.css`. | **Combined**: imported `cosmic.css` AND `obsidian.css` + `universe.css` (in cascade order) so `AuthGate` cosmic classes and obsidian/universe styles both work. |
| `src/App.tsx` | Both | `AmbientCosmosShader`/`TabErrorBoundary` vs `ErrorBoundary`, `universe`/`ecosystem`/`insights` routes, `seedPrompt`. | Kept `feat/master-upgrade` (`ErrorBoundary`, all active routes & callbacks incl. `universe`, `ecosystem`, `insights`, `seedPrompt`, `duo`, `guide`). |
| `src/components/Header.tsx` | Both | Editorial header vs mobile bottom nav (`createPortal`), `Цвет` swatch picker, `Идеи`, streamlined `Ещё`. | Kept `feat/master-upgrade` (preserves mobile-first navigation + Bottom Sheet + color picker + clean nav). |
| `src/components/LandingView.tsx` | Both | Older shader landing vs `CoreEngine` + `StudioHudInspector` + clarified `Вопросы исследования` widget + top quick-nav. | Kept `feat/master-upgrade`. |
| `src/components/DashboardView.tsx` | Both | Dense dashboard vs simplified 3+2 card `Профиль`. | Kept `feat/master-upgrade`. |
| `src/components/RelationshipsView.tsx` | Both | Legacy multi-pair/create cards vs couples-only invite-link DUO gated until partner linked. | Kept `feat/master-upgrade`. |
| `src/components/ConstellationMap.tsx` | Both | 3-line wording difference (`aes-256-gcm` vs `надёжное шифрование` / `приватность`). | Kept `feat/master-upgrade` friendly non-jargon user copy. |
| `src/components/VoiceView.tsx` | `main` deleted / `upgrade` kept | Modify/delete conflict (ADR-017). | **Kept** `VoiceView.tsx` in repo (no unrequested component deletion; legacy export stays available in `MemoryView.tsx`). |
| `server/modules/governance.ts` | Both | Slight copy wording for `media_vault`. | Kept `origin/main` accurate phrasing (`фото, видео, документы (без аудио и голоса)`), aligned with ADR-017. |
| `index.html` | Both | Lowercase title vs `ANDROMEDA — Личная вселенная самоисследования` + `#050507`. | Kept `feat/master-upgrade`. |
| `public/theme-init.js` | Both | Light/dark toggle vs permanent obsidian dark lock. | Kept `feat/master-upgrade` (explicit user requirement: dark obsidian only). |
| `src/utils/theme.ts` | Both | Light/dark resolution vs permanent dark lock. | Kept `feat/master-upgrade`. |
| `src/styles/tokens.css` | Both | Mixed tokens vs unified obsidian dark defaults + semantic status/focus/spacing/tap tokens. | Kept `feat/master-upgrade`. |
| `ARCHITECTURE.md`, `KNOWN_ISSUES.md`, `NEXT_SESSION.md`, `PROJECT_STATE.md`, `README.md`, `TEST_REPORT.md` | Both | Older Dec 23–25 status vs full Phase 10–12 + WebGL status. | Kept `feat/master-upgrade` (more current ecosystem state). |

## 3. Auto-Merged Valuable Changes Preserved from `origin/main`
- `.github/workflows/ci.yml` (automated Node 24 build + `npm test` on `push`/`pull_request` to `main`)
- `.github/pull_request_template.md`, `.editorconfig`, `.env.example`, `.gitattributes`, `.gitignore` (`!.env.example`, `*.log`, `*.tmp`, `.DS_Store`, `Thumbs.db`)
- `CONTRIBUTING.md`, `SECURITY.md`
- `server/index.ts` CSP improvement: `font-src 'self' data:` (needed for bundled `@fontsource` fonts!)
- `src/utils/date.ts` (`shiftLocalIsoDate` timezone fix) and `src/components/AnalyticsView.tsx` usage
- `src/components/ReportView.tsx` fix
- `src/components/MemoryView.tsx`: merged BOTH optional self-hosted AI disclaimer AND ADR-017 legacy voice archive export button
- `src/components/AuthGate.tsx`: cosmic shader auth gate (styles provided via retained `cosmic.css`)
- `public/icon.svg`, `public/manifest.webmanifest`
- `package.json` + `package-lock.json`: cleanly contains BOTH `@fontsource*` and `three` / `@types/three`

## 4. Compatibility & Security Check
- Database schema: **unchanged** (0 migrations added; existing SQLite tables and encrypted payloads untouched).
- Auth & isolation: header-only tokens, `profile_id` scoping, `CARE_MINORS_ENABLED=false`, DUO privacy separation, EXIF stripping all preserved verbatim.
- `ROADMAP.md`: untouched from `origin/main` base (dirty local `ROADMAP.md` in primary checkout never staged or overwritten).
