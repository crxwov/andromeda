# AUDIT_API_MATRIX — DEEP PROFILE 2.0

Total routes detected: **`276`** across `18` backend files. All `/api/*`, `/v1/*`, `/v2/*` guarded by `requireAuthIfEnabled`, `authorizeAndResolveProfile`, `Cache-Control: no-store` (`server/middleware.ts`).

| File | Routes | Scope & Auth Model |
| --- | ---: | --- |
| `index.ts` | 68 | `/api/health`, `/api/auth/*`, `/api/profiles`, `/api/answers`, `/api/goals`, `/api/calendar`, `/api/checkins`, `/api/care/*`, `/api/data/*`, `/v1/ops/*` |
| `apiV1.ts` | 28 | `/v1/pair-invites`, `/v1/pairs`, `/v1/threads`, `/v1/meetups`, `/v1/moments`, `/v1/ai/assist`, `/v1/hypotheses`, `/v1/consents`, `/v1/solo/{export,restore}`, `/v1/blocks` (`404` concealment) |
| `mindLifeSkills.ts` | 28 | `/api/{mind,assessment-studio,life,skills,wear}/*` |
| `universe.ts` | 22 | `/api/universe/*` (`CARE_MODE_ISOLATED`) |
| `relationshipsBridge.ts` | 21 | Legacy `/api/relationships/*` + `/api/bridge/*` |
| `agentAndPlatform.ts` | 13 | `/v2/{agent,extensions,offline,ui-prefs}/*` (`requireSoloProfile`) |
| `careEnhanced.ts` | 11 | `/api/care/{delegations,timeline,support-plan,internal-notes}/*` |
| `developmentLab.ts` | 11 | `/v2/{dreams,experiments,simulations,narratives}/*` |
| `duoCareBridgeV2.ts` | 11 | `/v2/{duo,care,bridge}/*` |
| `timeAndFutures.ts` | 11 | `/v2/{time,scenarios,anticipations}/*` |
| `digitalTwin.ts` | 10 | `/v2/twin/*` |
| `knowledgeMemoryCore.ts` | 10 | `/v2/{knowledge,memory,core}/*` |
| `creativeResearchSocial.ts` | 8 | `/v2/{creative,research,social}/*` |
| `governance.ts` | 8 | `/api/consents/granular/*`, `/api/provenance/*`, `/api/disclosure/*` |
| `voice.ts` | 7 | Legacy read-only `/api/voice/*` (hidden in nav per ADR-017) |
| `astrocortex.ts` | 5 | `/v1/graph/*` |
| `emailOtp.ts` | 2 | `/v1/auth/otp/{request,verify}` |
| `insights.ts` | 2 | `/api/insights/*` |
