# DEEP PROFILE 2.0 — Technical Release Notes (`ecosystem_v20`)

- **Версия**: `2.0.0` (поверх стабилизированной `v4.5.0`, `21/21` -> `23/23` PASS).
- **Миграция**: [server/migrations/ecosystemV2.ts](./server/migrations/ecosystemV2.ts) (`+20` таблиц: `dt_dimensions`, `dt_snapshots`, `dt_settings`, `v2_scenarios`, `v2_dreams`, `v2_experiments`, `v2_agent_tasks`, `v2_life_simulations`, `v2_creative_projects`, `v2_narratives`, `v2_anticipations`, `v2_social_contacts`, `v2_research_projects`, `v2_memory_items`, `v2_extensions`, `v2_offline_sync_queue`, `v2_adaptive_ui_prefs`, `v2_duo_initiatives`, `v2_care_cases`, `v2_bridge_transfers`). Итого: **`89` таблиц**.
- **Backend-роутеры `/v2/*`** (все защищены `requireAuthIfEnabled`, `authorizeAndResolveProfile`, `Cache-Control: no-store`, `care_admin` клиническим блоком и `CARE_MINORS_ENABLED=false`):
  - `/v2/twin` ([digitalTwin.ts](./server/modules/digitalTwin.ts))
  - `/v2/knowledge`, `/v2/memory`, `/v2/core` ([knowledgeMemoryCore.ts](./server/modules/knowledgeMemoryCore.ts))
  - `/v2/time`, `/v2/scenarios`, `/v2/anticipations` ([timeAndFutures.ts](./server/modules/timeAndFutures.ts))
  - `/v2/dreams`, `/v2/experiments`, `/v2/simulations`, `/v2/narratives` ([developmentLab.ts](./server/modules/developmentLab.ts))
  - `/v2/creative`, `/v2/research`, `/v2/social` ([creativeResearchSocial.ts](./server/modules/creativeResearchSocial.ts))
  - `/v2/agent`, `/v2/extensions`, `/v2/offline`, `/v2/ui-prefs` ([agentAndPlatform.ts](./server/modules/agentAndPlatform.ts))
  - `/v2/duo`, `/v2/care`, `/v2/bridge` ([duoCareBridgeV2.ts](./server/modules/duoCareBridgeV2.ts))
- **Frontend**: `EcosystemHubView.tsx` (`38.80 kB` / `9.27 kB` gzip, лениво), `DigitalTwinPanel`, `FuturesTimePanel`, `DevelopmentPanel`, `CreativeResearchPanel`, `AgentPlatformPanel`, `BridgeCareDuoV2Panels` (`3.42 kB` / `1.44 kB` gzip) в `MemoryView` и `CareModeView`, ссылка `Multiverse & Время` в `UniverseView`.
- **Тесты**: `tests/v20_ecosystem.test.mjs` покрывает миграцию/откат (`69 -> 89 -> 69`) и все критические критерии A–V (`23/23 PASS`).
- **Оставшиеся блокеры production**: внешний KMS/Vault, HTTPS/TLS/HSTS, SMTP, боевой Web Push/FCM, off-host бэкапы, независимый аудит, внешний пентест, сертификация `<18`, живой визуальный E2E-аудит браузером (квота `flash` ранее `429`).
