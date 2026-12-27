# DEEP UNIVERSE — Privacy & Security Architecture

## 1. Encryption & Data Minimization
- Sensitive payloads (`title`, `description`, `notes`, `tags`, `evidenceBasis`, `history`, edge labels, antinomy evidence/timeline, AI proposal bodies) are encrypted at rest with AES-256-GCM (`payload_enc`, `label_enc`).
- Structural indexes (`pos_x`, `pos_y`, `node_kind`, `domain_id`, `personality_layer`, `archived`) stay unencrypted solely for server-side viewport culling and filtering.

## 2. Isolation & Access Control
- Every `/api/universe/*` route verifies authenticated session ownership via `resolveProfile(req, res)` (cross-user access returns `403 PROFILE_FORBIDDEN`).
- `requirePersonalUniverse` blocks all `mode === 'care'` profiles with `403 CARE_MODE_ISOLATED`.
- `DUO Insight Center` enforces `assertRelationshipMembership`, never leaks `privateDraftContext` or SOLO nodes, restricts conflict/chat counts during active Safety Boundary or Separation states, and requires mutual `disclosure_grants` for `shared_future`.

## 3. AI Core Consent & Integrity
- `POST /api/universe/proposals/generate` checks `ai_dialogue` granular consent (`403 CONSENT_REQUIRED`) and consent epoch staleness (`403 CONSENT_EPOCH_STALE`).
- Returns honest `401 AI_NOT_CONFIGURED` without a server API key; never fabricates mock hypotheses at runtime.
- `buildProfileMemorySnapshot` injects Universe nodes into AI prompts **only** when `memory_extraction` granular consent is granted and strictly excludes `archived`, `rejected`, `disputed`, or expired items. Tested end-to-end in `tests/universe.test.mjs`.

## 4. Lifecycle & Portability
- `exportProfileData` (`/api/data/export`) includes `universe: { nodes, edges, antinomies }`.
- `wipeProfileData` (`DELETE /api/data/wipe`) deletes all 5 `universe_*` tables for the active profile.

## 5. Status & Unresolved Production Gates
- Verified locally via `tests/security.test.mjs`, `tests/universe.test.mjs`, and `PRAGMA integrity_check = ok`.
- **Not production-ready**: requires external KMS/Vault, HTTPS/TLS/HSTS, automated encrypted backup rotation, independent audit, external pentest, and `<18` clinical/legal certification.
