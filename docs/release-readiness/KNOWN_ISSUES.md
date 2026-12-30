# Known Issues

| ID | Severity | Area | Description |
|---|---|---|---|
| KI-01 | P2 | Navigation | `EcosystemHubView` (`?tab=ecosystem`) and legacy tabs (`mind`, `studio`, `voice`, `life`, `skills`, `wear`) have no top-level Header/menu links yet. |
| KI-02 | P2 | Mobile UI | Bottom-nav labels (`Вселен...`, `Привыч...`) truncate and use `<12px` text at `320px` width to fit 6 items. |
| KI-03 | P2 | Settings UI | `MemoryView` profile `<select>` text clips `PHQ-9` slightly against the native dropdown arrow at narrower column widths. |
| KI-04 | P2 | Security | CSP retains `style-src 'self' 'unsafe-inline'` for 863 React inline style props (`script-src 'self'` has zero `'unsafe-inline'`). |
| KI-05 | P2 | Scaling | Rate limiter is in-memory per process (expired keys pruned above 5,000 entries); SQLite is single-node. Horizontal scaling requires Redis + PostgreSQL ADR. |
| KI-06 | P2 | Crypto Defense-in-Depth | `server/crypto.ts` regenerates `.encryption.key` if missing/corrupt when imported standalone (safe during server boot because `startupGuard.ts` runs first). |
| KI-07 | P3 | Landing UI | «Настройка вида» HUD panel opens expanded by default on desktop Landing. |
| KI-08 | P3 | Offline UX | Background Service Worker sync and offline LLM are not implemented (explicitly disclosed in UI). |
| KI-09 | P3 | Clinical Care | `CARE_MINORS_ENABLED=false` remains locked until external legal/clinical review. |
| KI-10 | P3 | Conflict UI | Life Rings union merge preserves both concurrent notes automatically; interactive 3-way text diff UI is not built. |
