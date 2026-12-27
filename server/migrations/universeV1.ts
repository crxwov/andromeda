import type { DatabaseSync } from 'node:sqlite';

export const UNIVERSE_MIGRATION_ID = 'universe_v1';

export function migrateUniverseV1(db: DatabaseSync): { applied: boolean; version: string } {
  db.exec(`
    CREATE TABLE IF NOT EXISTS migration_history (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL,
      notes TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS universe_nodes (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      node_kind TEXT NOT NULL,
      star_type TEXT,
      domain_id TEXT,
      personality_layer TEXT,
      parent_id TEXT,
      pos_x REAL NOT NULL DEFAULT 0,
      pos_y REAL NOT NULL DEFAULT 0,
      pos_z REAL NOT NULL DEFAULT 0,
      visual_size REAL NOT NULL DEFAULT 1,
      visual_brightness REAL NOT NULL DEFAULT 0.85,
      visual_color TEXT NOT NULL DEFAULT '#7db1ff',
      visual_glow REAL NOT NULL DEFAULT 0.7,
      orbit_speed REAL NOT NULL DEFAULT 0.15,
      privacy_scope TEXT NOT NULL DEFAULT 'private',
      source_kind TEXT NOT NULL DEFAULT 'manual',
      source_ref_id TEXT,
      verification_status TEXT NOT NULL DEFAULT 'reported',
      archived INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_unodes_profile_parent ON universe_nodes(profile_id, parent_id);
    CREATE INDEX IF NOT EXISTS idx_unodes_profile_kind ON universe_nodes(profile_id, node_kind);
    CREATE INDEX IF NOT EXISTS idx_unodes_profile_archived ON universe_nodes(profile_id, archived);
    CREATE INDEX IF NOT EXISTS idx_unodes_profile_source ON universe_nodes(profile_id, source_kind, source_ref_id);

    CREATE TABLE IF NOT EXISTS universe_edges (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      source_id TEXT NOT NULL REFERENCES universe_nodes(id) ON DELETE CASCADE,
      target_id TEXT NOT NULL REFERENCES universe_nodes(id) ON DELETE CASCADE,
      relation_kind TEXT NOT NULL,
      weight REAL NOT NULL DEFAULT 1,
      label_enc TEXT,
      verification_status TEXT NOT NULL DEFAULT 'reported',
      source_kind TEXT NOT NULL DEFAULT 'manual',
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_uedges_profile ON universe_edges(profile_id, archived);
    CREATE INDEX IF NOT EXISTS idx_uedges_src ON universe_edges(source_id);
    CREATE INDEX IF NOT EXISTS idx_uedges_tgt ON universe_edges(target_id);

    CREATE TABLE IF NOT EXISTS universe_antinomies (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      antinomy_type TEXT NOT NULL,
      pole_a_node_id TEXT,
      pole_b_node_id TEXT,
      status TEXT NOT NULL DEFAULT 'exploring',
      archived INTEGER NOT NULL DEFAULT 0,
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_uantinomy_profile ON universe_antinomies(profile_id, archived);

    CREATE TABLE IF NOT EXISTS universe_proposals (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      proposal_kind TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      consent_epoch INTEGER NOT NULL DEFAULT 1,
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_uprop_profile_status ON universe_proposals(profile_id, status);

    CREATE TABLE IF NOT EXISTS universe_preferences (
      profile_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
      visual_quality TEXT NOT NULL DEFAULT 'cinematic',
      immersive_mode INTEGER NOT NULL DEFAULT 0,
      motion_paused INTEGER NOT NULL DEFAULT 0,
      star_density REAL NOT NULL DEFAULT 1,
      nebula_intensity REAL NOT NULL DEFAULT 0.85,
      accessible_list_mode INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
  `);

  const existing = db.prepare('SELECT id FROM migration_history WHERE id = ?').get(UNIVERSE_MIGRATION_ID) as
    | { id: string }
    | undefined;
  if (!existing) {
    db.prepare('INSERT INTO migration_history (id, applied_at, notes) VALUES (?, ?, ?)').run(
      UNIVERSE_MIGRATION_ID,
      new Date().toISOString(),
      'Additive DEEP UNIVERSE, Personality Constellations, Antinomies, Proposals, and visual preferences tables (zero destructive changes)'
    );
    return { applied: true, version: UNIVERSE_MIGRATION_ID };
  }
  return { applied: false, version: UNIVERSE_MIGRATION_ID };
}

export function rollbackUniverseV1(db: DatabaseSync): { rolledBack: boolean; version: string } {
  db.exec(`
    DROP TABLE IF EXISTS universe_preferences;
    DROP TABLE IF EXISTS universe_proposals;
    DROP TABLE IF EXISTS universe_antinomies;
    DROP TABLE IF EXISTS universe_edges;
    DROP TABLE IF EXISTS universe_nodes;
    DELETE FROM migration_history WHERE id = '${UNIVERSE_MIGRATION_ID}';
  `);
  return { rolledBack: true, version: UNIVERSE_MIGRATION_ID };
}
