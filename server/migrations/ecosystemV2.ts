import type { DatabaseSync } from 'node:sqlite';

export const ECOSYSTEM_V20_MIGRATION_ID = 'ecosystem_v20';

/**
 * Additive, idempotent, lossless-rollback SQLite migration for DEEP PROFILE 2.0.
 * Preserves all v4.5.0 tables (69 tables) and adds 20 unified v2.0 tables.
 */
export function migrateEcosystemV2(db: DatabaseSync): { applied: boolean; version: string } {
  db.exec(`
    -- 1. DEEP DIGITAL TWIN (17 models, dynamic state, evidence system)
    CREATE TABLE IF NOT EXISTS dt_dimensions (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      model_key TEXT NOT NULL,
      state_class TEXT NOT NULL DEFAULT 'hypothesis',
      verification_status TEXT NOT NULL DEFAULT 'USER_REPORTED',
      confidence_level TEXT NOT NULL DEFAULT 'moderate',
      is_hidden INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      payload_enc TEXT NOT NULL,
      review_after TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_dt_dim_prof ON dt_dimensions(profile_id, model_key, is_hidden);

    CREATE TABLE IF NOT EXISTS dt_snapshots (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      label TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_dt_snap_prof ON dt_snapshots(profile_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS dt_settings (
      profile_id TEXT PRIMARY KEY,
      updates_frozen INTEGER NOT NULL DEFAULT 0,
      hidden_models_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    -- 2. DEEP WHAT IF ENGINE & DEEP MULTIVERSE
    CREATE TABLE IF NOT EXISTS v2_scenarios (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'what_if',
      parent_scenario_id TEXT,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      linked_goal_id TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      payload_enc TEXT NOT NULL,
      actual_outcome_enc TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_scen_prof ON v2_scenarios(profile_id, kind, status);

    -- 3. DEEP DREAM TO REALITY
    CREATE TABLE IF NOT EXISTS v2_dreams (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      title TEXT NOT NULL,
      stage TEXT NOT NULL DEFAULT 'DREAM',
      status TEXT NOT NULL DEFAULT 'active',
      linked_goal_id TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_dreams_prof ON v2_dreams(profile_id, status);

    -- 4. DEEP SELF LAB
    CREATE TABLE IF NOT EXISTS v2_experiments (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      title TEXT NOT NULL,
      decision TEXT NOT NULL DEFAULT 'active',
      duration_days INTEGER NOT NULL DEFAULT 7,
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_exp_prof ON v2_experiments(profile_id, decision);

    -- 5. DEEP AGENT (permission levels 0..5, explicit approvals, task state)
    CREATE TABLE IF NOT EXISTS v2_agent_tasks (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      title TEXT NOT NULL,
      action_type TEXT NOT NULL,
      target_module TEXT NOT NULL,
      permission_level INTEGER NOT NULL DEFAULT 1,
      required_scope TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      payload_enc TEXT NOT NULL,
      approval_granted_at TEXT,
      execution_result_enc TEXT,
      reversal_hint TEXT,
      audit_trail_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_agent_prof ON v2_agent_tasks(profile_id, status);

    -- 6. DEEP LIFE SIMULATOR
    CREATE TABLE IF NOT EXISTS v2_life_simulations (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      title TEXT NOT NULL,
      included_domains_json TEXT NOT NULL,
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_sim_prof ON v2_life_simulations(profile_id, created_at DESC);

    -- 7. DEEP CREATIVE STUDIO
    CREATE TABLE IF NOT EXISTS v2_creative_projects (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'project',
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      version INTEGER NOT NULL DEFAULT 1,
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_creative_prof ON v2_creative_projects(profile_id, kind, status);

    -- 8. DEEP LIFE NARRATIVE
    CREATE TABLE IF NOT EXISTS v2_narratives (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      chapter_type TEXT NOT NULL DEFAULT 'chapter',
      title TEXT NOT NULL,
      approval_state TEXT NOT NULL DEFAULT 'user_authored',
      period_label TEXT,
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_narr_prof ON v2_narratives(profile_id, approval_state);

    -- 9. DEEP ANTICIPATION
    CREATE TABLE IF NOT EXISTS v2_anticipations (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      title TEXT NOT NULL,
      event_date TEXT,
      status TEXT NOT NULL DEFAULT 'preparing',
      payload_enc TEXT NOT NULL,
      post_reflection_enc TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_antic_prof ON v2_anticipations(profile_id, status);

    -- 10. DEEP SOCIAL INTELLIGENCE (voluntary user notes; zero hidden profiling)
    CREATE TABLE IF NOT EXISTS v2_social_contacts (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      display_label TEXT NOT NULL,
      connection_kind TEXT NOT NULL DEFAULT 'friend',
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_social_prof ON v2_social_contacts(profile_id);

    -- 11. DEEP RESEARCH LAB
    CREATE TABLE IF NOT EXISTS v2_research_projects (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      version INTEGER NOT NULL DEFAULT 1,
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_research_prof ON v2_research_projects(profile_id, status);

    -- 12. DEEP MEMORY 2.0 & MULTIMODAL MEMORY
    CREATE TABLE IF NOT EXISTS v2_memory_items (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      memory_category TEXT NOT NULL,
      content_type TEXT NOT NULL DEFAULT 'text',
      privacy_level TEXT NOT NULL DEFAULT 'private',
      provenance_kind TEXT NOT NULL DEFAULT 'USER_REPORTED',
      confidence_level TEXT NOT NULL DEFAULT 'moderate',
      retention_state TEXT NOT NULL DEFAULT 'active',
      ai_processing_consent INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      payload_enc TEXT NOT NULL,
      revision_history_enc TEXT NOT NULL DEFAULT '[]',
      valid_until TEXT,
      deleted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_mem_prof ON v2_memory_items(profile_id, memory_category, retention_state, deleted_at);

    -- 13. DEEP EXTENSION ECOSYSTEM (least-privilege registry)
    CREATE TABLE IF NOT EXISTS v2_extensions (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      ext_key TEXT NOT NULL,
      name TEXT NOT NULL,
      version TEXT NOT NULL,
      capabilities_json TEXT NOT NULL,
      permissions_json TEXT NOT NULL,
      dependencies_json TEXT NOT NULL DEFAULT '[]',
      network_access INTEGER NOT NULL DEFAULT 0,
      storage_scope TEXT NOT NULL DEFAULT 'isolated_sandbox',
      enabled INTEGER NOT NULL DEFAULT 0,
      compat_status TEXT NOT NULL DEFAULT 'compatible',
      audit_note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(profile_id, ext_key)
    );

    -- 14. DEEP OFFLINE INTELLIGENCE (idempotent sync queue with conflict detection)
    CREATE TABLE IF NOT EXISTS v2_offline_sync_queue (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      client_op_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      operation TEXT NOT NULL,
      base_version INTEGER NOT NULL DEFAULT 0,
      server_version INTEGER,
      status TEXT NOT NULL DEFAULT 'queued',
      payload_enc TEXT NOT NULL,
      conflict_note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(profile_id, client_op_id)
    );
    CREATE INDEX IF NOT EXISTS idx_v2_sync_prof ON v2_offline_sync_queue(profile_id, status);

    -- 15. DEEP ADAPTIVE INTERFACE
    CREATE TABLE IF NOT EXISTS v2_adaptive_ui_prefs (
      profile_id TEXT PRIMARY KEY,
      preset TEXT NOT NULL DEFAULT 'calm_minimal',
      density TEXT NOT NULL DEFAULT 'comfortable',
      motion_mode TEXT NOT NULL DEFAULT 'system',
      high_contrast INTEGER NOT NULL DEFAULT 0,
      font_scale REAL NOT NULL DEFAULT 1.0,
      default_view TEXT NOT NULL DEFAULT 'universe',
      visible_modules_json TEXT NOT NULL DEFAULT '[]',
      pending_suggestions_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    -- 16. DEEP DUO 2.0 (relationship development proposals & consented shared scenarios)
    CREATE TABLE IF NOT EXISTS v2_duo_initiatives (
      id TEXT PRIMARY KEY,
      pair_id TEXT NOT NULL,
      proposer_profile_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'proposed',
      partner_consented INTEGER NOT NULL DEFAULT 0,
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_duo_init_pair ON v2_duo_initiatives(pair_id, status);

    -- 17. DEEP CARE 2.0 (auditable professional cases, separated AI vs clinical notes)
    CREATE TABLE IF NOT EXISTS v2_care_cases (
      id TEXT PRIMARY KEY,
      ward_profile_id TEXT NOT NULL,
      specialist_account_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      version INTEGER NOT NULL DEFAULT 1,
      payload_enc TEXT NOT NULL,
      ai_draft_enc TEXT,
      professional_conclusion_enc TEXT,
      signed_by_account_id TEXT,
      signed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_care_cases_ward ON v2_care_cases(ward_profile_id, status);

    -- 18. DEEP BRIDGE 2.0 (purpose-limited transfer contracts)
    CREATE TABLE IF NOT EXISTS v2_bridge_transfers (
      id TEXT PRIMARY KEY,
      owner_profile_id TEXT NOT NULL,
      recipient_scope TEXT NOT NULL,
      source_space TEXT NOT NULL,
      destination_space TEXT NOT NULL,
      purpose TEXT NOT NULL,
      data_categories_json TEXT NOT NULL,
      exact_content_ids_json TEXT NOT NULL,
      operation TEXT NOT NULL,
      consent_version INTEGER NOT NULL DEFAULT 1,
      consent_epoch INTEGER NOT NULL,
      provenance_enc TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v2_bridge_owner ON v2_bridge_transfers(owner_profile_id, status, expires_at);
  `);

  const existing = db.prepare('SELECT id FROM migration_history WHERE id = ?').get(ECOSYSTEM_V20_MIGRATION_ID) as
    | { id: string }
    | undefined;
  if (!existing) {
    db.prepare('INSERT INTO migration_history (id, applied_at, notes) VALUES (?, ?, ?)').run(
      ECOSYSTEM_V20_MIGRATION_ID,
      new Date().toISOString(),
      'Additive DEEP PROFILE 2.0: 20 tables (Digital Twin, Time/WhatIf/Multiverse, Dreams, SelfLab, Agent, Simulator, Creative, Narrative, Anticipation, Social, Research, Memory 2.0, Extensions, Offline Sync, Adaptive UI, DUO 2.0, CARE 2.0, BRIDGE 2.0)'
    );
    return { applied: true, version: ECOSYSTEM_V20_MIGRATION_ID };
  }
  return { applied: false, version: ECOSYSTEM_V20_MIGRATION_ID };
}

export function rollbackEcosystemV2(db: DatabaseSync): { rolledBack: boolean; version: string } {
  db.exec(`
    DROP TABLE IF EXISTS v2_bridge_transfers;
    DROP TABLE IF EXISTS v2_care_cases;
    DROP TABLE IF EXISTS v2_duo_initiatives;
    DROP TABLE IF EXISTS v2_adaptive_ui_prefs;
    DROP TABLE IF EXISTS v2_offline_sync_queue;
    DROP TABLE IF EXISTS v2_extensions;
    DROP TABLE IF EXISTS v2_memory_items;
    DROP TABLE IF EXISTS v2_research_projects;
    DROP TABLE IF EXISTS v2_social_contacts;
    DROP TABLE IF EXISTS v2_anticipations;
    DROP TABLE IF EXISTS v2_narratives;
    DROP TABLE IF EXISTS v2_creative_projects;
    DROP TABLE IF EXISTS v2_life_simulations;
    DROP TABLE IF EXISTS v2_agent_tasks;
    DROP TABLE IF EXISTS v2_experiments;
    DROP TABLE IF EXISTS v2_dreams;
    DROP TABLE IF EXISTS v2_scenarios;
    DROP TABLE IF EXISTS dt_settings;
    DROP TABLE IF EXISTS dt_snapshots;
    DROP TABLE IF EXISTS dt_dimensions;
    DELETE FROM migration_history WHERE id = 'ecosystem_v20';
  `);
  return { rolledBack: true, version: ECOSYSTEM_V20_MIGRATION_ID };
}
