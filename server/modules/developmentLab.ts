import express from 'express';
import { DREAM_STAGES_11, LIFE_SIM_DOMAINS_10, type DreamStage, type LifeSimDomain10 } from '../../shared/v2Types';
import { db, upsertGoal } from '../db';
import { sendError } from '../middleware';
import { decJson, encJson, requireSoloProfile, strArr, strVal, v2Id } from './v2Helpers';

export const dreamsRouter = express.Router();
export const selfLabRouter = express.Router();
export const lifeSimulatorRouter = express.Router();
export const narrativesRouter = express.Router();

// Safety filter: Self Lab refuses experiments involving deprivation, self-harm, or deliberate conflict
const UNSAFE_EXPERIMENT_RE = /(депривац|не спать|голода|самоповрежд|спровоцировать конфликт|унизит|причинить боль|sleep depriv|starv|self[- ]harm|provoke conflict)/i;

// ---------- DEEP DREAM TO REALITY ----------
dreamsRouter.get('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const rows = db.prepare('SELECT * FROM v2_dreams WHERE profile_id = ? ORDER BY updated_at DESC').all(profile.id) as Array<Record<string, unknown>>;
    res.json({
      stages: DREAM_STAGES_11,
      items: rows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        stage: String(r.stage) as DreamStage,
        status: String(r.status),
        linkedGoalId: r.linked_goal_id ? String(r.linked_goal_id) : null,
        version: Number(r.version || 1),
        ...decJson(r.payload_enc, { description: '', meaning: '', vision: '', requirements: [], resources: [], obstacles: [], milestones: [], actions: [], reflection: '', evolutionNote: '' }),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки Dream to Reality.');
  }
});

dreamsRouter.post('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const title = strVal(b.title, 200);
    if (!title) {
      res.status(400).json({ code: 'TITLE_REQUIRED', message: 'Опишите мечту или замысел.' });
      return;
    }
    const stage: DreamStage = DREAM_STAGES_11.includes(b.stage) ? b.stage : 'DREAM';
    const payload = {
      description: strVal(b.description, 2500),
      meaning: strVal(b.meaning, 1200),
      vision: strVal(b.vision, 1500),
      requirements: strArr(b.requirements),
      resources: strArr(b.resources),
      obstacles: strArr(b.obstacles),
      milestones: strArr(b.milestones),
      actions: strArr(b.actions),
      reflection: strVal(b.reflection, 1500),
      evolutionNote: strVal(b.evolutionNote, 1200),
    };
    const id = v2Id('drm');
    const now = new Date().toISOString();
    db.prepare("INSERT INTO v2_dreams (id, profile_id, title, stage, status, version, payload_enc, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', 1, ?, ?, ?)").run(
      id,
      profile.id,
      title,
      stage,
      encJson(payload),
      now,
      now
    );
    res.status(201).json({ id, title, stage, status: 'active', linkedGoalId: null, version: 1, ...payload, createdAt: now, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения мечты.');
  }
});

dreamsRouter.patch('/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db.prepare('SELECT * FROM v2_dreams WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Мечта не найдена.' });
      return;
    }
    const curP = decJson<Record<string, unknown>>(row.payload_enc, {});
    const b = req.body || {};
    const stage = DREAM_STAGES_11.includes(b.stage) ? b.stage : String(row.stage);
    const status = ['active', 'paused', 'evolved', 'archived_without_shame'].includes(b.status) ? b.status : String(row.status);
    const nextP = {
      description: typeof b.description === 'string' ? strVal(b.description, 2500) : curP.description || '',
      meaning: typeof b.meaning === 'string' ? strVal(b.meaning, 1200) : curP.meaning || '',
      vision: typeof b.vision === 'string' ? strVal(b.vision, 1500) : curP.vision || '',
      requirements: b.requirements !== undefined ? strArr(b.requirements) : curP.requirements || [],
      resources: b.resources !== undefined ? strArr(b.resources) : curP.resources || [],
      obstacles: b.obstacles !== undefined ? strArr(b.obstacles) : curP.obstacles || [],
      milestones: b.milestones !== undefined ? strArr(b.milestones) : curP.milestones || [],
      actions: b.actions !== undefined ? strArr(b.actions) : curP.actions || [],
      reflection: typeof b.reflection === 'string' ? strVal(b.reflection, 1500) : curP.reflection || '',
      evolutionNote: typeof b.evolutionNote === 'string' ? strVal(b.evolutionNote, 1200) : curP.evolutionNote || '',
    };
    const now = new Date().toISOString();
    let linkedGoalId = row.linked_goal_id ? String(row.linked_goal_id) : null;
    if (b.promoteToGoal && !linkedGoalId) {
      const g = upsertGoal({
        id: v2Id('goal'),
        profileId: profile.id,
        title: strVal(b.title, 180) || String(row.title),
        category: 'Из мечты',
        description: String(nextP.vision || nextP.description).slice(0, 800),
        status: 'active',
        subtasks: (nextP.actions as string[]).map((a, i) => ({ id: `dr_${i}`, title: a, done: false })),
        createdAt: now,
        updatedAt: now,
      });
      linkedGoalId = g.id;
    }
    db.prepare('UPDATE v2_dreams SET title = ?, stage = ?, status = ?, linked_goal_id = ?, version = ?, payload_enc = ?, updated_at = ? WHERE id = ? AND profile_id = ?').run(
      strVal(b.title, 200) || String(row.title),
      stage,
      status,
      linkedGoalId,
      Number(row.version || 1) + 1,
      encJson(nextP),
      now,
      req.params.id,
      profile.id
    );
    res.json({ id: req.params.id, title: strVal(b.title, 200) || String(row.title), stage, status, linkedGoalId, version: Number(row.version || 1) + 1, ...nextP, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка обновления мечты.');
  }
});

// ---------- DEEP SELF LAB ----------
selfLabRouter.get('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const rows = db.prepare('SELECT * FROM v2_experiments WHERE profile_id = ? ORDER BY updated_at DESC').all(profile.id) as Array<Record<string, unknown>>;
    res.json({
      items: rows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        decision: String(r.decision),
        durationDays: Number(r.duration_days || 7),
        ...decJson(r.payload_enc, { question: '', purpose: '', expectations: '', conditions: '', observations: [], results: '', interpretation: '', limitations: '' }),
        nonCausalNotice: 'Сравнение экспериментов показывает возможные наблюдения, но не доказывает причинность.',
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки Self Lab.');
  }
});

selfLabRouter.post('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const title = strVal(b.title, 200);
    const combinedText = `${title} ${strVal(b.question, 600)} ${strVal(b.purpose, 600)} ${strVal(b.conditions, 600)}`;
    if (!title) {
      res.status(400).json({ code: 'TITLE_REQUIRED', message: 'Укажите название добровольного эксперимента.' });
      return;
    }
    if (UNSAFE_EXPERIMENT_RE.test(combinedText)) {
      res.status(422).json({
        code: 'UNSAFE_EXPERIMENT_BLOCKED',
        message: 'Self Lab не поддерживает эксперименты с депривацией, конфликтами, болью или риском для здоровья.',
      });
      return;
    }
    const id = v2Id('exp');
    const now = new Date().toISOString();
    const durationDays = Math.max(1, Math.min(90, Number(b.durationDays || 7)));
    const payload = {
      question: strVal(b.question, 1000),
      purpose: strVal(b.purpose, 1000),
      expectations: strVal(b.expectations, 1000),
      conditions: strVal(b.conditions, 1000),
      observations: strArr(b.observations),
      results: strVal(b.results, 1500),
      interpretation: strVal(b.interpretation, 1500),
      limitations: strVal(b.limitations, 1000),
    };
    db.prepare("INSERT INTO v2_experiments (id, profile_id, title, decision, duration_days, payload_enc, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, ?, ?, ?)").run(
      id,
      profile.id,
      title,
      durationDays,
      encJson(payload),
      now,
      now
    );
    res.status(201).json({ id, title, decision: 'active', durationDays, ...payload, createdAt: now, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка создания эксперимента.');
  }
});

selfLabRouter.patch('/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db.prepare('SELECT * FROM v2_experiments WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Эксперимент не найден.' });
      return;
    }
    const curP = decJson<Record<string, unknown>>(row.payload_enc, {});
    const b = req.body || {};
    const decision = ['active', 'continue', 'modify', 'stop'].includes(b.decision) ? b.decision : String(row.decision);
    const observations = Array.isArray(curP.observations) ? [...(curP.observations as string[])] : [];
    if (typeof b.addObservation === 'string' && b.addObservation.trim()) {
      observations.push(`${new Date().toISOString().slice(0, 10)}: ${b.addObservation.trim().slice(0, 300)}`);
    }
    const nextP = {
      ...curP,
      observations: b.observations !== undefined ? strArr(b.observations) : observations,
      results: typeof b.results === 'string' ? strVal(b.results, 1500) : curP.results || '',
      interpretation: typeof b.interpretation === 'string' ? strVal(b.interpretation, 1500) : curP.interpretation || '',
      limitations: typeof b.limitations === 'string' ? strVal(b.limitations, 1000) : curP.limitations || '',
    };
    const now = new Date().toISOString();
    db.prepare('UPDATE v2_experiments SET decision = ?, payload_enc = ?, updated_at = ? WHERE id = ? AND profile_id = ?').run(
      decision,
      encJson(nextP),
      now,
      req.params.id,
      profile.id
    );
    res.json({ id: req.params.id, title: String(row.title), decision, durationDays: Number(row.duration_days), ...nextP, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка обновления эксперимента.');
  }
});

// ---------- DEEP LIFE SIMULATOR ----------
lifeSimulatorRouter.get('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const rows = db.prepare('SELECT * FROM v2_life_simulations WHERE profile_id = ? ORDER BY created_at DESC').all(profile.id) as Array<Record<string, unknown>>;
    res.json({
      domains: LIFE_SIM_DOMAINS_10,
      items: rows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        includedDomains: JSON.parse(String(r.included_domains_json || '[]')) as LifeSimDomain10[],
        ...decJson(r.payload_enc, { changeDescription: '', interactions: [], resources: [], tradeOffs: [] }),
        nonCausalNotice: 'Взаимосвязи сфер носят исследовательский характер и не являются доказанной причинностью.',
        createdAt: String(r.created_at),
      })),
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки Life Simulator.');
  }
});

lifeSimulatorRouter.post('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const title = strVal(b.title, 200);
    if (!title) {
      res.status(400).json({ code: 'TITLE_REQUIRED', message: 'Укажите название симуляции.' });
      return;
    }
    const includedDomains = (Array.isArray(b.includedDomains) ? b.includedDomains : []).filter((d: unknown) =>
      typeof d === 'string' && LIFE_SIM_DOMAINS_10.includes(d as LifeSimDomain10)
    ) as LifeSimDomain10[];
    const interactions = Array.isArray(b.interactions)
      ? b.interactions.slice(0, 30).map((it: Record<string, unknown>) => ({
          fromDomain: strVal(it.fromDomain, 50),
          toDomain: strVal(it.toDomain, 50),
          effectType: ['positive', 'negative', 'dependency', 'uncertainty', 'conflict', 'trade_off'].includes(String(it.effectType))
            ? String(it.effectType)
            : 'uncertainty',
          note: strVal(it.note, 400),
          evidenceLevel: strVal(it.evidenceLevel, 60) || 'user_hypothesis',
        }))
      : [];
    const payload = {
      changeDescription: strVal(b.changeDescription, 1500),
      interactions,
      resources: strArr(b.resources),
      tradeOffs: strArr(b.tradeOffs),
    };
    const id = v2Id('sim');
    const now = new Date().toISOString();
    db.prepare('INSERT INTO v2_life_simulations (id, profile_id, title, included_domains_json, payload_enc, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      id,
      profile.id,
      title,
      JSON.stringify(includedDomains),
      encJson(payload),
      now,
      now
    );
    res.status(201).json({ id, title, includedDomains, ...payload, nonCausalNotice: 'Взаимосвязи сфер носят исследовательский характер и не являются доказанной причинностью.', createdAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения симуляции.');
  }
});

lifeSimulatorRouter.patch('/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db.prepare('SELECT * FROM v2_life_simulations WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Симуляция не найдена.' });
      return;
    }
    const curP = decJson<Record<string, unknown>>(row.payload_enc, {});
    const b = req.body || {};
    const includedDomains = Array.isArray(b.includedDomains)
      ? (b.includedDomains as unknown[]).filter((d): d is LifeSimDomain10 => typeof d === 'string' && LIFE_SIM_DOMAINS_10.includes(d as LifeSimDomain10))
      : (JSON.parse(String(row.included_domains_json || '[]')) as LifeSimDomain10[]);
    const nextP = {
      ...curP,
      changeDescription: typeof b.changeDescription === 'string' ? strVal(b.changeDescription, 1500) : curP.changeDescription || '',
      resources: b.resources !== undefined ? strArr(b.resources) : curP.resources || [],
      tradeOffs: b.tradeOffs !== undefined ? strArr(b.tradeOffs) : curP.tradeOffs || [],
    };
    const nextTitle = strVal(b.title, 200) || String(row.title);
    const now = new Date().toISOString();
    db.prepare('UPDATE v2_life_simulations SET title = ?, included_domains_json = ?, payload_enc = ?, updated_at = ? WHERE id = ? AND profile_id = ?').run(
      nextTitle,
      JSON.stringify(includedDomains),
      encJson(nextP),
      now,
      req.params.id,
      profile.id
    );
    res.json({ id: req.params.id, title: nextTitle, includedDomains, ...nextP, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка обновления симуляции.');
  }
});

// ---------- DEEP LIFE NARRATIVE ----------
narrativesRouter.get('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const rows = db.prepare('SELECT * FROM v2_narratives WHERE profile_id = ? ORDER BY updated_at DESC').all(profile.id) as Array<Record<string, unknown>>;
    res.json({
      items: rows.map((r) => ({
        id: String(r.id),
        chapterType: String(r.chapter_type),
        title: String(r.title),
        approvalState: String(r.approval_state),
        periodLabel: r.period_label ? String(r.period_label) : null,
        ...decJson(r.payload_enc, { narrativeText: '', people: [], lessons: [], valueShifts: [], perspectives: [], uncertaintyNote: '' }),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки Life Narrative.');
  }
});

narrativesRouter.post('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const title = strVal(b.title, 200);
    if (!title) {
      res.status(400).json({ code: 'TITLE_REQUIRED', message: 'Укажите название главы или события.' });
      return;
    }
    const chapterType = ['chapter', 'event', 'turning_point', 'experience', 'lesson', 'value_shift', 'unfinished', 'achievement', 'new_beginning'].includes(b.chapterType)
      ? b.chapterType
      : 'chapter';
    // AI drafts ALWAYS land as unapproved until user explicitly reviews & approves!
    const approvalState = b.origin === 'ai' ? 'ai_draft_unapproved' : 'user_authored';
    const payload = {
      narrativeText: strVal(b.narrativeText, 6000),
      people: strArr(b.people),
      lessons: strArr(b.lessons),
      valueShifts: strArr(b.valueShifts),
      perspectives: strArr(b.perspectives),
      uncertaintyNote: strVal(b.uncertaintyNote, 800),
    };
    const id = v2Id('nar');
    const now = new Date().toISOString();
    db.prepare('INSERT INTO v2_narratives (id, profile_id, chapter_type, title, approval_state, period_label, payload_enc, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      id,
      profile.id,
      chapterType,
      title,
      approvalState,
      strVal(b.periodLabel, 80) || null,
      encJson(payload),
      now,
      now
    );
    res.status(201).json({ id, chapterType, title, approvalState, periodLabel: strVal(b.periodLabel, 80) || null, ...payload, createdAt: now, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения главы.');
  }
});

narrativesRouter.patch('/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db.prepare('SELECT * FROM v2_narratives WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Глава не найдена.' });
      return;
    }
    const curP = decJson<Record<string, unknown>>(row.payload_enc, {});
    const b = req.body || {};
    const nextP = {
      ...curP,
      narrativeText: typeof b.narrativeText === 'string' ? strVal(b.narrativeText, 6000) : curP.narrativeText || '',
      people: b.people !== undefined ? strArr(b.people) : curP.people || [],
      lessons: b.lessons !== undefined ? strArr(b.lessons) : curP.lessons || [],
      valueShifts: b.valueShifts !== undefined ? strArr(b.valueShifts) : curP.valueShifts || [],
      perspectives: b.perspectives !== undefined ? strArr(b.perspectives) : curP.perspectives || [],
      uncertaintyNote: typeof b.uncertaintyNote === 'string' ? strVal(b.uncertaintyNote, 800) : curP.uncertaintyNote || '',
    };
    const nextTitle = strVal(b.title, 200) || String(row.title);
    // Editing resets approval state so modified text requires fresh review
    const nextApproval = b.origin === 'ai' ? 'ai_draft_unapproved' : 'user_authored';
    const now = new Date().toISOString();
    db.prepare('UPDATE v2_narratives SET title = ?, approval_state = ?, payload_enc = ?, updated_at = ? WHERE id = ? AND profile_id = ?').run(
      nextTitle,
      nextApproval,
      encJson(nextP),
      now,
      req.params.id,
      profile.id
    );
    res.json({ id: req.params.id, title: nextTitle, approvalState: nextApproval, ...nextP, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка обновления главы.');
  }
});

narrativesRouter.post('/:id/approve', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const info = db
      .prepare("UPDATE v2_narratives SET approval_state = 'user_approved', updated_at = ? WHERE id = ? AND profile_id = ?")
      .run(new Date().toISOString(), req.params.id, profile.id);
    if (!info.changes) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Глава не найдена.' });
      return;
    }
    res.json({ id: req.params.id, approvalState: 'user_approved' });
  } catch (err) {
    sendError(res, err, 'Ошибка утверждения нарратива.');
  }
});

for (const [router, table, label] of [
  [dreamsRouter, 'v2_dreams', 'Мечта'],
  [selfLabRouter, 'v2_experiments', 'Эксперимент'],
  [lifeSimulatorRouter, 'v2_life_simulations', 'Симуляция'],
  [narrativesRouter, 'v2_narratives', 'Глава'],
] as const) {
  router.delete('/:id', (req, res) => {
    try {
      const profile = requireSoloProfile(req, res);
      if (!profile) return;
      const info = db.prepare(`DELETE FROM ${table} WHERE id = ? AND profile_id = ?`).run(req.params.id, profile.id);
      if (!info.changes) { res.status(404).json({ code: 'NOT_FOUND', message: `${label} не найдена.` }); return; }
      res.json({ deleted: true, id: req.params.id });
    } catch (err) {
      sendError(res, err, 'Ошибка удаления записи.');
    }
  });
}
