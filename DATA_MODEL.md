# DATA_MODEL — DEEP PROFILE (`deep-profile-2.0.0-rc1`)

Миграции (`migration_history`): `phaseA_v5` (`base`), `universe_v1` (`+5`), `core_v1` (`+12`), `core_v2` (`+5`), `ecosystem_v20` (`+20`), `phase10_hardening` (`+4`) -> итого **`93` таблицы**.

- **Universe (`universe_v1`)**: `universe_nodes`, `universe_edges`, `universe_antinomies`, `universe_proposals`, `universe_preferences`.
- **Core v1 (`core_v1`)**: `v1_pairs`, `v1_pair_invites`, `account_blocks`, `v1_threads`, `v1_thread_messages`, `v1_meetups`, `v1_moments`, `idempotency_keys`, `notification_outbox`, `pair_deletion_jobs`, `v1_hypotheses`, `v1_consent_grants`.
- **Core v2 (`core_v2`)**: `outbox_delivery_state`, `email_otp_challenges`, `astrocortex_node_meta`, `astrocortex_edge_meta`, `backup_audit_log`.
- **Ecosystem 2.0 (`ecosystem_v20`)**: `dt_dimensions`, `dt_snapshots`, `dt_settings`, `v2_scenarios`, `v2_dreams`, `v2_experiments`, `v2_agent_tasks`, `v2_life_simulations`, `v2_creative_projects`, `v2_narratives`, `v2_anticipations`, `v2_social_contacts`, `v2_research_projects`, `v2_memory_items`, `v2_extensions`, `v2_offline_sync_queue`, `v2_adaptive_ui_prefs`, `v2_duo_initiatives`, `v2_care_cases`, `v2_bridge_transfers`.
- **Phase 10 Hardening (`phase10_hardening`)**: `dt_revisions`, `v2_agent_approvals`, `v2_memory_media`, `v2_bridge_executions`.
- Все чувствительные payload и бинарные медиа шифруются AES-256-GCM (`enc:v1:...`). `PRAGMA integrity_check = ok`, `foreign_key_check = 0`, `5` профилей сохранены (`voice_entries=0`).
