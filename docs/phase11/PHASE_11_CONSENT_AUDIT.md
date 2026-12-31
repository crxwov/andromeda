# PHASE 11 — Push & Notification Consent Audit

## Current Granular Scope Model (`server/modules/governance.ts`)

ANDROMEDA uses explicit granular consent scopes (`ai_dialogue`, `memory_extraction`, `proactive_checkin`, `solo_to_duo_bridge`, `solo_to_care_bridge`, `media_vault`, `wear_telemetry`).

- `proactive_checkin` explicitly governs neutral reminders and check-ins across Web, Android, and Telegram.
- **Verified in Phase 11 (`P11-07`)**: `server/workers/backgroundWorkers.ts` already cancels queued `notification_outbox` items immediately when `sendPushToProfile()` returns `{ suppressed: true }` upon revoked `proactive_checkin` consent (zero unnecessary retries).
- **Verified**: Revoking `proactive_checkin` immediately causes `POST /api/push/test` to return `{ suppressed: true }` and halts scheduled reminders & outbox delivery.
- **Design Note**: Keeping one unified `proactive_checkin` scope for neutral outbound notifications avoids unnecessary consent fatigue while strictly preventing unconsented push/Telegram sends. Splitting distinct scopes for DUO/AI/system alerts can be revisited if user-facing non-neutral notifications are ever introduced (currently all outbound notifications are strictly neutral).
