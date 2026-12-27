import express from 'express';
import { decryptSensitive, encryptSensitive } from '../crypto';
import { db } from '../db';
import { resolveProfile, sendError } from '../middleware';
import { runInSqliteTx } from '../security/core';

export const astrocortexRouter = express.Router();

export const SEMANTIC_EDGE_KINDS = [
  'related_to',
  'emerged_after',
  'co_occurs_with',
  'influences',
  'contradicts',
  'supports',
  'belongs_to',
  'part_of',
  'evolves_from',
  'associated_with',
] as const;

export const SEMANTIC_EDGE_STATUSES = [
  'USER_CONFIRMED',
  'OBSERVED',
  'HYPOTHETICAL',
  'REJECTED',
  'EXPIRED',
  'NEEDS_REVIEW',
] as const;

function requirePersonalGraph(mode: string, res: express.Response): boolean {
  if (mode !== 'personal') {
    res.status(403).json({
      code: 'CARE_MODE_ISOLATED',
      message: 'Граф знаний Astrocortex доступен только в личном пространстве DEEP SOLO.',
    });
    return false;
  }
  return true;
}

astrocortexRouter.get('/meta', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalGraph(profile.mode, res)) return;

    const nodeMetaRows = db
      .prepare('SELECT node_id, is_favorite, last_visited_at, visit_count FROM astrocortex_node_meta WHERE profile_id = ?')
      .all(profile.id) as Array<{ node_id: string; is_favorite: number; last_visited_at: string | null; visit_count: number }>;

    const edgeMetaRows = db
      .prepare('SELECT edge_id, semantic_kind, semantic_status, evidence_note_enc FROM astrocortex_edge_meta WHERE profile_id = ?')
      .all(profile.id) as Array<{ edge_id: string; semantic_kind: string; semantic_status: string; evidence_note_enc: string | null }>;

    res.json({
      favorites: nodeMetaRows.filter((r) => Boolean(r.is_favorite)).map((r) => r.node_id),
      recentVisits: nodeMetaRows
        .filter((r) => Boolean(r.last_visited_at))
        .sort((a, b) => String(b.last_visited_at).localeCompare(String(a.last_visited_at)))
        .slice(0, 15)
        .map((r) => ({ nodeId: r.node_id, lastVisitedAt: r.last_visited_at, visitCount: r.visit_count })),
      edgesMeta: edgeMetaRows.map((e) => ({
        edgeId: e.edge_id,
        semanticKind: e.semantic_kind,
        semanticStatus: e.semantic_status,
        evidenceNote: e.evidence_note_enc ? decryptSensitive(e.evidence_note_enc) || '' : '',
      })),
      semanticKinds: SEMANTIC_EDGE_KINDS,
      semanticStatuses: SEMANTIC_EDGE_STATUSES,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки метаданных Astrocortex.');
  }
});

astrocortexRouter.post('/nodes/:id/favorite', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalGraph(profile.mode, res)) return;
    const nodeExists = db
      .prepare('SELECT id FROM universe_nodes WHERE id = ? AND profile_id = ?')
      .get(req.params.id, profile.id);
    if (!nodeExists) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Узел не найден.' });
      return;
    }
    const isFav = Boolean((req.body || {}).favorite) ? 1 : 0;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO astrocortex_node_meta (node_id, profile_id, is_favorite, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(node_id) DO UPDATE SET is_favorite = excluded.is_favorite, updated_at = excluded.updated_at
    `).run(req.params.id, profile.id, isFav, now);
    res.json({ ok: true, nodeId: req.params.id, favorite: Boolean(isFav) });
  } catch (err) {
    sendError(res, err, 'Ошибка обновления избранного.');
  }
});

astrocortexRouter.post('/nodes/:id/visit', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalGraph(profile.mode, res)) return;
    const nodeExists = db
      .prepare('SELECT id FROM universe_nodes WHERE id = ? AND profile_id = ?')
      .get(req.params.id, profile.id);
    if (!nodeExists) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Узел не найден.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO astrocortex_node_meta (node_id, profile_id, last_visited_at, visit_count, updated_at)
      VALUES (?, ?, ?, 1, ?)
      ON CONFLICT(node_id) DO UPDATE SET last_visited_at = excluded.last_visited_at, visit_count = visit_count + 1, updated_at = excluded.updated_at
    `).run(req.params.id, profile.id, now, now);
    res.json({ ok: true, nodeId: req.params.id, lastVisitedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка записи посещения узла.');
  }
});

astrocortexRouter.put('/edges/:id/semantic', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalGraph(profile.mode, res)) return;
    const edgeExists = db
      .prepare('SELECT id FROM universe_edges WHERE id = ? AND profile_id = ?')
      .get(req.params.id, profile.id);
    if (!edgeExists) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Связь не найдена.' });
      return;
    }
    const { semanticKind, semanticStatus, evidenceNote } = (req.body || {}) as {
      semanticKind?: string;
      semanticStatus?: string;
      evidenceNote?: string;
    };
    const kind = semanticKind && (SEMANTIC_EDGE_KINDS as readonly string[]).includes(semanticKind)
      ? semanticKind
      : 'related_to';
    const status = semanticStatus && (SEMANTIC_EDGE_STATUSES as readonly string[]).includes(semanticStatus)
      ? semanticStatus
      : 'OBSERVED';
    const now = new Date().toISOString();
    runInSqliteTx(() => {
      db.prepare(`
        INSERT INTO astrocortex_edge_meta (edge_id, profile_id, semantic_kind, semantic_status, evidence_note_enc, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(edge_id) DO UPDATE SET
          semantic_kind = excluded.semantic_kind,
          semantic_status = excluded.semantic_status,
          evidence_note_enc = excluded.evidence_note_enc,
          updated_at = excluded.updated_at
      `).run(req.params.id, profile.id, kind, status, evidenceNote ? encryptSensitive(evidenceNote.trim()) : null, now);
    });
    res.json({
      ok: true,
      edgeId: req.params.id,
      semanticKind: kind,
      semanticStatus: status,
      causalClaimAutoApproved: false,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка обновления семантики связи.');
  }
});

/**
 * Multi-hop BFS local neighborhood extractor (Second Brain / Astrocortex exploration).
 * Never duplicates nodes; returns exact subgraph with hop distance from rootId.
 */
astrocortexRouter.get('/neighborhood/:nodeId', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (!requirePersonalGraph(profile.mode, res)) return;
    const maxDepth = Math.max(1, Math.min(3, Number(req.query.depth || 2)));
    const rootRow = db
      .prepare('SELECT id FROM universe_nodes WHERE id = ? AND profile_id = ? AND archived = 0')
      .get(req.params.nodeId, profile.id);
    if (!rootRow) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Стартовый узел не найден.' });
      return;
    }

    const edgeRows = db
      .prepare('SELECT id, source_id, target_id, relation_kind FROM universe_edges WHERE profile_id = ? AND archived = 0')
      .all(profile.id) as Array<{ id: string; source_id: string; target_id: string; relation_kind: string }>;

    const adj = new Map<string, Array<{ neighbor: string; edgeId: string; relationKind: string }>>();
    for (const e of edgeRows) {
      if (!adj.has(e.source_id)) adj.set(e.source_id, []);
      if (!adj.has(e.target_id)) adj.set(e.target_id, []);
      adj.get(e.source_id)!.push({ neighbor: e.target_id, edgeId: e.id, relationKind: e.relation_kind });
      adj.get(e.target_id)!.push({ neighbor: e.source_id, edgeId: e.id, relationKind: e.relation_kind });
    }

    const depthByNode = new Map<string, number>([[req.params.nodeId, 0]]);
    const edgeSet = new Set<string>();
    const queue: string[] = [req.params.nodeId];

    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curDepth = depthByNode.get(cur)!;
      if (curDepth >= maxDepth) continue;
      for (const link of adj.get(cur) || []) {
        edgeSet.add(link.edgeId);
        if (!depthByNode.has(link.neighbor)) {
          depthByNode.set(link.neighbor, curDepth + 1);
          queue.push(link.neighbor);
        }
      }
    }

    res.json({
      rootId: req.params.nodeId,
      maxDepth,
      nodes: Array.from(depthByNode.entries()).map(([id, depth]) => ({ id, depth })),
      edgeIds: Array.from(edgeSet),
      nonCausalNotice: 'Связанность узлов в графе не доказывает причинно-следственную связь.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка расчёта локального графа Astrocortex.');
  }
});
