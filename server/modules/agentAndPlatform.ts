import express from 'express';
import { ADAPTIVE_UI_PRESETS, AGENT_PERMISSION_LEVELS } from '../../shared/v2Types';
import { db, logAudit, upsertGoal } from '../db';
import { getAuthToken, sendError, validateAndTouchSession } from '../middleware';
import { runInSqliteTx } from '../security/core';
import { decJson, encJson, requireSoloProfile, sha256Hex, strArr, strVal, v2Id } from './v2Helpers';

export const agentRouter = express.Router();
export const extensionsRouter = express.Router();
export const offlineSyncRouter = express.Router();
export const adaptiveUiRouter = express.Router();

const FORBIDDEN_EXT_PERMISSIONS = new Set([
  'bypass_consent',
  'read_care_clinical',
  'read_partner_private',
  'unrestricted_shell',
  'disable_safety_boundary',
  'silent_gallery_scan',
]);

// ---------- DEEP AGENT (permission levels 0..5, explicit user approval) ----------
function mapAgentTask(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    title: String(r.title),
    actionType: String(r.action_type),
    targetModule: String(r.target_module),
    permissionLevel: Number(r.permission_level),
    requiredScope: String(r.required_scope),
    status: String(r.status),
    approvalGrantedAt: r.approval_granted_at ? String(r.approval_granted_at) : null,
    reversalHint: r.reversal_hint ? String(r.reversal_hint) : null,
    auditTrail: JSON.parse(String(r.audit_trail_json || '[]')),
    ...decJson(r.payload_enc, { description: '', dataInvolved: [], draftContent: '' }),
    executionResult: r.execution_result_enc ? decJson(r.execution_result_enc, null) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

agentRouter.get('/tasks', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const rows = db.prepare('SELECT * FROM v2_agent_tasks WHERE profile_id = ? ORDER BY updated_at DESC').all(profile.id) as Array<Record<string, unknown>>;
    res.json({
      permissionLevels: AGENT_PERMISSION_LEVELS,
      items: rows.map(mapAgentTask),
      policy: 'Нет неограниченного автономного выполнения: действия уровня 4–5 требуют явного подтверждения пользователя и записи в аудит.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки задач Deep Agent.');
  }
});

agentRouter.get('/tasks/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db
      .prepare('SELECT * FROM v2_agent_tasks WHERE id = ? AND profile_id = ?')
      .get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Задача агента не найдена.' });
      return;
    }
    res.json(mapAgentTask(row));
  } catch (err) {
    sendError(res, err, 'Ошибка чтения задачи агента.');
  }
});

agentRouter.post('/tasks', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const title = strVal(b.title, 200);
    if (!title) {
      res.status(400).json({ code: 'TITLE_REQUIRED', message: 'Укажите описание задачи агента.' });
      return;
    }
    const level = Math.max(0, Math.min(5, Math.floor(Number(b.permissionLevel ?? 2))));
    const actionType = ['task_assist', 'project_org', 'reminder_prep', 'info_retrieval', 'goal_create', 'meeting_prep', 'draft_create', 'research_assist', 'scenario_prep', 'dev_recommend'].includes(b.actionType)
      ? b.actionType
      : 'draft_create';
    const id = v2Id('agt');
    const now = new Date().toISOString();
    const initialStatus = level >= 3 ? 'awaiting_approval' : level === 0 ? 'completed' : 'pending';
    const payload = {
      description: strVal(b.description, 2000),
      dataInvolved: strArr(b.dataInvolved, 20, 120),
      draftContent: strVal(b.draftContent, 3000),
    };
    const audit = [{ at: now, event: 'created', level, status: initialStatus }];
    db.prepare(`
      INSERT INTO v2_agent_tasks (id, profile_id, title, action_type, target_module, permission_level, required_scope, status, payload_enc, reversal_hint, audit_trail_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      profile.id,
      title,
      actionType,
      strVal(b.targetModule, 80) || 'solo',
      level,
      strVal(b.requiredScope, 80) || 'solo_draft',
      initialStatus,
      encJson(payload),
      actionType === 'goal_create' ? 'Созданную цель можно удалить в разделе Цели.' : 'Черновик можно отменить без последствий.',
      JSON.stringify(audit),
      now,
      now
    );
    logAudit(profile.id, 'web', 'AGENT_TASK_CREATED', `level=${level};type=${actionType}`);
    const row = db.prepare('SELECT * FROM v2_agent_tasks WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json(mapAgentTask(row));
  } catch (err) {
    sendError(res, err, 'Ошибка создания задачи Deep Agent.');
  }
});

agentRouter.post('/tasks/:id/approve', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db.prepare('SELECT * FROM v2_agent_tasks WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Задача агента не найдена.' });
      return;
    }
    if (String(row.status) === 'cancelled' || String(row.status) === 'completed') {
      res.status(409).json({
        code: 'TASK_NOT_APPROVABLE',
        message: `Задача в статусе '${String(row.status)}' не может быть подтверждена повторно.`,
      });
      return;
    }
    const auth = validateAndTouchSession(getAuthToken(req));
    const payloadPlain = decJson<Record<string, unknown>>(row.payload_enc, {});
    const canonicalPayload = JSON.stringify({
      taskId: String(row.id),
      actionType: String(row.action_type),
      targetModule: String(row.target_module),
      requiredScope: String(row.required_scope),
      title: String(row.title),
      payload: payloadPlain,
    });
    const payloadSha256 = sha256Hex(canonicalPayload);
    const approvalId = v2Id('apr');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    const trail = JSON.parse(String(row.audit_trail_json || '[]'));
    trail.push({ at: now.toISOString(), event: 'user_approved', approvalId, payloadSha256, expiresAt });
    db.prepare(`
      INSERT INTO v2_agent_approvals (approval_id, task_id, profile_id, account_id, action_type, target_module, payload_sha256, required_scope, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(approvalId, String(row.id), profile.id, auth.accountId || null, String(row.action_type), String(row.target_module), payloadSha256, String(row.required_scope), expiresAt, now.toISOString());
    db.prepare("UPDATE v2_agent_tasks SET status = 'approved', approval_granted_at = ?, audit_trail_json = ?, updated_at = ? WHERE id = ? AND profile_id = ?").run(
      now.toISOString(),
      JSON.stringify(trail),
      now.toISOString(),
      req.params.id,
      profile.id
    );
    logAudit(profile.id, 'web', 'AGENT_TASK_APPROVED', `id=${req.params.id};apr=${approvalId}`);
    const updated = db.prepare('SELECT * FROM v2_agent_tasks WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ ...mapAgentTask(updated), approvalId, payloadSha256, expiresAt });
  } catch (err) {
    sendError(res, err, 'Ошибка подтверждения задачи.');
  }
});

agentRouter.post('/tasks/:id/execute', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db.prepare('SELECT * FROM v2_agent_tasks WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Задача агента не найдена.' });
      return;
    }
    const level = Number(row.permission_level);
    if (String(row.status) === 'cancelled' || String(row.status) === 'completed') {
      res.status(409).json({
        code: 'TASK_NOT_EXECUTABLE',
        message: `Задача в статусе '${String(row.status)}' не может быть выполнена.`,
      });
      return;
    }
    if (level < 4) {
      res.status(403).json({
        code: 'APPROVAL_REQUIRED',
        message: 'Выполнение заблокировано: требуется уровень разрешения 4–5 и одноразовое подтверждение.',
      });
      return;
    }
    const approvalId = strVal(req.body?.approvalId, 100);
    if (!approvalId) {
      res.status(403).json({
        code: 'APPROVAL_TOKEN_REQUIRED',
        message: 'Выполнение заблокировано: укажите одноразовый approvalId, привязанный к задаче и payload.',
      });
      return;
    }
    const payload = decJson<{ description?: string; draftContent?: string }>(row.payload_enc, {});
    const livePayloadHash = sha256Hex(
      JSON.stringify({
        taskId: String(row.id),
        actionType: String(row.action_type),
        targetModule: String(row.target_module),
        requiredScope: String(row.required_scope),
        title: String(row.title),
        payload,
      })
    );
    const now = new Date().toISOString();
    const out = runInSqliteTx(() => {
      const apr = db
        .prepare('SELECT * FROM v2_agent_approvals WHERE approval_id = ? AND task_id = ? AND profile_id = ?')
        .get(approvalId, String(row.id), profile.id) as Record<string, unknown> | undefined;
      if (!apr) return { err: [403, 'APPROVAL_INVALID', 'Подтверждение не найдено или не относится к этой задаче.'] as const };
      if (apr.consumed_at) return { err: [409, 'APPROVAL_REPLAY_BLOCKED', 'Одноразовое подтверждение уже использовано.'] as const };
      if (String(apr.expires_at) < now) return { err: [403, 'APPROVAL_EXPIRED', 'Срок действия подтверждения истёк.'] as const };
      if (
        String(apr.payload_sha256) !== livePayloadHash ||
        String(apr.action_type) !== String(row.action_type) ||
        String(apr.target_module) !== String(row.target_module)
      ) {
        return { err: [403, 'APPROVAL_PAYLOAD_MISMATCH', 'Подтверждение не соответствует текущему payload или целевому модулю.'] as const };
      }
      db.prepare('UPDATE v2_agent_approvals SET consumed_at = ? WHERE approval_id = ?').run(now, approvalId);
      const trail = JSON.parse(String(row.audit_trail_json || '[]'));
      let execResult: Record<string, unknown>;
      if (String(row.action_type) === 'goal_create') {
        const goal = upsertGoal({
          id: v2Id('goal'),
          profileId: profile.id,
          category: 'Deep Agent',
          title: String(row.title),
          description: (payload.draftContent || payload.description || '').slice(0, 800),
          status: 'active',
          subtasks: [],
          createdAt: now,
          updatedAt: now,
        });
        execResult = { executedAction: 'goal_created', goalId: goal.id, approvalId, verifiedAt: now };
      } else {
        execResult = { executedAction: 'draft_finalized_locally', approvalId, verifiedAt: now, externalMessageSent: false };
      }
      trail.push({ at: now, event: 'executed', approvalId, result: execResult.executedAction });
      db.prepare("UPDATE v2_agent_tasks SET status = 'completed', execution_result_enc = ?, audit_trail_json = ?, updated_at = ? WHERE id = ? AND profile_id = ?").run(
        encJson(execResult),
        JSON.stringify(trail),
        now,
        req.params.id,
        profile.id
      );
      return { ok: true } as const;
    });
    if ('err' in out && out.err) {
      res.status(out.err[0]).json({ code: out.err[1], message: out.err[2] });
      return;
    }
    logAudit(profile.id, 'web', 'AGENT_TASK_EXECUTED', `id=${req.params.id};apr=${approvalId}`);
    const updated = db.prepare('SELECT * FROM v2_agent_tasks WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json(mapAgentTask(updated));
  } catch (err) {
    sendError(res, err, 'Ошибка выполнения задачи агента.');
  }
});

agentRouter.post('/tasks/:id/cancel', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db.prepare('SELECT audit_trail_json FROM v2_agent_tasks WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as
      | { audit_trail_json: string }
      | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Задача не найдена.' });
      return;
    }
    const now = new Date().toISOString();
    const trail = JSON.parse(row.audit_trail_json || '[]');
    trail.push({ at: now, event: 'cancelled' });
    db.prepare("UPDATE v2_agent_tasks SET status = 'cancelled', audit_trail_json = ?, updated_at = ? WHERE id = ? AND profile_id = ?").run(
      JSON.stringify(trail),
      now,
      req.params.id,
      profile.id
    );
    // Immediately invalidate any unconsumed approval tokens for this cancelled task
    db.prepare('UPDATE v2_agent_approvals SET consumed_at = ? WHERE task_id = ? AND profile_id = ? AND consumed_at IS NULL').run(
      now,
      req.params.id,
      profile.id
    );
    res.json({ id: req.params.id, status: 'cancelled' });
  } catch (err) {
    sendError(res, err, 'Ошибка отмены задачи.');
  }
});

/**
 * Safe startup recovery: marks any tasks left in 'executing' after a crash as
 * 'failed_needs_review' without blindly re-running irreversible side effects.
 */
export function recoverInterruptedAgentTasks(): number {
  const now = new Date().toISOString();
  return runInSqliteTx(() => {
    const stuck = db
      .prepare("SELECT id, audit_trail_json FROM v2_agent_tasks WHERE status = 'executing'")
      .all() as Array<{ id: string; audit_trail_json: string }>;
    let recovered = 0;
    for (const row of stuck) {
      let trail: Array<Record<string, unknown>> = [];
      try {
        trail = JSON.parse(row.audit_trail_json || '[]');
      } catch {
        trail = [];
      }
      trail.push({ at: now, event: 'recovered_after_restart', nextStatus: 'failed_needs_review' });
      const info = db
        .prepare("UPDATE v2_agent_tasks SET status = 'failed_needs_review', audit_trail_json = ?, updated_at = ? WHERE id = ? AND status = 'executing'")
        .run(JSON.stringify(trail), now, row.id);
      if (info.changes) recovered++;
    }
    return recovered;
  });
}

agentRouter.delete('/tasks/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const deleted = runInSqliteTx(() => {
      const info = db.prepare('DELETE FROM v2_agent_tasks WHERE id = ? AND profile_id = ?').run(req.params.id, profile.id);
      if (!info.changes) return false;
      db.prepare('DELETE FROM v2_agent_approvals WHERE task_id = ? AND profile_id = ?').run(req.params.id, profile.id);
      return true;
    });
    if (!deleted) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Задача не найдена.' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    sendError(res, err, 'Ошибка удаления задачи агента.');
  }
});

// ---------- DEEP EXTENSION ECOSYSTEM (least-privilege manifest registry) ----------
extensionsRouter.get('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const rows = db.prepare('SELECT * FROM v2_extensions WHERE profile_id = ? ORDER BY name').all(profile.id) as Array<Record<string, unknown>>;
    res.json({
      items: rows.map((r) => ({
        id: String(r.id),
        extKey: String(r.ext_key),
        name: String(r.name),
        version: String(r.version),
        capabilities: JSON.parse(String(r.capabilities_json || '[]')),
        permissions: JSON.parse(String(r.permissions_json || '[]')),
        dependencies: JSON.parse(String(r.dependencies_json || '[]')),
        networkAccess: Boolean(r.network_access),
        storageScope: String(r.storage_scope),
        enabled: Boolean(r.enabled),
        compatStatus: String(r.compat_status),
        auditNote: r.audit_note ? String(r.audit_note) : null,
      })),
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки реестра расширений.');
  }
});

extensionsRouter.post('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const extKey = strVal(b.extKey, 64).replace(/[^a-zA-Z0-9._-]/g, '');
    const name = strVal(b.name, 120);
    if (!extKey || !name) {
      res.status(400).json({ code: 'INVALID_MANIFEST', message: 'Укажите extKey и название расширения.' });
      return;
    }
    const permissions = strArr(b.permissions, 30, 80);
    const forbidden = permissions.filter((p) => FORBIDDEN_EXT_PERMISSIONS.has(p));
    if (forbidden.length > 0) {
      res.status(403).json({
        code: 'PRIVILEGE_ESCALATION_BLOCKED',
        message: `Расширение запрашивает запрещённые разрешения: ${forbidden.join(', ')}.`,
      });
      return;
    }
    const id = v2Id('ext');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO v2_extensions (id, profile_id, ext_key, name, version, capabilities_json, permissions_json, dependencies_json, network_access, storage_scope, enabled, compat_status, audit_note, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'compatible', ?, ?, ?)
    `).run(
      id,
      profile.id,
      extKey,
      name,
      strVal(b.version, 32) || '1.0.0',
      JSON.stringify(strArr(b.capabilities, 20, 80)),
      JSON.stringify(permissions),
      JSON.stringify(strArr(b.dependencies, 20, 80)),
      b.networkAccess === true ? 1 : 0,
      strVal(b.storageScope, 64) || 'isolated_sandbox',
      strVal(b.auditNote, 300) || 'registered_disabled_by_default',
      now,
      now
    );
    logAudit(profile.id, 'web', 'EXTENSION_REGISTERED', `key=${extKey}`);
    res.status(201).json({ id, extKey, name, version: strVal(b.version, 32) || '1.0.0', permissions, enabled: false, compatStatus: 'compatible' });
  } catch (err) {
    sendError(res, err, 'Ошибка регистрации расширения.');
  }
});

extensionsRouter.patch('/:id/toggle', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const enabled = Boolean(req.body?.enabled) ? 1 : 0;
    const info = db
      .prepare('UPDATE v2_extensions SET enabled = ?, updated_at = ? WHERE id = ? AND profile_id = ?')
      .run(enabled, new Date().toISOString(), req.params.id, profile.id);
    if (!info.changes) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Расширение не найдено.' });
      return;
    }
    res.json({ id: req.params.id, enabled: Boolean(enabled) });
  } catch (err) {
    sendError(res, err, 'Ошибка переключения расширения.');
  }
});

extensionsRouter.delete('/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const info = db.prepare('DELETE FROM v2_extensions WHERE id = ? AND profile_id = ?').run(req.params.id, profile.id);
    if (!info.changes) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Расширение не найдено.' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    sendError(res, err, 'Ошибка удаления расширения.');
  }
});

// ---------- DEEP OFFLINE INTELLIGENCE (idempotent sync queue & conflict detection) ----------
offlineSyncRouter.get('/queue', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const rows = db.prepare('SELECT * FROM v2_offline_sync_queue WHERE profile_id = ? ORDER BY updated_at DESC LIMIT 100').all(profile.id) as Array<Record<string, unknown>>;
    res.json({
      items: rows.map((r) => ({
        id: String(r.id),
        clientOpId: String(r.client_op_id),
        entityType: String(r.entity_type),
        entityId: r.entity_id ? String(r.entity_id) : null,
        operation: String(r.operation),
        baseVersion: Number(r.base_version),
        serverVersion: r.server_version !== null ? Number(r.server_version) : null,
        status: String(r.status),
        conflictNote: r.conflict_note ? String(r.conflict_note) : null,
        payload: decJson(r.payload_enc, {}),
        createdAt: String(r.created_at),
      })),
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки очереди синхронизации.');
  }
});

offlineSyncRouter.post('/enqueue', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const clientOpId = strVal(b.clientOpId, 100);
    if (!clientOpId) {
      res.status(400).json({ code: 'CLIENT_OP_ID_REQUIRED', message: 'Укажите уникальный clientOpId.' });
      return;
    }
    const existing = db
      .prepare('SELECT id, status FROM v2_offline_sync_queue WHERE profile_id = ? AND client_op_id = ?')
      .get(profile.id, clientOpId) as { id: string; status: string } | undefined;
    if (existing) {
      res.json({ id: existing.id, clientOpId, status: existing.status, idempotentReplay: true });
      return;
    }
    const entityType = strVal(b.entityType, 60) || 'note';
    const entityId = strVal(b.entityId, 80) || null;
    const baseVersion = Number(b.baseVersion || 0);
    let serverVersion: number | null = null;
    let status = 'queued';
    let conflictNote: string | null = null;

    // Explicit optimistic conflict check (never silently overwrites newer server state or deleted targets!)
    const missingTargetConflict = () => {
      status = 'conflict';
      conflictNote = 'Целевой объект не найден или удалён на сервере. Автоматическое создание заблокировано.';
    };
    const isExistingUpdate = (strVal(b.operation, 20) || 'upsert') === 'update' || baseVersion >= 1;
    if (entityType === 'scenario' && entityId) {
      const r = db.prepare('SELECT version FROM v2_scenarios WHERE id = ? AND profile_id = ?').get(entityId, profile.id) as { version: number } | undefined;
      if (r) {
        serverVersion = r.version;
        if (baseVersion < r.version) {
          status = 'conflict';
          conflictNote = `Конфликт версий: клиент=${baseVersion}, сервер=${r.version}. Автоперезапись заблокирована.`;
        }
      } else if (isExistingUpdate) {
        missingTargetConflict();
      }
    } else if (entityType === 'memory' && entityId) {
      const r = db.prepare('SELECT version FROM v2_memory_items WHERE id = ? AND profile_id = ?').get(entityId, profile.id) as { version: number } | undefined;
      if (r) {
        serverVersion = r.version;
        if (baseVersion < r.version) {
          status = 'conflict';
          conflictNote = `Конфликт версий памяти: клиент=${baseVersion}, сервер=${r.version}.`;
        }
      } else if (isExistingUpdate) {
        missingTargetConflict();
      }
    } else if (entityType === 'universe_node' && entityId) {
      const r = db.prepare('SELECT version FROM universe_nodes WHERE id = ? AND profile_id = ?').get(entityId, profile.id) as { version: number } | undefined;
      if (r) {
        serverVersion = r.version;
        if (baseVersion < r.version) {
          status = 'conflict';
          conflictNote = `Конфликт версий узла ASTROCORTEX: клиент=${baseVersion}, сервер=${r.version}.`;
        }
      } else if (isExistingUpdate) {
        missingTargetConflict();
      }
    } else if (entityType === 'digital_twin' && entityId) {
      const r = db.prepare('SELECT version FROM dt_dimensions WHERE id = ? AND profile_id = ?').get(entityId, profile.id) as { version: number } | undefined;
      if (r) {
        serverVersion = r.version;
        if (baseVersion < r.version) {
          status = 'conflict';
          conflictNote = `Конфликт версий Digital Twin: клиент=${baseVersion}, сервер=${r.version}.`;
        }
      } else if (isExistingUpdate) {
        missingTargetConflict();
      }
    } else {
      status = 'synced';
    }

    const id = v2Id('syn');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO v2_offline_sync_queue (id, profile_id, client_op_id, entity_type, entity_id, operation, base_version, server_version, status, payload_enc, conflict_note, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, profile.id, clientOpId, entityType, entityId, strVal(b.operation, 20) || 'upsert', baseVersion, serverVersion, status, encJson(b.payload || {}), conflictNote, now, now);

    res.status(status === 'conflict' ? 409 : 201).json({ id, clientOpId, status, serverVersion, conflictNote });
  } catch (err) {
    sendError(res, err, 'Ошибка обработки офлайн-синхронизации.');
  }
});

offlineSyncRouter.post('/resolve/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const resolution = ['keep_local', 'keep_server', 'merged'].includes(req.body?.resolution) ? req.body.resolution : null;
    if (!resolution) {
      res.status(400).json({ code: 'INVALID_RESOLUTION', message: 'Укажите keep_local, keep_server или merged.' });
      return;
    }
    const info = db
      .prepare("UPDATE v2_offline_sync_queue SET status = 'synced', conflict_note = ?, updated_at = ? WHERE id = ? AND profile_id = ?")
      .run(`resolved:${resolution}`, new Date().toISOString(), req.params.id, profile.id);
    if (!info.changes) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Операция не найдена.' });
      return;
    }
    res.json({ id: req.params.id, status: 'synced', resolution });
  } catch (err) {
    sendError(res, err, 'Ошибка разрешения конфликта.');
  }
});

offlineSyncRouter.delete('/queue/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const info = db.prepare('DELETE FROM v2_offline_sync_queue WHERE id = ? AND profile_id = ?').run(req.params.id, profile.id);
    if (!info.changes) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Операция очереди не найдена.' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    sendError(res, err, 'Ошибка удаления операции из очереди.');
  }
});

// ---------- DEEP ADAPTIVE INTERFACE ----------
adaptiveUiRouter.get('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db.prepare('SELECT * FROM v2_adaptive_ui_prefs WHERE profile_id = ?').get(profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.json({
        presets: ADAPTIVE_UI_PRESETS,
        preset: 'calm_minimal',
        density: 'comfortable',
        motionMode: 'system',
        highContrast: false,
        fontScale: 1,
        defaultView: 'universe',
        visibleModules: [],
        pendingSuggestions: [],
      });
      return;
    }
    res.json({
      presets: ADAPTIVE_UI_PRESETS,
      preset: String(row.preset),
      density: String(row.density),
      motionMode: String(row.motion_mode),
      highContrast: Boolean(row.high_contrast),
      fontScale: Number(row.font_scale),
      defaultView: String(row.default_view),
      visibleModules: JSON.parse(String(row.visible_modules_json || '[]')),
      pendingSuggestions: JSON.parse(String(row.pending_suggestions_json || '[]')),
      updatedAt: String(row.updated_at),
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки настроек адаптивного интерфейса.');
  }
});

adaptiveUiRouter.put('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const preset = ADAPTIVE_UI_PRESETS.includes(b.preset) ? b.preset : 'calm_minimal';
    const density = ['compact', 'comfortable', 'spacious'].includes(b.density) ? b.density : 'comfortable';
    const motionMode = ['system', 'reduced', 'full'].includes(b.motionMode) ? b.motionMode : 'system';
    const highContrast = b.highContrast === true ? 1 : 0;
    const fontScale = Math.max(0.85, Math.min(1.4, Number(b.fontScale || 1)));
    const defaultView = strVal(b.defaultView, 40) || 'universe';
    const visibleModules = strArr(b.visibleModules, 30, 40);
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO v2_adaptive_ui_prefs (profile_id, preset, density, motion_mode, high_contrast, font_scale, default_view, visible_modules_json, pending_suggestions_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', ?)
      ON CONFLICT(profile_id) DO UPDATE SET preset = excluded.preset, density = excluded.density, motion_mode = excluded.motion_mode, high_contrast = excluded.high_contrast, font_scale = excluded.font_scale, default_view = excluded.default_view, visible_modules_json = excluded.visible_modules_json, updated_at = excluded.updated_at
    `).run(profile.id, preset, density, motionMode, highContrast, fontScale, defaultView, JSON.stringify(visibleModules), now);
    res.json({ preset, density, motionMode, highContrast: Boolean(highContrast), fontScale, defaultView, visibleModules, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения адаптивных настроек UI.');
  }
});
