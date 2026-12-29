import express from 'express';
import type { V2ScenarioRecord } from '../../shared/v2Types';
import { db, listCalendarEvents, listCheckins, listGoals, logAudit, upsertGoal } from '../db';
import { sendError } from '../middleware';
import { decJson, encJson, requireSoloProfile, strArr, strVal, v2Id } from './v2Helpers';

export const timeMachineRouter = express.Router();
export const scenariosRouter = express.Router();
export const anticipationsRouter = express.Router();

// ---------- DEEP TIME MACHINE (PAST | PRESENT | FUTURE | COMPARISON) ----------
timeMachineRouter.get('/timeline', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const mode = strVal(req.query.mode, 20).toUpperCase() || 'ALL';
    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);

    const items: Array<{
      id: string;
      at: string;
      bucket: 'PAST' | 'PRESENT' | 'FUTURE';
      category: string;
      title: string;
      detail: string;
      provenance: 'recorded' | 'reconstructed_or_uncertain' | 'hypothetical';
      sourceTable: string;
    }> = [];

    // Existing life_events (NEVER invent missing memories)
    for (const r of db.prepare('SELECT id, date, payload_enc FROM life_events WHERE profile_id = ?').all(profile.id) as Array<{ id: string; date: string; payload_enc: string }>) {
      const p = decJson<{ title?: string; description?: string; uncertain?: boolean }>(r.payload_enc, {});
      const d = r.date || today;
      items.push({
        id: r.id,
        at: d,
        bucket: d < today ? 'PAST' : d === today ? 'PRESENT' : 'FUTURE',
        category: 'life_event',
        title: p.title || 'Событие',
        detail: (p.description || '').slice(0, 240),
        provenance: p.uncertain ? 'reconstructed_or_uncertain' : 'recorded',
        sourceTable: 'life_events',
      });
    }
    // Checkins
    for (const c of listCheckins(profile.id).slice(0, 60)) {
      items.push({
        id: c.id,
        at: c.date,
        bucket: c.date < today ? 'PAST' : 'PRESENT',
        category: 'state_checkin',
        title: `Состояние: настроение ${c.moodLevel}/5, энергия ${c.energyLevel}/5`,
        detail: (c.mainEvent || '').slice(0, 180),
        provenance: 'recorded',
        sourceTable: 'state_checkins',
      });
    }
    // Active Memory 2.0
    for (const r of db.prepare('SELECT id, memory_category, provenance_kind, payload_enc, created_at FROM v2_memory_items WHERE profile_id = ? AND deleted_at IS NULL').all(profile.id) as Array<Record<string, unknown>>) {
      const p = decJson<{ title?: string; body?: string }>(r.payload_enc, {});
      const d = String(r.created_at).slice(0, 10);
      items.push({
        id: String(r.id),
        at: d,
        bucket: d < today ? 'PAST' : 'PRESENT',
        category: `memory_${String(r.memory_category)}`,
        title: p.title || 'Воспоминание',
        detail: (p.body || '').slice(0, 180),
        provenance: String(r.provenance_kind) === 'HYPOTHESIS' ? 'reconstructed_or_uncertain' : 'recorded',
        sourceTable: 'v2_memory_items',
      });
    }
    // Narratives
    for (const r of db.prepare('SELECT id, chapter_type, title, period_label, approval_state, created_at FROM v2_narratives WHERE profile_id = ?').all(profile.id) as Array<Record<string, unknown>>) {
      const d = String(r.created_at).slice(0, 10);
      items.push({
        id: String(r.id),
        at: String(r.period_label || d),
        bucket: d < today ? 'PAST' : 'PRESENT',
        category: `narrative_${String(r.chapter_type)}`,
        title: String(r.title),
        detail: `Статус: ${String(r.approval_state)}`,
        provenance: String(r.approval_state) === 'ai_draft_unapproved' ? 'reconstructed_or_uncertain' : 'recorded',
        sourceTable: 'v2_narratives',
      });
    }
    // Goals & Calendar & Scenarios (FUTURE)
    for (const g of listGoals(profile.id)) {
      items.push({
        id: g.id,
        at: g.createdAt.slice(0, 10) || today,
        bucket: g.status === 'active' ? 'PRESENT' : 'PAST',
        category: 'goal',
        title: g.title,
        detail: g.description.slice(0, 180),
        provenance: 'recorded',
        sourceTable: 'goals',
      });
    }
    for (const e of listCalendarEvents(profile.id).slice(0, 40)) {
      items.push({
        id: e.id,
        at: e.date,
        bucket: e.date < today ? 'PAST' : e.date === today ? 'PRESENT' : 'FUTURE',
        category: 'calendar_event',
        title: e.title,
        detail: (e.notes || '').slice(0, 160),
        provenance: 'recorded',
        sourceTable: 'calendar_events',
      });
    }
    for (const r of db.prepare('SELECT id, kind, title, created_at FROM v2_scenarios WHERE profile_id = ?').all(profile.id) as Array<Record<string, unknown>>) {
      items.push({
        id: String(r.id),
        at: String(r.created_at).slice(0, 10),
        bucket: 'FUTURE',
        category: String(r.kind),
        title: String(r.title),
        detail: 'Гипотетическая траектория (не реальное событие)',
        provenance: 'hypothetical',
        sourceTable: 'v2_scenarios',
      });
    }

    const filtered = mode === 'ALL' || mode === 'COMPARISON' ? items : items.filter((i) => i.bucket === mode);
    res.json({
      mode,
      total: filtered.length,
      items: filtered.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 250),
      disclaimer: 'Записанные факты, неопределённые воспоминания и гипотетические сценарии строго разделены. Система не выдумывает недостающие события.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки временной линии Time Machine.');
  }
});

timeMachineRouter.get('/compare', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const p1From = strVal(req.query.p1From, 20);
    const p1To = strVal(req.query.p1To, 20);
    const p2From = strVal(req.query.p2From, 20);
    const p2To = strVal(req.query.p2To, 20);
    const checkins = listCheckins(profile.id);
    const summarise = (from: string, to: string) => {
      const slice = checkins.filter((c) => (!from || c.date >= from) && (!to || c.date <= to));
      const avg = (k: 'moodLevel' | 'energyLevel' | 'stressLevel') =>
        slice.length ? Math.round((slice.reduce((s, c) => s + Number(c[k] || 0), 0) / slice.length) * 10) / 10 : null;
      return { from, to, checkins: slice.length, avgMood: avg('moodLevel'), avgEnergy: avg('energyLevel'), avgStress: avg('stressLevel') };
    };
    res.json({
      periodA: summarise(p1From, p1To),
      periodB: summarise(p2From, p2To),
      note: 'Сравнение отражает только реально записанные наблюдения за выбранные периоды.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка сравнения периодов.');
  }
});

// ---------- DEEP WHAT IF ENGINE & DEEP MULTIVERSE ----------
type ScenPayload = Omit<
  V2ScenarioRecord,
  'id' | 'profileId' | 'kind' | 'parentScenarioId' | 'title' | 'status' | 'linkedGoalId' | 'version' | 'actualOutcomeReview' | 'createdAt' | 'updatedAt'
>;

function mapScenario(row: Record<string, unknown>): V2ScenarioRecord {
  const p = decJson<ScenPayload>(row.payload_enc, {
    initialConditions: '',
    assumptions: [],
    variables: [],
    developments: [],
    benefits: [],
    risks: [],
    uncertainties: [],
    requiredResources: [],
    obstacles: [],
    reversibleSteps: [],
    irreversibleSteps: [],
    earlyIndicators: [],
    alternativePaths: [],
    milestones: [],
    values: [],
    constraints: [],
  });
  return {
    id: String(row.id),
    profileId: String(row.profile_id),
    kind: (row.kind === 'multiverse_branch' ? 'multiverse_branch' : 'what_if'),
    parentScenarioId: row.parent_scenario_id ? String(row.parent_scenario_id) : null,
    title: String(row.title),
    status: String(row.status) as V2ScenarioRecord['status'],
    linkedGoalId: row.linked_goal_id ? String(row.linked_goal_id) : null,
    version: Number(row.version || 1),
    ...p,
    actualOutcomeReview: row.actual_outcome_enc ? decJson(row.actual_outcome_enc, null) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

scenariosRouter.get('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const kind = strVal(req.query.kind, 40);
    const rows = db.prepare('SELECT * FROM v2_scenarios WHERE profile_id = ? ORDER BY updated_at DESC').all(profile.id) as Array<Record<string, unknown>>;
    const items = rows.map(mapScenario).filter((s) => !kind || s.kind === kind);
    res.json({
      items,
      disclaimer: 'Сценарии и ветки Multiverse не являются прогнозами и не получают автоматического рейтинга «лучшего» выбора.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки сценариев.');
  }
});

scenariosRouter.post('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const title = strVal(b.title, 200);
    if (!title) {
      res.status(400).json({ code: 'TITLE_REQUIRED', message: 'Укажите название сценария.' });
      return;
    }
    const kind = b.kind === 'multiverse_branch' ? 'multiverse_branch' : 'what_if';
    const parentScenarioId = strVal(b.parentScenarioId, 80) || null;
    if (parentScenarioId) {
      const parent = db.prepare('SELECT id FROM v2_scenarios WHERE id = ? AND profile_id = ?').get(parentScenarioId, profile.id);
      if (!parent) {
        res.status(404).json({ code: 'PARENT_NOT_FOUND', message: 'Родительский сценарий не найден.' });
        return;
      }
    }
    const payload: ScenPayload = {
      initialConditions: strVal(b.initialConditions, 2000),
      assumptions: strArr(b.assumptions),
      variables: strArr(b.variables),
      developments: strArr(b.developments),
      benefits: strArr(b.benefits),
      risks: strArr(b.risks),
      uncertainties: strArr(b.uncertainties),
      requiredResources: strArr(b.requiredResources),
      obstacles: strArr(b.obstacles),
      reversibleSteps: strArr(b.reversibleSteps),
      irreversibleSteps: strArr(b.irreversibleSteps),
      earlyIndicators: strArr(b.earlyIndicators),
      alternativePaths: strArr(b.alternativePaths),
      milestones: strArr(b.milestones),
      values: strArr(b.values),
      constraints: strArr(b.constraints),
    };
    const id = v2Id(kind === 'multiverse_branch' ? 'mv' : 'wi');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO v2_scenarios (id, profile_id, kind, parent_scenario_id, title, status, version, payload_enc, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'active', 1, ?, ?, ?)
    `).run(id, profile.id, kind, parentScenarioId, title, encJson(payload), now, now);
    logAudit(profile.id, 'web', 'SCENARIO_CREATED', `kind=${kind}`);
    const row = db.prepare('SELECT * FROM v2_scenarios WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json(mapScenario(row));
  } catch (err) {
    sendError(res, err, 'Ошибка создания сценария.');
  }
});

scenariosRouter.post('/:id/branch', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const parentRow = db.prepare('SELECT * FROM v2_scenarios WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!parentRow) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Сценарий не найден.' });
      return;
    }
    const parent = mapScenario(parentRow);
    const b = req.body || {};
    const id = v2Id('mv');
    const now = new Date().toISOString();
    const payload: ScenPayload = {
      initialConditions: strVal(b.initialConditions, 2000) || parent.initialConditions,
      assumptions: b.assumptions !== undefined ? strArr(b.assumptions) : parent.assumptions,
      variables: b.variables !== undefined ? strArr(b.variables) : parent.variables,
      developments: b.developments !== undefined ? strArr(b.developments) : parent.developments,
      benefits: b.benefits !== undefined ? strArr(b.benefits) : parent.benefits,
      risks: b.risks !== undefined ? strArr(b.risks) : parent.risks,
      uncertainties: b.uncertainties !== undefined ? strArr(b.uncertainties) : parent.uncertainties,
      requiredResources: b.requiredResources !== undefined ? strArr(b.requiredResources) : parent.requiredResources,
      obstacles: b.obstacles !== undefined ? strArr(b.obstacles) : parent.obstacles,
      reversibleSteps: b.reversibleSteps !== undefined ? strArr(b.reversibleSteps) : parent.reversibleSteps,
      irreversibleSteps: b.irreversibleSteps !== undefined ? strArr(b.irreversibleSteps) : parent.irreversibleSteps,
      earlyIndicators: b.earlyIndicators !== undefined ? strArr(b.earlyIndicators) : parent.earlyIndicators,
      alternativePaths: b.alternativePaths !== undefined ? strArr(b.alternativePaths) : parent.alternativePaths,
      milestones: b.milestones !== undefined ? strArr(b.milestones) : parent.milestones,
      values: b.values !== undefined ? strArr(b.values) : parent.values,
      constraints: b.constraints !== undefined ? strArr(b.constraints) : parent.constraints,
    };
    const title = strVal(b.title, 200) || `Ветка от: ${parent.title}`;
    db.prepare(`
      INSERT INTO v2_scenarios (id, profile_id, kind, parent_scenario_id, title, status, version, payload_enc, created_at, updated_at)
      VALUES (?, ?, 'multiverse_branch', ?, ?, 'active', 1, ?, ?, ?)
    `).run(id, profile.id, parent.id, title, encJson(payload), now, now);
    const row = db.prepare('SELECT * FROM v2_scenarios WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json(mapScenario(row));
  } catch (err) {
    sendError(res, err, 'Ошибка создания ветки Multiverse.');
  }
});

scenariosRouter.patch('/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db.prepare('SELECT * FROM v2_scenarios WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Сценарий не найден.' });
      return;
    }
    const cur = mapScenario(row);
    const b = req.body || {};
    const payload: ScenPayload = {
      initialConditions: typeof b.initialConditions === 'string' ? strVal(b.initialConditions, 2000) : cur.initialConditions,
      assumptions: b.assumptions !== undefined ? strArr(b.assumptions) : cur.assumptions,
      variables: b.variables !== undefined ? strArr(b.variables) : cur.variables,
      developments: b.developments !== undefined ? strArr(b.developments) : cur.developments,
      benefits: b.benefits !== undefined ? strArr(b.benefits) : cur.benefits,
      risks: b.risks !== undefined ? strArr(b.risks) : cur.risks,
      uncertainties: b.uncertainties !== undefined ? strArr(b.uncertainties) : cur.uncertainties,
      requiredResources: b.requiredResources !== undefined ? strArr(b.requiredResources) : cur.requiredResources,
      obstacles: b.obstacles !== undefined ? strArr(b.obstacles) : cur.obstacles,
      reversibleSteps: b.reversibleSteps !== undefined ? strArr(b.reversibleSteps) : cur.reversibleSteps,
      irreversibleSteps: b.irreversibleSteps !== undefined ? strArr(b.irreversibleSteps) : cur.irreversibleSteps,
      earlyIndicators: b.earlyIndicators !== undefined ? strArr(b.earlyIndicators) : cur.earlyIndicators,
      alternativePaths: b.alternativePaths !== undefined ? strArr(b.alternativePaths) : cur.alternativePaths,
      milestones: b.milestones !== undefined ? strArr(b.milestones) : cur.milestones,
      values: b.values !== undefined ? strArr(b.values) : cur.values,
      constraints: b.constraints !== undefined ? strArr(b.constraints) : cur.constraints,
    };
    const now = new Date().toISOString();
    const outcomeEnc = b.actualOutcomeReview
      ? encJson({
          revisitedAt: now,
          whatMatched: strVal(b.actualOutcomeReview.whatMatched, 1000),
          whatDiffered: strVal(b.actualOutcomeReview.whatDiffered, 1000),
          incompleteAssumptions: strVal(b.actualOutcomeReview.incompleteAssumptions, 1000),
        })
      : (row.actual_outcome_enc as string | null);
    const status = b.actualOutcomeReview
      ? 'revisited'
      : ['active', 'revisited', 'archived'].includes(b.status)
        ? b.status
        : cur.status;
    db.prepare(`
      UPDATE v2_scenarios SET title = ?, status = ?, version = ?, payload_enc = ?, actual_outcome_enc = ?, updated_at = ?
      WHERE id = ? AND profile_id = ?
    `).run(strVal(b.title, 200) || cur.title, status, cur.version + 1, encJson(payload), outcomeEnc || null, now, cur.id, profile.id);
    const updated = db.prepare('SELECT * FROM v2_scenarios WHERE id = ?').get(cur.id) as Record<string, unknown>;
    res.json(mapScenario(updated));
  } catch (err) {
    sendError(res, err, 'Ошибка обновления сценария.');
  }
});

scenariosRouter.post('/:id/merge-to-goal', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db.prepare('SELECT * FROM v2_scenarios WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Сценарий не найден.' });
      return;
    }
    const sc = mapScenario(row);
    const now = new Date().toISOString();
    const goal = upsertGoal({
      id: v2Id('goal'),
      profileId: profile.id,
      title: strVal(req.body?.goalTitle, 180) || sc.title,
      category: 'Пересмотр из сценария',
      description: `Создано вручную из гипотетического сценария "${sc.title}". ${sc.initialConditions}`.slice(0, 1000),
      status: 'active',
      subtasks: sc.milestones.map((m, idx) => ({ id: `st_${idx}`, title: m, done: false })),
      createdAt: now,
      updatedAt: now,
    });
    db.prepare('UPDATE v2_scenarios SET linked_goal_id = ?, updated_at = ? WHERE id = ? AND profile_id = ?').run(
      goal.id,
      new Date().toISOString(),
      sc.id,
      profile.id
    );
    res.status(201).json({ scenarioId: sc.id, goal });
  } catch (err) {
    sendError(res, err, 'Ошибка переноса сценария в цель.');
  }
});

scenariosRouter.get('/compare', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const ids = strVal(req.query.ids, 500)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);
    const items = ids
      .map((id) => db.prepare('SELECT * FROM v2_scenarios WHERE id = ? AND profile_id = ?').get(id, profile.id) as Record<string, unknown> | undefined)
      .filter(Boolean)
      .map((r) => mapScenario(r!));
    res.json({
      scenarios: items,
      autoBestScenarioDeclared: false,
      note: 'Сравнение показывает различия в допущениях, рисках, ресурсах и обратимости без упрощённого общего балла.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка сравнения сценариев.');
  }
});

// ---------- DEEP ANTICIPATION ----------
anticipationsRouter.get('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const rows = db.prepare('SELECT * FROM v2_anticipations WHERE profile_id = ? ORDER BY updated_at DESC').all(profile.id) as Array<Record<string, unknown>>;
    res.json({
      items: rows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        eventDate: r.event_date ? String(r.event_date) : null,
        status: String(r.status),
        ...decJson(r.payload_enc, { expectations: [], concerns: [], questions: [], emotionalPrep: '', resourceChecklist: [], risks: [], actionDrafts: [] }),
        postReflection: r.post_reflection_enc ? decJson(r.post_reflection_enc, null) : null,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
      disclaimer: 'Подготовка не предсказывает реакции других людей и не заменяет живой диалог.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки Deep Anticipation.');
  }
});

anticipationsRouter.post('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const title = strVal(b.title, 200);
    if (!title) {
      res.status(400).json({ code: 'TITLE_REQUIRED', message: 'Укажите ситуацию для подготовки.' });
      return;
    }
    const id = v2Id('ant');
    const now = new Date().toISOString();
    const payload = {
      expectations: strArr(b.expectations),
      concerns: strArr(b.concerns),
      questions: strArr(b.questions),
      emotionalPrep: strVal(b.emotionalPrep, 1500),
      resourceChecklist: strArr(b.resourceChecklist),
      risks: strArr(b.risks),
      actionDrafts: strArr(b.actionDrafts),
    };
    db.prepare('INSERT INTO v2_anticipations (id, profile_id, title, event_date, status, payload_enc, created_at, updated_at) VALUES (?, ?, ?, ?, \'preparing\', ?, ?, ?)').run(
      id,
      profile.id,
      title,
      strVal(b.eventDate, 30) || null,
      encJson(payload),
      now,
      now
    );
    res.status(201).json({ id, title, eventDate: strVal(b.eventDate, 30) || null, status: 'preparing', ...payload, postReflection: null, createdAt: now, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка создания записи подготовки.');
  }
});

anticipationsRouter.post('/:id/reflect', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const existing = db.prepare('SELECT id FROM v2_anticipations WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id);
    if (!existing) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Запись подготовки не найдена.' });
      return;
    }
    const now = new Date().toISOString();
    const reflection = {
      reflectedAt: now,
      whatHappened: strVal(req.body?.whatHappened, 2000),
      vsExpectations: strVal(req.body?.vsExpectations, 1500),
      lessonWithoutBlame: strVal(req.body?.lessonWithoutBlame, 1500),
    };
    db.prepare("UPDATE v2_anticipations SET status = 'reflected', post_reflection_enc = ?, updated_at = ? WHERE id = ? AND profile_id = ?").run(
      encJson(reflection),
      now,
      req.params.id,
      profile.id
    );
    res.json({ id: req.params.id, status: 'reflected', postReflection: reflection });
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения рефлексии.');
  }
});

scenariosRouter.delete('/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const info = db.prepare('DELETE FROM v2_scenarios WHERE id = ? AND profile_id = ?').run(req.params.id, profile.id);
    if (!info.changes) { res.status(404).json({ code: 'NOT_FOUND', message: 'Сценарий не найден.' }); return; }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    sendError(res, err, 'Ошибка удаления сценария.');
  }
});

anticipationsRouter.delete('/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const info = db.prepare('DELETE FROM v2_anticipations WHERE id = ? AND profile_id = ?').run(req.params.id, profile.id);
    if (!info.changes) { res.status(404).json({ code: 'NOT_FOUND', message: 'Запись подготовки не найдена.' }); return; }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    sendError(res, err, 'Ошибка удаления записи подготовки.');
  }
});
