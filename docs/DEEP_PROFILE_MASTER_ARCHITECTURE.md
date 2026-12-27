# DEEP PROFILE — Master Architecture (Personal Universe × Cinematic Experience)

## 1. Executive Summary
DEEP PROFILE is a privacy-first psychological self-exploration and personal support ecosystem restructured around **Personal Universe × Cinematic Experience** with **Graphite-First Editorial** dark default and full Light Theme parity.

## 2. Top-Level Spaces (Strictly 3)
1. **DEEP SOLO** (personal default): `DEEP UNIVERSE`, `SOLO Insight Center`, `Профиль`, `Исследование`, `Студия`, `Помощник`, `Привычки`, `Цели`, `Календарь`, `Трекер`, `MIND`, `LIFE`, `SKILLS`, `WEAR`, `Аналитика`, `Отчёты`.
2. **DEEP DUO** (personal accounts only): `DEEP ROMANCE` and `DEEP FRIENDSHIP` with `DEEP BRIDGE` strictly as an internal consent-based disclosure mechanism, `Repair/Cases`, `Shared Messenger`, `Two Perspectives`, `Shared Space & Story`, and `DUO Insight Center` (12 sections, zero compatibility ratings).
3. **DEEP CARE** (hidden from navigation unless `profile.mode === 'care'` or authenticated role is `specialist` / `care_admin`). Minors mode remains blocked by `CARE_MINORS_ENABLED=false` pending legal/clinical/technical certification.

Utility controls (`Напоминания`, `Настройки`, `ИИ`, theme toggle, logout) sit compactly in header actions without inflating top-level space count.

## 3. Deprecated Modules
- **DEEP VOICE**: Hidden from active navigation per ADR-015 / ADR-017 Option A. Existing `voice_entries` rows are retained read-only and exportable from `MemoryView` (`GET /api/voice` JSON export) with zero silent deletion.

## 4. Core Architectural Layers
- **Presentation (`src/`)**: React 19 + TypeScript + Vite 6 + zero-dependency Canvas 2D engine (`UniverseCanvas.tsx`) + `universe.css` + Graphite-First tokens (`public/theme-init.js`, `src/utils/theme.ts`).
- **API & Security (`server/`)**: Express + SQLite (`node:sqlite`), AES-256-GCM column encryption (`crypto.ts`), scrypt auth (`auth.ts`), session-bound RBAC (`middleware.ts`, `security/core.ts`), 7 granular consents (`governance.ts`), CSP headers, prompt-injection delimiters, and crisis detection (`safety.ts`).
- **Universe & Insights Modules**: `server/migrations/universeV1.ts` (additive, reversible), `server/modules/universe.ts` (`/api/universe/*`), `server/modules/insights.ts` (`/api/insights/solo`, `/api/insights/duo/:relId`).
- **AI Core (`server/aiClient.ts`, `server/aiServices.ts`)**: Honest `401 AI_NOT_CONFIGURED` when no server key is configured; no fake/mock runtime outputs. Opt-in `POST /api/universe/proposals/generate` uses `runGuardedAiJson` and enforces explicit user decision (`accept | reject | dispute`).

## 5. Production Readiness Boundary
This architecture is verified for local development and automated regression testing only. **NOT production-ready** until external KMS/Vault, HTTPS/TLS/HSTS, automated encrypted backup rotation, independent security audit, external penetration testing, and `<18` clinical/legal certification are completed.
