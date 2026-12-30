import express from 'express';
import crypto from 'node:crypto';
import {
  PERSONALITY_LAYERS_9,
  SOLO_DOMAINS_18,
  UNIVERSE_STAR_TYPES_15,
  type AntinomyType,
  type PersonalityLayerId,
  type SoloDomain18Id,
  type UniverseAntinomy,
  type UniverseNode,
  type UniverseNodeKind,
  type UniversePreferences,
  type UniversePrivacyScope,
  type UniverseProposal,
  type UniverseProposalKind,
  type UniverseRelationKind,
  type UniverseSourceKind,
  type UniverseStarType,
  type UniverseVerificationStatus,
} from '../../shared/types';
import { generateStructuredJson, resolveAiConfig } from '../aiClient';
import { decryptSensitive, encryptSensitive } from '../crypto';
import {
  db,
  listAnswers,
  listFears,
  listGoals,
  listReports,
  logAudit,
} from '../db';
import { resolveProfile, sendError } from '../middleware';
import {
  getConsentEpoch,
  resolveConsentGranted,
  runGuardedAiJson,
  runInSqliteTx,
  sanitizeUntrustedData,
} from '../security/core';

import {
  DEFAULT_GALAXIES,
  loadPreferences,
  makeNodeId,
  mapAntinomyRow,
  mapEdgeRow,
  mapNodeRow,
  mapProposalRow,
  requirePersonalUniverse,
  type StoredNodePayload,
} from './universeMappers';

export const universeRouter = express.Router();

export function ensureUniverseBootstrapped(profileId: string): { created: number } {
  const count = (db.prepare('SELECT count(id) AS c FROM universe_nodes WHERE profile_id = ?').get(profileId) as { c: number }).c;
  if (count > 0) return { created: 0 };

  const now = new Date().toISOString();
  let created = 0;

  runInSqliteTx(() => {
    const insertNode = db.prepare(`
      INSERT INTO universe_nodes (
        id, profile_id, node_kind, star_type, domain_id, personality_layer, parent_id,
        pos_x, pos_y, pos_z, visual_size, visual_brightness, visual_color, visual_glow, orbit_speed,
        privacy_scope, source_kind, source_ref_id, verification_status, archived, version,
        payload_enc, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?)
    `);
    const insertEdge = db.prepare(`
      INSERT INTO universe_edges (
        id, profile_id, source_id, target_id, relation_kind, weight, label_enc,
        verification_status, source_kind, archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `);

    const galaxyIds: Record<string, string> = {};
    for (const gal of DEFAULT_GALAXIES) {
      const gid = makeNodeId(profileId, gal.idSuffix);
      galaxyIds[gal.idSuffix] = gid;
      const payload: StoredNodePayload = {
        title: gal.title,
        description: gal.description,
        notes: 'Структурная галактика DEEP SOLO. Наполняется постепенно через диалог, записи и события.',
        tags: ['galaxy', 'solo'],
        evidenceBasis: 'Архитектурная структура 18 доменов DEEP SOLO',
        confidence: 'user_confirmed',
        history: [{ at: now, action: 'Создана структурная галактика' }],
      };
      insertNode.run(
        gid, profileId, 'galaxy', null, gal.domains[0], null, null,
        gal.x, gal.y, 0, 2.2, 0.96, gal.color, 1.0, 0.04,
        'private', 'manual', gal.idSuffix, 'confirmed',
        encryptSensitive(JSON.stringify(payload)) || '{}', now, now
      );
      created += 1;

      // Create the 3 domain star systems orbiting each galaxy
      gal.domains.forEach((domainId, idx) => {
        const meta = SOLO_DOMAINS_18.find((d) => d.id === domainId)!;
        const angle = (idx / gal.domains.length) * Math.PI * 2 - Math.PI / 2;
        const sysId = makeNodeId(profileId, `sys_${domainId}`);
        const sysPayload: StoredNodePayload = {
          title: meta.label,
          description: meta.description,
          notes: '',
          tags: ['domain', domainId],
          evidenceBasis: 'Домен DEEP SOLO',
          confidence: 'user_confirmed',
          history: [{ at: now, action: 'Создана звёздная система домена' }],
        };
        insertNode.run(
          sysId, profileId, 'system', null, domainId, null, gid,
          Math.round(gal.x + Math.cos(angle) * 112),
          Math.round(gal.y + Math.sin(angle) * 92),
          0, 1.35, 0.88, meta.color, 0.82, 0.08,
          'private', 'manual', domainId, 'confirmed',
          encryptSensitive(JSON.stringify(sysPayload)) || '{}', now, now
        );
        insertEdge.run(
          `ue_${profileId.slice(0, 10)}_sys_${domainId}`,
          profileId, gid, sysId, 'belongs_to', 1, encryptSensitive('содержит'), 'confirmed', 'manual', now, now
        );
        created += 1;
      });
    }

    // Create 9 Personality Constellations around the central Personal Dynamics galaxy
    const centerGalId = galaxyIds.gal_dynamics;
    PERSONALITY_LAYERS_9.forEach((layer, idx) => {
      const angle = (idx / PERSONALITY_LAYERS_9.length) * Math.PI * 2;
      const cId = makeNodeId(profileId, `con_${layer.id}`);
      const cPayload: StoredNodePayload = {
        title: layer.ruLabel,
        description: `${layer.label} — ${layer.description}`,
        notes: 'Слой созвездия личности (не фиксированный тип и не оценка).',
        tags: ['constellation', layer.id],
        evidenceBasis: 'Архитектура DEEP PERSONALITY CONSTELLATIONS',
        confidence: 'user_confirmed',
        history: [{ at: now, action: 'Создано созвездие слоя личности' }],
      };
      insertNode.run(
        cId, profileId, 'constellation', null, 'deep_personality_dynamics', layer.id, centerGalId,
        Math.round(Math.cos(angle) * 175),
        Math.round(Math.sin(angle) * 145),
        idx * 4, 1.18, 0.84, layer.color, 0.78, 0.06,
        'private', 'manual', layer.id, 'confirmed',
        encryptSensitive(JSON.stringify(cPayload)) || '{}', now, now
      );
      insertEdge.run(
        `ue_${profileId.slice(0, 10)}_con_${layer.id}`,
        profileId, centerGalId, cId, 'belongs_to', 0.9, encryptSensitive('слой личности'), 'confirmed', 'manual', now, now
      );
      created += 1;
    });

    // Link galaxies lightly into a cohesive orbital web
    const ringOrder = ['gal_identity', 'gal_psyche', 'gal_time', 'gal_direction', 'gal_world'];
    for (let i = 0; i < ringOrder.length; i++) {
      const a = galaxyIds[ringOrder[i]];
      const b = galaxyIds[ringOrder[(i + 1) % ringOrder.length]];
      insertEdge.run(
        `ue_${profileId.slice(0, 10)}_ring_${i}`,
        profileId, a, b, 'resonates', 0.5, encryptSensitive('взаимосвязь'), 'reported', 'manual', now, now
      );
    }
  });

  logAudit(profileId, 'web', 'UNIVERSE_BOOTSTRAPPED', `Инициализирована структура DEEP UNIVERSE (${created} узлов)`);
  return { created };
}

function insertManualNode(profileId: string, input: {
  nodeKind?: UniverseNodeKind;
  starType?: UniverseStarType | null;
  domainId?: SoloDomain18Id | null;
  personalityLayer?: PersonalityLayerId | null;
  parentId?: string | null;
  posX?: number;
  posY?: number;
  posZ?: number;
  visualSize?: number;
  visualBrightness?: number;
  visualColor?: string;
  visualGlow?: number;
  orbitSpeed?: number;
  privacyScope?: UniversePrivacyScope;
  sourceKind?: UniverseSourceKind;
  sourceRefId?: string | null;
  verificationStatus?: UniverseVerificationStatus;
  title: string;
  description?: string;
  notes?: string;
  tags?: string[];
  evidenceBasis?: string;
  confidence?: StoredNodePayload['confidence'];
  validUntil?: string | null;
  isPrivateFolder?: boolean;
  connectToNodeIds?: string[];
}): UniverseNode {
  const now = new Date().toISOString();
  const id = `un_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const kind: UniverseNodeKind = input.nodeKind || 'star';
  const starMeta = input.starType ? UNIVERSE_STAR_TYPES_15.find((s) => s.id === input.starType) : null;
  const domainMeta = input.domainId ? SOLO_DOMAINS_18.find((d) => d.id === input.domainId) : null;

  let baseX = Number.isFinite(input.posX) ? Number(input.posX) : (Math.random() - 0.5) * 440;
  let baseY = Number.isFinite(input.posY) ? Number(input.posY) : (Math.random() - 0.5) * 320;
  if (input.parentId && !Number.isFinite(input.posX)) {
    const parentRow = db
      .prepare('SELECT pos_x, pos_y FROM universe_nodes WHERE id = ? AND profile_id = ?')
      .get(input.parentId, profileId) as { pos_x: number; pos_y: number } | undefined;
    if (parentRow) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 56 + Math.random() * 58;
      baseX = Math.round(parentRow.pos_x + Math.cos(ang) * dist);
      baseY = Math.round(parentRow.pos_y + Math.sin(ang) * dist);
    }
  }

  const payload: StoredNodePayload = {
    title: input.title.trim(),
    description: (input.description || '').trim(),
    notes: (input.notes || '').trim(),
    tags: Array.isArray(input.tags) ? input.tags.map(String).filter(Boolean).slice(0, 16) : [],
    evidenceBasis: (input.evidenceBasis || '').trim(),
    confidence: input.confidence || (input.verificationStatus === 'confirmed' ? 'user_confirmed' : 'unspecified'),
    validUntil: input.validUntil ?? null,
    isPrivateFolder: Boolean(input.isPrivateFolder),
    history: [{ at: now, action: `Создано (${kind})`, note: input.sourceKind || 'manual' }],
  };

  runInSqliteTx(() => {
    db.prepare(`
      INSERT INTO universe_nodes (
        id, profile_id, node_kind, star_type, domain_id, personality_layer, parent_id,
        pos_x, pos_y, pos_z, visual_size, visual_brightness, visual_color, visual_glow, orbit_speed,
        privacy_scope, source_kind, source_ref_id, verification_status, archived, version,
        payload_enc, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?)
    `).run(
      id,
      profileId,
      kind,
      input.starType ?? (kind === 'star' ? 'personal_note' : null),
      input.domainId ?? null,
      input.personalityLayer ?? null,
      input.parentId ?? null,
      baseX,
      baseY,
      Number.isFinite(input.posZ) ? Number(input.posZ) : 0,
      Math.max(0.5, Math.min(3.2, Number(input.visualSize ?? (kind === 'folder' || kind === 'branch' ? 0.95 : 1.0)))),
      Math.max(0.3, Math.min(1, Number(input.visualBrightness ?? 0.85))),
      input.visualColor || starMeta?.color || domainMeta?.color || '#7db1ff',
      Math.max(0.2, Math.min(1.2, Number(input.visualGlow ?? starMeta?.glow ?? 0.72))),
      Math.max(0, Math.min(1, Number(input.orbitSpeed ?? 0.14))),
      input.privacyScope || 'private',
      input.sourceKind || 'manual',
      input.sourceRefId ?? null,
      input.verificationStatus || 'reported',
      encryptSensitive(JSON.stringify(payload)) || '{}',
      now,
      now
    );

    if (input.parentId) {
      const parentExists = db.prepare('SELECT id FROM universe_nodes WHERE id = ? AND profile_id = ?').get(input.parentId, profileId);
      if (parentExists) {
        db.prepare(`
          INSERT INTO universe_edges (
            id, profile_id, source_id, target_id, relation_kind, weight, label_enc,
            verification_status, source_kind, archived, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, 0, ?, ?)
        `).run(
          `ue_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          profileId,
          input.parentId,
          id,
          kind === 'branch' ? 'branch_of' : 'belongs_to',
          encryptSensitive(kind === 'branch' ? 'ветвь' : 'внутри'),
          'confirmed',
          input.sourceKind || 'manual',
          now,
          now
        );
      }
    }

    for (const extraTargetId of input.connectToNodeIds || []) {
      if (extraTargetId === id) continue;
      const targetExists = db.prepare('SELECT id FROM universe_nodes WHERE id = ? AND profile_id = ?').get(extraTargetId, profileId);
      if (targetExists) {
        db.prepare(`
          INSERT INTO universe_edges (
            id, profile_id, source_id, target_id, relation_kind, weight, label_enc,
            verification_status, source_kind, archived, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'cross_context', 0.85, ?, 'reported', 'manual', 0, ?, ?)
        `).run(
          `ue_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
          profileId,
          id,
          extraTargetId,
          encryptSensitive('связанный контекст'),
          now,
          now
        );
      }
    }
  });

  const saved = db.prepare('SELECT * FROM universe_nodes WHERE id = ? AND profile_id = ?').get(id, profileId) as Record<string, unknown>;
  return mapNodeRow(saved);
}

universeRouter.get('/bootstrap', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    const boot = ensureUniverseBootstrapped(profile.id);
    const totalNodes = (db.prepare('SELECT count(id) AS c FROM universe_nodes WHERE profile_id = ? AND archived = 0').get(profile.id) as { c: number }).c;
    const totalEdges = (db.prepare('SELECT count(id) AS c FROM universe_edges WHERE profile_id = ? AND archived = 0').get(profile.id) as { c: number }).c;
    const antinomiesCount = (db.prepare('SELECT count(id) AS c FROM universe_antinomies WHERE profile_id = ? AND archived = 0').get(profile.id) as { c: number }).c;
    const pendingProposals = (db.prepare("SELECT count(id) AS c FROM universe_proposals WHERE profile_id = ? AND status = 'pending'").get(profile.id) as { c: number }).c;
    res.json({
      created: boot.created,
      totalNodes,
      totalEdges,
      antinomiesCount,
      pendingProposals,
      preferences: loadPreferences(profile.id),
      domains: SOLO_DOMAINS_18,
      personalityLayers: PERSONALITY_LAYERS_9,
      starTypes: UNIVERSE_STAR_TYPES_15,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка инициализации DEEP UNIVERSE.');
  }
});

universeRouter.get('/graph', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    ensureUniverseBootstrapped(profile.id);

    const includeArchived = req.query.includeArchived === 'true';
    const domainId = typeof req.query.domainId === 'string' && req.query.domainId ? req.query.domainId : undefined;
    const layer = typeof req.query.layer === 'string' && req.query.layer ? req.query.layer : undefined;
    const starType = typeof req.query.starType === 'string' && req.query.starType ? req.query.starType : undefined;
    const parentId = typeof req.query.parentId === 'string' && req.query.parentId ? req.query.parentId : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const limit = Math.max(1, Math.min(2500, Number(req.query.limit || 800)));
    const offset = Math.max(0, Number(req.query.offset || 0));

    const minX = req.query.minX !== undefined ? Number(req.query.minX) : null;
    const maxX = req.query.maxX !== undefined ? Number(req.query.maxX) : null;
    const minY = req.query.minY !== undefined ? Number(req.query.minY) : null;
    const maxY = req.query.maxY !== undefined ? Number(req.query.maxY) : null;

    const clauses: string[] = ['profile_id = ?'];
    const args: Array<string | number> = [profile.id];
    if (!includeArchived) clauses.push('archived = 0');
    if (domainId) {
      clauses.push('domain_id = ?');
      args.push(domainId);
    }
    if (layer) {
      clauses.push('personality_layer = ?');
      args.push(layer);
    }
    if (starType) {
      clauses.push('star_type = ?');
      args.push(starType);
    }
    if (parentId) {
      clauses.push('(parent_id = ? OR id = ?)');
      args.push(parentId, parentId);
    }
    if (minX !== null && Number.isFinite(minX) && maxX !== null && Number.isFinite(maxX)) {
      clauses.push('pos_x >= ? AND pos_x <= ?');
      args.push(minX, maxX);
    }
    if (minY !== null && Number.isFinite(minY) && maxY !== null && Number.isFinite(maxY)) {
      clauses.push('pos_y >= ? AND pos_y <= ?');
      args.push(minY, maxY);
    }

    const totalMatching = (
      db.prepare(`SELECT count(id) AS c FROM universe_nodes WHERE ${clauses.join(' AND ')}`).get(...args) as { c: number }
    ).c;

    let nodes: UniverseNode[] = [];
    let searchTotal = totalMatching;
    let searchTruncated = false;

    if (search) {
      // Encrypted payloads must be decrypted before matching; scan in chunks so graphs >2,500 nodes remain searchable.
      const MAX_SEARCH_SCAN = 15_000;
      const CHUNK = 1000;
      const stmt = db.prepare(
        `SELECT * FROM universe_nodes WHERE ${clauses.join(' AND ')} ORDER BY node_kind ASC, created_at ASC LIMIT ? OFFSET ?`
      );
      const matched: UniverseNode[] = [];
      let scanned = 0;
      while (scanned < Math.min(totalMatching, MAX_SEARCH_SCAN)) {
        const batch = stmt.all(...args, CHUNK, scanned) as Array<Record<string, unknown>>;
        if (batch.length === 0) break;
        scanned += batch.length;
        for (const row of batch) {
          const n = mapNodeRow(row);
          if (
            n.title.toLowerCase().includes(search) ||
            n.description.toLowerCase().includes(search) ||
            n.notes.toLowerCase().includes(search) ||
            n.tags.some((t) => t.toLowerCase().includes(search))
          ) {
            matched.push(n);
          }
        }
        if (batch.length < CHUNK) break;
      }
      searchTotal = matched.length;
      nodes = matched.slice(offset, offset + limit);
      searchTruncated = offset + nodes.length < matched.length || totalMatching > MAX_SEARCH_SCAN;
    } else {
      const nodeRows = db
        .prepare(`SELECT * FROM universe_nodes WHERE ${clauses.join(' AND ')} ORDER BY node_kind ASC, created_at ASC LIMIT ? OFFSET ?`)
        .all(...args, limit, offset) as Array<Record<string, unknown>>;
      nodes = nodeRows.map(mapNodeRow);
    }

    const nodeIdSet = new Set(nodes.map((n) => n.id));
    const edgeRows = db
      .prepare(`SELECT * FROM universe_edges WHERE profile_id = ? ${includeArchived ? '' : 'AND archived = 0'}`)
      .all(profile.id) as Array<Record<string, unknown>>;
    const edges = edgeRows
      .map(mapEdgeRow)
      .filter((e) => nodeIdSet.has(e.sourceId) && nodeIdSet.has(e.targetId));

    const antinomyRows = db
      .prepare(`SELECT * FROM universe_antinomies WHERE profile_id = ? ${includeArchived ? '' : 'AND archived = 0'} ORDER BY updated_at DESC`)
      .all(profile.id) as Array<Record<string, unknown>>;

    res.json({
      nodes,
      edges,
      antinomies: antinomyRows.map(mapAntinomyRow),
      totalCount: search ? searchTotal : totalMatching,
      truncated: search ? searchTruncated : offset + nodes.length < totalMatching,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки графа DEEP UNIVERSE.');
  }
});

universeRouter.get('/nodes/:id', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    const row = db
      .prepare('SELECT * FROM universe_nodes WHERE id = ? AND profile_id = ?')
      .get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Объект вселенной не найден.' });
      return;
    }
    const edgeRows = db
      .prepare('SELECT * FROM universe_edges WHERE profile_id = ? AND (source_id = ? OR target_id = ?) AND archived = 0')
      .all(profile.id, req.params.id, req.params.id) as Array<Record<string, unknown>>;
    const antinomyRows = db
      .prepare('SELECT * FROM universe_antinomies WHERE profile_id = ? AND (pole_a_node_id = ? OR pole_b_node_id = ?) AND archived = 0')
      .all(profile.id, req.params.id, req.params.id) as Array<Record<string, unknown>>;
    res.json({
      node: mapNodeRow(row),
      edges: edgeRows.map(mapEdgeRow),
      antinomies: antinomyRows.map(mapAntinomyRow),
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки объекта вселенной.');
  }
});

universeRouter.post('/nodes', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    ensureUniverseBootstrapped(profile.id);
    const body = (req.body || {}) as Partial<UniverseNode> & { connectToNodeIds?: string[] };
    if (!body.title?.trim()) {
      res.status(400).json({ code: 'INVALID_NODE', message: 'Укажите название объекта вселенной.' });
      return;
    }
    const node = insertManualNode(profile.id, {
      ...body,
      title: body.title.trim(),
    });
    logAudit(profile.id, 'web', 'UNIVERSE_NODE_CREATED', `Создан объект ${node.nodeKind}: ${node.id}`);
    res.status(201).json(node);
  } catch (err) {
    sendError(res, err, 'Ошибка создания объекта вселенной.');
  }
});

universeRouter.patch('/nodes/:id', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    const row = db
      .prepare('SELECT * FROM universe_nodes WHERE id = ? AND profile_id = ?')
      .get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Объект вселенной не найден.' });
      return;
    }
    const cur = mapNodeRow(row);
    const body = (req.body || {}) as Partial<UniverseNode>;
    const now = new Date().toISOString();

    const nextPayload: StoredNodePayload = {
      title: typeof body.title === 'string' && body.title.trim() ? body.title.trim() : cur.title,
      description: typeof body.description === 'string' ? body.description.trim() : cur.description,
      notes: typeof body.notes === 'string' ? body.notes.trim() : cur.notes,
      tags: Array.isArray(body.tags) ? body.tags.map(String).filter(Boolean).slice(0, 16) : cur.tags,
      evidenceBasis: typeof body.evidenceBasis === 'string' ? body.evidenceBasis.trim() : cur.evidenceBasis,
      confidence: body.confidence || cur.confidence,
      validUntil: body.validUntil !== undefined ? body.validUntil : cur.validUntil,
      isPrivateFolder: body.isPrivateFolder !== undefined ? Boolean(body.isPrivateFolder) : cur.isPrivateFolder,
      history: [...cur.history.slice(-24), { at: now, action: 'Обновлено пользователем' }],
    };

    db.prepare(`
      UPDATE universe_nodes SET
        node_kind = ?, star_type = ?, domain_id = ?, personality_layer = ?, parent_id = ?,
        pos_x = ?, pos_y = ?, pos_z = ?,
        visual_size = ?, visual_brightness = ?, visual_color = ?, visual_glow = ?, orbit_speed = ?,
        privacy_scope = ?, verification_status = ?, archived = ?, version = version + 1,
        payload_enc = ?, updated_at = ?
      WHERE id = ? AND profile_id = ?
    `).run(
      body.nodeKind || cur.nodeKind,
      body.starType !== undefined ? body.starType : cur.starType ?? null,
      body.domainId !== undefined ? body.domainId : cur.domainId ?? null,
      body.personalityLayer !== undefined ? body.personalityLayer : cur.personalityLayer ?? null,
      body.parentId !== undefined ? body.parentId : cur.parentId ?? null,
      Number.isFinite(body.posX) ? Number(body.posX) : cur.posX,
      Number.isFinite(body.posY) ? Number(body.posY) : cur.posY,
      Number.isFinite(body.posZ) ? Number(body.posZ) : cur.posZ,
      Number.isFinite(body.visualSize) ? Math.max(0.5, Math.min(3.2, Number(body.visualSize))) : cur.visualSize,
      Number.isFinite(body.visualBrightness) ? Math.max(0.3, Math.min(1, Number(body.visualBrightness))) : cur.visualBrightness,
      typeof body.visualColor === 'string' && body.visualColor ? body.visualColor : cur.visualColor,
      Number.isFinite(body.visualGlow) ? Math.max(0.2, Math.min(1.2, Number(body.visualGlow))) : cur.visualGlow,
      Number.isFinite(body.orbitSpeed) ? Math.max(0, Math.min(1, Number(body.orbitSpeed))) : cur.orbitSpeed,
      body.privacyScope || cur.privacyScope,
      body.verificationStatus || cur.verificationStatus,
      body.archived !== undefined ? (body.archived ? 1 : 0) : cur.archived ? 1 : 0,
      encryptSensitive(JSON.stringify(nextPayload)) || '{}',
      now,
      cur.id,
      profile.id
    );

    const updated = db.prepare('SELECT * FROM universe_nodes WHERE id = ? AND profile_id = ?').get(cur.id, profile.id) as Record<string, unknown>;
    res.json(mapNodeRow(updated));
  } catch (err) {
    sendError(res, err, 'Ошибка обновления объекта вселенной.');
  }
});

universeRouter.delete('/nodes/:id', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    const hard = req.query.hard === 'true';
    const existing = db.prepare('SELECT id FROM universe_nodes WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id);
    if (!existing) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Объект вселенной не найден.' });
      return;
    }
    if (hard) {
      const now = new Date().toISOString();
      runInSqliteTx(() => {
        db.prepare('DELETE FROM universe_edges WHERE profile_id = ? AND (source_id = ? OR target_id = ?)').run(profile.id, req.params.id, req.params.id);
        db.prepare('UPDATE universe_antinomies SET pole_a_node_id = NULL, updated_at = ? WHERE profile_id = ? AND pole_a_node_id = ?').run(now, profile.id, req.params.id);
        db.prepare('UPDATE universe_antinomies SET pole_b_node_id = NULL, updated_at = ? WHERE profile_id = ? AND pole_b_node_id = ?').run(now, profile.id, req.params.id);
        db.prepare('DELETE FROM universe_nodes WHERE id = ? AND profile_id = ?').run(req.params.id, profile.id);
      });
      logAudit(profile.id, 'web', 'UNIVERSE_NODE_DELETED', `Удалён объект ${req.params.id}`);
      res.json({ ok: true, id: req.params.id, hardDeleted: true });
      return;
    }
    const now = new Date().toISOString();
    runInSqliteTx(() => {
      db.prepare('UPDATE universe_nodes SET archived = 1, updated_at = ? WHERE id = ? AND profile_id = ?').run(now, req.params.id, profile.id);
      db.prepare('UPDATE universe_edges SET archived = 1, updated_at = ? WHERE profile_id = ? AND (source_id = ? OR target_id = ?)').run(now, profile.id, req.params.id, req.params.id);
    });
    logAudit(profile.id, 'web', 'UNIVERSE_NODE_ARCHIVED', `Архивирован объект ${req.params.id}`);
    res.json({ ok: true, id: req.params.id, archived: true, restorable: true });
  } catch (err) {
    sendError(res, err, 'Ошибка удаления/архивации объекта.');
  }
});

universeRouter.post('/nodes/:id/restore', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    const now = new Date().toISOString();
    const info = db
      .prepare('UPDATE universe_nodes SET archived = 0, updated_at = ? WHERE id = ? AND profile_id = ?')
      .run(now, req.params.id, profile.id);
    if (info.changes === 0) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Объект вселенной не найден.' });
      return;
    }
    db.prepare(`
      UPDATE universe_edges
      SET archived = 0, updated_at = ?
      WHERE profile_id = ?
        AND (source_id = ? OR target_id = ?)
        AND source_id IN (SELECT id FROM universe_nodes WHERE profile_id = ? AND archived = 0)
        AND target_id IN (SELECT id FROM universe_nodes WHERE profile_id = ? AND archived = 0)
    `).run(now, profile.id, req.params.id, req.params.id, profile.id, profile.id);
    const restored = db.prepare('SELECT * FROM universe_nodes WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as Record<string, unknown>;
    logAudit(profile.id, 'web', 'UNIVERSE_NODE_RESTORED', `Восстановлен объект ${req.params.id}`);
    res.json(mapNodeRow(restored));
  } catch (err) {
    sendError(res, err, 'Ошибка восстановления объекта.');
  }
});

universeRouter.post('/nodes/:id/merge', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    const { targetNodeId } = (req.body || {}) as { targetNodeId?: string };
    if (!targetNodeId || targetNodeId === req.params.id) {
      res.status(400).json({ code: 'INVALID_MERGE', message: 'Выберите другой целевой объект для объединения.' });
      return;
    }
    const srcRow = db.prepare('SELECT * FROM universe_nodes WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    const tgtRow = db.prepare('SELECT * FROM universe_nodes WHERE id = ? AND profile_id = ?').get(targetNodeId, profile.id) as Record<string, unknown> | undefined;
    if (!srcRow || !tgtRow) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Один из объектов для объединения не найден.' });
      return;
    }
    const src = mapNodeRow(srcRow);
    const tgt = mapNodeRow(tgtRow);
    const now = new Date().toISOString();

    runInSqliteTx(() => {
      db.prepare('DELETE FROM universe_edges WHERE profile_id = ? AND ((source_id = ? AND target_id = ?) OR (source_id = ? AND target_id = ?))').run(profile.id, src.id, tgt.id, tgt.id, src.id);
      db.prepare('UPDATE universe_edges SET source_id = ?, updated_at = ? WHERE profile_id = ? AND source_id = ? AND target_id != ?').run(tgt.id, now, profile.id, src.id, tgt.id);
      db.prepare('UPDATE universe_edges SET target_id = ?, updated_at = ? WHERE profile_id = ? AND target_id = ? AND source_id != ?').run(tgt.id, now, profile.id, src.id, tgt.id);
      // Remove duplicate edges with same (source_id, target_id, relation_kind) created by merge
      db.prepare(`
        DELETE FROM universe_edges WHERE profile_id = ? AND rowid NOT IN (
          SELECT MIN(rowid) FROM universe_edges WHERE profile_id = ? GROUP BY source_id, target_id, relation_kind
        )
      `).run(profile.id, profile.id);
      db.prepare('UPDATE universe_nodes SET parent_id = ?, updated_at = ? WHERE profile_id = ? AND parent_id = ?').run(tgt.id, now, profile.id, src.id);
      const mergedPayload: StoredNodePayload = {
        title: tgt.title,
        description: [tgt.description, src.description].filter(Boolean).join('\n\n'),
        notes: [tgt.notes, `Объединено с «${src.title}»: ${src.notes}`].filter(Boolean).join('\n'),
        tags: Array.from(new Set([...tgt.tags, ...src.tags])).slice(0, 16),
        evidenceBasis: tgt.evidenceBasis || src.evidenceBasis,
        confidence: tgt.confidence,
        validUntil: tgt.validUntil,
        isPrivateFolder: tgt.isPrivateFolder,
        history: [...tgt.history.slice(-20), { at: now, action: `Объединён с «${src.title}»` }],
      };
      db.prepare('UPDATE universe_nodes SET payload_enc = ?, version = version + 1, updated_at = ? WHERE id = ? AND profile_id = ?')
        .run(encryptSensitive(JSON.stringify(mergedPayload)) || '{}', now, tgt.id, profile.id);
      db.prepare('UPDATE universe_nodes SET archived = 1, updated_at = ? WHERE id = ? AND profile_id = ?').run(now, src.id, profile.id);
    });
    const updated = db.prepare('SELECT * FROM universe_nodes WHERE id = ? AND profile_id = ?').get(tgt.id, profile.id) as Record<string, unknown>;
    res.json({ ok: true, mergedInto: mapNodeRow(updated), archivedSourceId: src.id });
  } catch (err) {
    sendError(res, err, 'Ошибка объединения объектов.');
  }
});

universeRouter.post('/edges', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    const { sourceId, targetId, relationKind, label, weight, verificationStatus } = (req.body || {}) as {
      sourceId?: string;
      targetId?: string;
      relationKind?: UniverseRelationKind;
      label?: string;
      weight?: number;
      verificationStatus?: UniverseVerificationStatus;
    };
    if (!sourceId || !targetId || sourceId === targetId) {
      res.status(400).json({ code: 'INVALID_EDGE', message: 'Укажите два различных узла для создания связи.' });
      return;
    }
    const srcOk = db.prepare('SELECT id FROM universe_nodes WHERE id = ? AND profile_id = ?').get(sourceId, profile.id);
    const tgtOk = db.prepare('SELECT id FROM universe_nodes WHERE id = ? AND profile_id = ?').get(targetId, profile.id);
    if (!srcOk || !tgtOk) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Один из узлов связи не найден.' });
      return;
    }
    const id = `ue_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO universe_edges (
        id, profile_id, source_id, target_id, relation_kind, weight, label_enc,
        verification_status, source_kind, archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', 0, ?, ?)
    `).run(
      id,
      profile.id,
      sourceId,
      targetId,
      relationKind || 'resonates',
      Math.max(0.1, Math.min(3, Number(weight || 1))),
      label?.trim() ? encryptSensitive(label.trim()) : null,
      verificationStatus || 'reported',
      now,
      now
    );
    const row = db.prepare('SELECT * FROM universe_edges WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json(mapEdgeRow(row));
  } catch (err) {
    sendError(res, err, 'Ошибка создания связи.');
  }
});

universeRouter.delete('/edges/:id', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    db.prepare('DELETE FROM universe_edges WHERE id = ? AND profile_id = ?').run(req.params.id, profile.id);
    res.json({ ok: true, id: req.params.id });
  } catch (err) {
    sendError(res, err, 'Ошибка удаления связи.');
  }
});

universeRouter.post('/sync-existing', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    ensureUniverseBootstrapped(profile.id);
    let synced = 0;
    const hasRef = (kind: string, refId: string) =>
      Boolean(db.prepare('SELECT id FROM universe_nodes WHERE profile_id = ? AND source_kind = ? AND source_ref_id = ?').get(profile.id, kind, refId));

    const goals = listGoals(profile.id);
    for (const g of goals) {
      if (hasRef('goal', g.id)) continue;
      insertManualNode(profile.id, {
        nodeKind: 'star',
        starType: 'goal',
        domainId: 'deep_goals',
        personalityLayer: 'growth_potential',
        parentId: makeNodeId(profile.id, 'sys_deep_goals'),
        title: g.title,
        description: g.description || g.category,
        tags: ['goal', g.status],
        sourceKind: 'goal',
        sourceRefId: g.id,
        verificationStatus: 'confirmed',
      });
      synced += 1;
    }

    const fears = listFears(profile.id);
    for (const f of fears) {
      if (hasRef('fear', f.id)) continue;
      insertManualNode(profile.id, {
        nodeKind: 'star',
        starType: 'emotion',
        domainId: 'deep_stress_coping',
        personalityLayer: 'inner_conflicts',
        parentId: makeNodeId(profile.id, 'sys_deep_stress_coping'),
        title: f.name,
        description: f.origin || f.actionsTaken || 'Отмеченный страх / напряжение',
        tags: ['fear'],
        sourceKind: 'fear',
        sourceRefId: f.id,
        verificationStatus: 'reported',
      });
      synced += 1;
    }

    const mindRows = db.prepare('SELECT id, category, payload_enc FROM mind_nodes WHERE profile_id = ?').all(profile.id) as Array<{
      id: string;
      category: string;
      payload_enc: string;
    }>;
    for (const mr of mindRows) {
      if (hasRef('mind_node', mr.id)) continue;
      const dec = decryptSensitive(mr.payload_enc);
      if (!dec) continue;
      try {
        const obj = JSON.parse(dec) as { title?: string; description?: string };
        insertManualNode(profile.id, {
          nodeKind: 'star',
          starType: mr.category === 'value' ? 'value' : mr.category === 'resource' ? 'resource' : 'observation',
          domainId: 'deep_mind',
          personalityLayer: 'core_identity',
          parentId: makeNodeId(profile.id, 'sys_deep_mind'),
          title: obj.title || 'Узел DEEP MIND',
          description: obj.description || '',
          tags: ['mind', mr.category],
          sourceKind: 'mind_node',
          sourceRefId: mr.id,
          verificationStatus: 'reported',
        });
        synced += 1;
      } catch {
        // Skip invalid payload
      }
    }

    const lifeRows = db.prepare('SELECT id, date, payload_enc FROM life_events WHERE profile_id = ?').all(profile.id) as Array<{
      id: string;
      date: string;
      payload_enc: string;
    }>;
    for (const lr of lifeRows) {
      if (hasRef('life_event', lr.id)) continue;
      const dec = decryptSensitive(lr.payload_enc);
      if (!dec) continue;
      try {
        const obj = JSON.parse(dec) as { title?: string; reflection?: string; category?: string };
        insertManualNode(profile.id, {
          nodeKind: 'event',
          starType: 'event',
          domainId: 'deep_experiences',
          personalityLayer: 'personal_trajectory',
          parentId: makeNodeId(profile.id, 'sys_deep_experiences'),
          title: obj.title || `Событие ${lr.date}`,
          description: obj.reflection || '',
          tags: ['life', obj.category || 'event', lr.date],
          sourceKind: 'life_event',
          sourceRefId: lr.id,
          verificationStatus: 'reported',
        });
        synced += 1;
      } catch {
        // Skip invalid payload
      }
    }

    const capRows = db.prepare('SELECT id, moment_date, payload_enc FROM memory_capsules WHERE profile_id = ?').all(profile.id) as Array<{
      id: string;
      moment_date: string;
      payload_enc: string;
    }>;
    for (const cr of capRows) {
      if (hasRef('memory_capsule', cr.id)) continue;
      const dec = decryptSensitive(cr.payload_enc);
      if (!dec) continue;
      try {
        const obj = JSON.parse(dec) as { title?: string; thoughtText?: string; lessonLearned?: string };
        insertManualNode(profile.id, {
          nodeKind: 'experience',
          starType: 'memory',
          domainId: 'deep_history',
          personalityLayer: 'personal_trajectory',
          parentId: makeNodeId(profile.id, 'sys_deep_history'),
          title: obj.title || `Воспоминание ${cr.moment_date}`,
          description: [obj.thoughtText, obj.lessonLearned].filter(Boolean).join('\n'),
          tags: ['memory_capsule', cr.moment_date],
          sourceKind: 'memory_capsule',
          sourceRefId: cr.id,
          verificationStatus: 'confirmed',
        });
        synced += 1;
      } catch {
        // Skip invalid payload
      }
    }

    const reports = listReports(profile.id).slice(0, 3);
    for (const rep of reports) {
      if (hasRef('report', rep.id)) continue;
      insertManualNode(profile.id, {
        nodeKind: 'star',
        starType: 'observation',
        domainId: 'deep_personality_dynamics',
        personalityLayer: 'personal_trajectory',
        parentId: makeNodeId(profile.id, 'sys_deep_personality_dynamics'),
        title: rep.headline || 'Аналитический отчёт',
        description: rep.leadSummary || '',
        tags: ['report'],
        sourceKind: 'report',
        sourceRefId: rep.id,
        verificationStatus: 'inferred',
      });
      synced += 1;
    }

    logAudit(profile.id, 'web', 'UNIVERSE_SYNCED', `Синхронизировано существующих записей: ${synced}`);
    res.json({ ok: true, synced });
  } catch (err) {
    sendError(res, err, 'Ошибка синхронизации данных с DEEP UNIVERSE.');
  }
});

// Antinomies CRUD
universeRouter.get('/antinomies', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    const rows = db
      .prepare('SELECT * FROM universe_antinomies WHERE profile_id = ? AND archived = 0 ORDER BY updated_at DESC')
      .all(profile.id) as Array<Record<string, unknown>>;
    res.json(rows.map(mapAntinomyRow));
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки антиномий.');
  }
});

universeRouter.post('/antinomies', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    ensureUniverseBootstrapped(profile.id);
    const body = (req.body || {}) as Partial<UniverseAntinomy>;
    if (!body.title?.trim() || !body.poleALabel?.trim() || !body.poleBLabel?.trim()) {
      res.status(400).json({ code: 'INVALID_ANTINOMY', message: 'Укажите название антиномии и оба полюса напряжения.' });
      return;
    }

    const now = new Date().toISOString();
    const id = `ant_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const conflictConstellationId = makeNodeId(profile.id, 'con_inner_conflicts');

    let poleANodeId = body.poleANodeId || null;
    let poleBNodeId = body.poleBNodeId || null;
    if (!poleANodeId) {
      const aNode = insertManualNode(profile.id, {
        nodeKind: 'star',
        starType: 'antinomy',
        domainId: 'deep_personality_dynamics',
        personalityLayer: 'inner_conflicts',
        parentId: conflictConstellationId,
        title: body.poleALabel.trim(),
        description: `Полюс A антиномии «${body.title.trim()}»`,
        tags: ['antinomy', 'pole_a', body.antinomyType || 'internal'],
        visualColor: '#c4b5fd',
        sourceKind: 'manual',
        verificationStatus: body.verificationStatus || 'reported',
      });
      poleANodeId = aNode.id;
    }
    if (!poleBNodeId) {
      const bNode = insertManualNode(profile.id, {
        nodeKind: 'star',
        starType: 'antinomy',
        domainId: 'deep_personality_dynamics',
        personalityLayer: 'inner_conflicts',
        parentId: conflictConstellationId,
        title: body.poleBLabel.trim(),
        description: `Полюс B антиномии «${body.title.trim()}»`,
        tags: ['antinomy', 'pole_b', body.antinomyType || 'internal'],
        visualColor: '#93c5fd',
        sourceKind: 'manual',
        verificationStatus: body.verificationStatus || 'reported',
      });
      poleBNodeId = bNode.id;
    }

    const edgeId = `ue_ant_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    db.prepare(`
      INSERT INTO universe_edges (
        id, profile_id, source_id, target_id, relation_kind, weight, label_enc,
        verification_status, source_kind, archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'antinomy_pair', 1.4, ?, ?, 'manual', 0, ?, ?)
    `).run(edgeId, profile.id, poleANodeId, poleBNodeId, encryptSensitive(body.title.trim()), body.verificationStatus || 'reported', now, now);

    const payload = {
      title: body.title.trim(),
      poleALabel: body.poleALabel.trim(),
      poleBLabel: body.poleBLabel.trim(),
      summary: (body.summary || '').trim(),
      contexts: Array.isArray(body.contexts) ? body.contexts.map(String).filter(Boolean) : [],
      evidence: Array.isArray(body.evidence) ? body.evidence.map(String).filter(Boolean) : [],
      counterevidence: Array.isArray(body.counterevidence) ? body.counterevidence.map(String).filter(Boolean) : [],
      alternativeExplanations: Array.isArray(body.alternativeExplanations) ? body.alternativeExplanations.map(String).filter(Boolean) : [],
      timeline: [{ at: now, state: body.status || 'exploring', note: 'Антиномия зафиксирована как естественное напряжение для исследования.' }],
      verificationStatus: body.verificationStatus || 'reported',
      confidence: body.confidence || 'unspecified',
      validUntil: body.validUntil ?? null,
    };

    db.prepare(`
      INSERT INTO universe_antinomies (
        id, profile_id, antinomy_type, pole_a_node_id, pole_b_node_id, status, archived,
        payload_enc, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
    `).run(
      id,
      profile.id,
      body.antinomyType || 'internal',
      poleANodeId,
      poleBNodeId,
      body.status || 'exploring',
      encryptSensitive(JSON.stringify(payload)) || '{}',
      now,
      now
    );

    const saved = db.prepare('SELECT * FROM universe_antinomies WHERE id = ?').get(id) as Record<string, unknown>;
    logAudit(profile.id, 'web', 'ANTINOMY_CREATED', `Создана антиномия ${id}`);
    res.status(201).json(mapAntinomyRow(saved));
  } catch (err) {
    sendError(res, err, 'Ошибка создания антиномии.');
  }
});

universeRouter.patch('/antinomies/:id', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    const row = db
      .prepare('SELECT * FROM universe_antinomies WHERE id = ? AND profile_id = ?')
      .get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Антиномия не найдена.' });
      return;
    }
    const cur = mapAntinomyRow(row);
    const body = (req.body || {}) as Partial<UniverseAntinomy> & { timelineNote?: string };
    const now = new Date().toISOString();
    const nextTimeline = [...cur.timeline];
    if (body.timelineNote?.trim() || (body.status && body.status !== cur.status)) {
      nextTimeline.push({
        at: now,
        state: body.status || cur.status,
        note: body.timelineNote?.trim() || `Статус обновлён: ${body.status}`,
      });
    }

    const payload = {
      title: body.title?.trim() || cur.title,
      poleALabel: body.poleALabel?.trim() || cur.poleALabel,
      poleBLabel: body.poleBLabel?.trim() || cur.poleBLabel,
      summary: body.summary !== undefined ? body.summary.trim() : cur.summary,
      contexts: Array.isArray(body.contexts) ? body.contexts.map(String).filter(Boolean) : cur.contexts,
      evidence: Array.isArray(body.evidence) ? body.evidence.map(String).filter(Boolean) : cur.evidence,
      counterevidence: Array.isArray(body.counterevidence) ? body.counterevidence.map(String).filter(Boolean) : cur.counterevidence,
      alternativeExplanations: Array.isArray(body.alternativeExplanations) ? body.alternativeExplanations.map(String).filter(Boolean) : cur.alternativeExplanations,
      timeline: nextTimeline,
      verificationStatus: body.verificationStatus || cur.verificationStatus,
      confidence: body.confidence || cur.confidence,
      validUntil: body.validUntil !== undefined ? body.validUntil : cur.validUntil,
    };

    db.prepare(`
      UPDATE universe_antinomies SET antinomy_type = ?, status = ?, archived = ?, payload_enc = ?, updated_at = ?
      WHERE id = ? AND profile_id = ?
    `).run(
      body.antinomyType || cur.antinomyType,
      body.status || cur.status,
      body.archived !== undefined ? (body.archived ? 1 : 0) : cur.archived ? 1 : 0,
      encryptSensitive(JSON.stringify(payload)) || '{}',
      now,
      cur.id,
      profile.id
    );
    const updated = db.prepare('SELECT * FROM universe_antinomies WHERE id = ?').get(cur.id) as Record<string, unknown>;
    res.json(mapAntinomyRow(updated));
  } catch (err) {
    sendError(res, err, 'Ошибка обновления антиномии.');
  }
});

universeRouter.delete('/antinomies/:id', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    db.prepare('UPDATE universe_antinomies SET archived = 1, updated_at = ? WHERE id = ? AND profile_id = ?')
      .run(new Date().toISOString(), req.params.id, profile.id);
    res.json({ ok: true, id: req.params.id });
  } catch (err) {
    sendError(res, err, 'Ошибка архивации антиномии.');
  }
});

// Personality Constellations (9 layers)
universeRouter.get('/personality', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    ensureUniverseBootstrapped(profile.id);
    const rows = db
      .prepare('SELECT * FROM universe_nodes WHERE profile_id = ? AND archived = 0 ORDER BY updated_at DESC')
      .all(profile.id) as Array<Record<string, unknown>>;
    const nodes = rows.map(mapNodeRow);
    const layers = PERSONALITY_LAYERS_9.map((meta) => {
      const members = nodes.filter((n) => n.personalityLayer === meta.id && n.nodeKind !== 'constellation');
      const constellationNode = nodes.find((n) => n.nodeKind === 'constellation' && n.personalityLayer === meta.id) || null;
      return {
        ...meta,
        constellationNodeId: constellationNode?.id || null,
        itemCount: members.length,
        confirmedCount: members.filter((m) => m.verificationStatus === 'confirmed').length,
        items: members.slice(0, 20),
      };
    });
    res.json({
      layers,
      mechanisms: [
        { id: 'personality_mirror', title: 'PERSONALITY MIRROR', description: 'Сопоставление вашего самоописания и повторяющихся наблюдений без ярлыков.' },
        { id: 'blind_spots', title: 'BLIND SPOTS', description: 'Возможные слепые зоны — исключительно в статусе проверяемых гипотез.' },
        { id: 'unrecognized_patterns', title: 'UNRECOGNIZED PATTERNS', description: 'Повторяющиеся циклы между разными областями жизни.' },
        { id: 'self_vs_perception', title: 'SELF VS PERCEPTION', description: 'Различие между внутренним намерением и проявлением во внешней среде.' },
        { id: 'personality_evolution', title: 'PERSONALITY EVOLUTION', description: 'Как меняются стратегии, ценности и опоры по периодам.' },
        { id: 'context_switching', title: 'CONTEXT SWITCHING', description: 'Переключение способов быть в работе, близости, отдыхе и стрессе.' },
        { id: 'inner_dialogue', title: 'INNER DIALOGUE', description: 'Внутренние голоса и противоположные устремления.' },
        { id: 'potential_paths', title: 'POTENTIAL PATHS', description: 'Возможные траектории развития без навязанных целей.' },
      ],
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки созвездий личности.');
  }
});

// AI Core Proposals (strictly opt-in, hypothesis passport, user approval required!)
universeRouter.get('/proposals', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    const rows = db
      .prepare('SELECT * FROM universe_proposals WHERE profile_id = ? ORDER BY created_at DESC LIMIT 80')
      .all(profile.id) as Array<Record<string, unknown>>;
    res.json(rows.map(mapProposalRow));
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки предложений AI Core.');
  }
});

universeRouter.post('/proposals/generate', async (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    if (!resolveConsentGranted(profile.id, 'ai_dialogue')) {
      res.status(403).json({ code: 'CONSENT_REQUIRED', message: 'Для предложений AI Core требуется согласие ai_dialogue.' });
      return;
    }
    const config = resolveAiConfig();
    if (!config) {
      res.status(401).json({
        code: 'AI_NOT_CONFIGURED',
        message: 'Серверный ключ ИИ не настроен.',
        hint: 'Добавьте ключ Gemini/OpenAI-compatible в настройках сервера. Без ключа система не создаёт фиктивные гипотезы.',
      });
      return;
    }
    const epoch = getConsentEpoch(profile.id);
    const allowMemory = resolveConsentGranted(profile.id, 'memory_extraction');
    const answers = listAnswers(profile.id).slice(-20).map((a) => ({ domain: a.domainId, topic: a.topicTag, text: a.choiceLabel || a.textValue }));
    const goals = listGoals(profile.id).slice(-10).map((g) => ({ title: g.title, status: g.status }));
    const stars = allowMemory
      ? (db.prepare('SELECT * FROM universe_nodes WHERE profile_id = ? AND archived = 0 AND node_kind IN (\'star\',\'event\',\'experience\') ORDER BY updated_at DESC LIMIT 20')
          .all(profile.id) as Array<Record<string, unknown>>).map(mapNodeRow).map((n) => ({ id: n.id, title: n.title, domainId: n.domainId, status: n.verificationStatus }))
      : [];

    const userFocusPrompt =
      typeof (req.body as { prompt?: unknown } | undefined)?.prompt === 'string'
        ? String((req.body as { prompt: string }).prompt).trim().slice(0, 800)
        : '';

    const aiOut = await runGuardedAiJson<{
      proposals: Array<{
        proposalKind: UniverseProposalKind;
        title: string;
        description: string;
        supportingEvidence: string[];
        counterevidence: string[];
        alternativeExplanations: string[];
        confidence: 'low' | 'moderate';
        domainId?: SoloDomain18Id;
        personalityLayer?: PersonalityLayerId;
        starType?: UniverseStarType;
        antinomyType?: AntinomyType;
        poleALabel?: string;
        poleBLabel?: string;
      }>;
    }>({
      callerProfileId: profile.id,
      systemInstruction:
        'Ты — интеллектуальное ядро DEEP UNIVERSE. Предложи до 3 осторожных, проверяемых гипотез (новые звёзды, наблюдения или возможные антиномии). ЗАПРЕЩЕНО ставить диагнозы, создавать рейтинги личности или выдавать интерпретацию за факт. Для каждой гипотезы обязательно укажи supportingEvidence, counterevidence и alternativeExplanations.',
      invoke: (hardened) =>
        generateStructuredJson({
          config,
          systemInstruction: hardened,
          userPrompt: JSON.stringify({
            userFocus: userFocusPrompt ? sanitizeUntrustedData('user_focus_prompt', userFocusPrompt) : '',
            answers: sanitizeUntrustedData('answers', JSON.stringify(answers)),
            goals: sanitizeUntrustedData('goals', JSON.stringify(goals)),
            stars: sanitizeUntrustedData('universe_stars', JSON.stringify(stars)),
          }),
          jsonSchema: {
            type: 'object',
            required: ['proposals'],
            properties: {
              proposals: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['proposalKind', 'title', 'description', 'supportingEvidence', 'counterevidence', 'alternativeExplanations', 'confidence'],
                  properties: {
                    proposalKind: { type: 'string', enum: ['star', 'edge', 'antinomy', 'hypothesis', 'personality_observation'] },
                    title: { type: 'string' },
                    description: { type: 'string' },
                    supportingEvidence: { type: 'array', items: { type: 'string' } },
                    counterevidence: { type: 'array', items: { type: 'string' } },
                    alternativeExplanations: { type: 'array', items: { type: 'string' } },
                    confidence: { type: 'string', enum: ['low', 'moderate'] },
                    domainId: { type: 'string' },
                    personalityLayer: { type: 'string' },
                    starType: { type: 'string' },
                    antinomyType: { type: 'string' },
                    poleALabel: { type: 'string' },
                    poleBLabel: { type: 'string' },
                  },
                },
              },
            },
          },
          timeoutMs: 35000,
        }),
    });

    if (getConsentEpoch(profile.id) !== epoch || !resolveConsentGranted(profile.id, 'ai_dialogue')) {
      res.status(403).json({ code: 'CONSENT_EPOCH_STALE', message: 'Согласие изменилось во время генерации.' });
      return;
    }

    const now = new Date().toISOString();
    const validUntil = new Date(Date.now() + 30 * 86400_000).toISOString();
    const savedList: UniverseProposal[] = [];
    for (const p of (aiOut.proposals || []).slice(0, 3)) {
      const pid = `uprop_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const payload = {
        ...p,
        provenance: `AI Core (${config.model}) · эпоха согласий #${epoch}`,
        validUntil,
      };
      db.prepare(`
        INSERT INTO universe_proposals (id, profile_id, proposal_kind, status, consent_epoch, payload_enc, created_at, updated_at)
        VALUES (?, ?, ?, 'pending', ?, ?, ?, ?)
      `).run(pid, profile.id, p.proposalKind, epoch, encryptSensitive(JSON.stringify(payload)) || '{}', now, now);
      const row = db.prepare('SELECT * FROM universe_proposals WHERE id = ?').get(pid) as Record<string, unknown>;
      savedList.push(mapProposalRow(row));
    }
    logAudit(profile.id, 'web', 'UNIVERSE_AI_PROPOSALS', `Сформировано ${savedList.length} проверяемых предложений AI Core`);
    res.status(201).json(savedList);
  } catch (err) {
    sendError(res, err, 'Ошибка формирования предложений AI Core.');
  }
});

universeRouter.post('/proposals/:id/decide', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    const row = db
      .prepare('SELECT * FROM universe_proposals WHERE id = ? AND profile_id = ?')
      .get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Предложение не найдено.' });
      return;
    }
    const proposal = mapProposalRow(row);
    const { decision, userNote } = (req.body || {}) as { decision?: 'accept' | 'reject' | 'dispute'; userNote?: string };
    if (decision !== 'accept' && decision !== 'reject' && decision !== 'dispute') {
      res.status(400).json({ code: 'INVALID_DECISION', message: 'Укажите решение: accept, reject или dispute.' });
      return;
    }
    const status = decision === 'accept' ? 'accepted' : decision === 'reject' ? 'rejected' : 'disputed';
    const now = new Date().toISOString();
    let materializedNode: UniverseNode | null = null;

    runInSqliteTx(() => {
      db.prepare('UPDATE universe_proposals SET status = ?, updated_at = ? WHERE id = ? AND profile_id = ?')
        .run(status, now, proposal.id, profile.id);
      if (decision === 'accept') {
        ensureUniverseBootstrapped(profile.id);
        const targetParent = proposal.domainId
          ? makeNodeId(profile.id, `sys_${proposal.domainId}`)
          : proposal.personalityLayer
          ? makeNodeId(profile.id, `con_${proposal.personalityLayer}`)
          : makeNodeId(profile.id, 'sys_deep_personality_dynamics');
        materializedNode = insertManualNode(profile.id, {
          nodeKind: 'star',
          starType: proposal.starType || (proposal.proposalKind === 'antinomy' ? 'antinomy' : 'hypothesis'),
          domainId: proposal.domainId || 'deep_personality_dynamics',
          personalityLayer: proposal.personalityLayer || 'personal_trajectory',
          parentId: targetParent,
          title: proposal.title,
          description: proposal.description,
          notes: userNote?.trim() || 'Принято пользователем из предложений AI Core.',
          evidenceBasis: proposal.supportingEvidence.join('; '),
          confidence: proposal.confidence,
          validUntil: proposal.validUntil,
          sourceKind: 'ai_proposed',
          sourceRefId: proposal.id,
          verificationStatus: 'hypothesized',
        });
      }
    });
    logAudit(profile.id, 'web', 'UNIVERSE_PROPOSAL_DECIDED', `Предложение ${proposal.id} -> ${status}`);
    res.json({ ok: true, id: proposal.id, status, materializedNode });
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения решения по гипотезе.');
  }
});

// Visual preferences
universeRouter.get('/preferences', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    res.json(loadPreferences(profile.id));
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки настроек визуализации.');
  }
});

universeRouter.put('/preferences', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    const cur = loadPreferences(profile.id);
    const body = (req.body || {}) as Partial<UniversePreferences>;
    const now = new Date().toISOString();
    const next: UniversePreferences = {
      profileId: profile.id,
      visualQuality:
        body.visualQuality === 'cinematic' || body.visualQuality === 'balanced' || body.visualQuality === 'low_power'
          ? body.visualQuality
          : cur.visualQuality,
      immersiveMode: body.immersiveMode !== undefined ? Boolean(body.immersiveMode) : cur.immersiveMode,
      motionPaused: body.motionPaused !== undefined ? Boolean(body.motionPaused) : cur.motionPaused,
      starDensity: Number.isFinite(body.starDensity) ? Math.max(0.25, Math.min(1.5, Number(body.starDensity))) : cur.starDensity,
      nebulaIntensity: Number.isFinite(body.nebulaIntensity) ? Math.max(0, Math.min(1.2, Number(body.nebulaIntensity))) : cur.nebulaIntensity,
      accessibleListMode: body.accessibleListMode !== undefined ? Boolean(body.accessibleListMode) : cur.accessibleListMode,
      updatedAt: now,
    };
    db.prepare(`
      INSERT INTO universe_preferences (
        profile_id, visual_quality, immersive_mode, motion_paused, star_density, nebula_intensity, accessible_list_mode, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(profile_id) DO UPDATE SET
        visual_quality = excluded.visual_quality,
        immersive_mode = excluded.immersive_mode,
        motion_paused = excluded.motion_paused,
        star_density = excluded.star_density,
        nebula_intensity = excluded.nebula_intensity,
        accessible_list_mode = excluded.accessible_list_mode,
        updated_at = excluded.updated_at
    `).run(
      profile.id,
      next.visualQuality,
      next.immersiveMode ? 1 : 0,
      next.motionPaused ? 1 : 0,
      next.starDensity,
      next.nebulaIntensity,
      next.accessibleListMode ? 1 : 0,
      now
    );
    res.json(next);
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения настроек визуализации.');
  }
});

universeRouter.get('/search', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalUniverse(profile.mode, res)) return;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    if (!q) {
      res.json([]);
      return;
    }
    const rows = db
      .prepare('SELECT * FROM universe_nodes WHERE profile_id = ? AND archived = 0 LIMIT 1500')
      .all(profile.id) as Array<Record<string, unknown>>;
    const matches = rows
      .map(mapNodeRow)
      .filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.description.toLowerCase().includes(q) ||
          n.notes.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
      )
      .slice(0, 40);
    res.json(matches);
  } catch (err) {
    sendError(res, err, 'Ошибка поиска по вселенной.');
  }
});
