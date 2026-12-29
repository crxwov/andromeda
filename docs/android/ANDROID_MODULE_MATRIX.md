# ANDROMEDA Android — Module Inventory & Readiness Matrix

Categories: **A** = Full mobile V1 | **B** = Mobile UI with honest bounded scope | **C** = Backend/arch exists, kept off in V1 | **D** = Requires separate clinical/expert review.

| Module | Category | Runtime Mode | Backend Routes | Implementation Reality | Mobile Limitations |
|---|---|---|---|---|---|
| Auth & Identity | A | `REAL` | `/api/auth/*`, `/v1/auth/otp` | Working; Android Keystore token vault | No password reset email SMTP unless configured on server |
| Personal Universe (SOLO) | A | `REAL` | `/api/universe/*`, `/v1/graph/*` | 3D WebGL (`LifeRings3D` / `Universe3DCanvas`), accessible list fallback | Needs real-device low-end GPU FPS profiling |
| Personal Diary / Life Rings | A | `LOCAL` + `REAL` sync | `/api/universe/nodes` | Per-account local rings + async server node creation | Full conflict-resolution UI not yet built for multi-device ring notes |
| ANDROMEDA GUIDE | A | `LOCAL` | None (client-only) | Welcome, 6-step tour, 10 hints, Help Center, focus trap, `hintsEnabled` | No cross-device backend sync yet (`localStorage` + cross-tab `storage`) |
| AI Companion | A | `REAL` / `UNAVAILABLE` | `/api/assistant/*`, `/api/report/analyze` | Honest `AI_NOT_CONFIGURED` state, explicit consent gate, SSE | No fake replies; requires server Gemini API key |
| Calendar & Tracker | B | `REAL` | `/api/calendar`, `/api/checkins`, `/api/reviews` | Full CRUD, `.ics` export, SmartEmptyState | Push/local reminders require explicit Android permission |
| Analytics & Reports | B | `REAL` | `/api/reports`, `/api/reviews` | Actual metrics & SVG charts, `SmartEmptyState` | Compact horizontal chart reading on 320 px |
| Memory, Privacy & Owner Access | B | `REAL` | `/api/memory`, `/api/auth/invites`, `/api/auth/bind-consents` | Export, delete, invites, bind consents, `FLAG_SECURE` toggle | Backend URL validation blocks remote `http://` |
| DUO & BRIDGE | B | `REAL` | `/api/relationships`, `/api/bridge`, `/v2/duo`, `/v2/bridge` | Strict consent & private/shared boundary, per-account intro card | No compatibility scores; two real participants required |
| Assessment Studio / MIND / LIFE / SKILLS / WEAR | B | `REAL` | `/api/mind`, `/api/assessment-studio`, `/api/life`, `/api/skills`, `/api/wear` | Existing React views compile and run | Health Connect native sync not wired in V1 (manual input only) |
| Digital Twin / Knowledge / Memory 2.0 / Core | C | `UNAVAILABLE` in V1 toggle | `/v2/twin`, `/v2/knowledge`, `/v2/memory`, `/v2/core` | Routers exist on server | Not surfaced as standalone mobile V1 primary tabs |
| Time Machine / What-If / Anticipation / Self Lab / Life Sim | C | `UNAVAILABLE` | `/v2/time`, `/v2/scenarios`, `/v2/anticipations`, `/v2/experiments`, `/v2/simulations` | Routers exist on server | Hidden from mobile V1 core nav; zero fake simulations |
| Creative / Research / Social / Agent L0–L5 / Extensions | C | `UNAVAILABLE` | `/v2/creative`, `/v2/research`, `/v2/social`, `/v2/agent`, `/v2/extensions` | Routers exist on server | Deferred beyond Android V1 |
| Offline Sync (`v2/offline`) | C | Partial (`LOCAL` drafts) | `/v2/offline` | Local draft queue for check-ins/offline banner in `App.tsx` | Full two-way merge conflict UI not implemented |
| VOICE | C | `UNAVAILABLE` | `/api/voice` (legacy export only) | Removed from primary nav per spec; JSON export in MemoryView | Disabled intentionally |
| CARE (minors) | D | `UNAVAILABLE` | `/api/care`, `/v2/care` | `CARE_MINORS_ENABLED=false` enforced server-side | Blocked pending clinical/legal review |
| Crisis Help (`Помощь`) | A | `LOCAL` | None required | Always accessible from header/AuthGate/HelpCenter | Hotline numbers should be verified per region |
