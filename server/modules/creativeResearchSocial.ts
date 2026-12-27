import express from 'express';
import { db } from '../db';
import { sendError } from '../middleware';
import { decJson, encJson, requireSoloProfile, strArr, strVal, v2Id } from './v2Helpers';

export const creativeStudioRouter = express.Router();
export const researchLabRouter = express.Router();
export const socialIntelRouter = express.Router();

// ---------- DEEP CREATIVE STUDIO ----------
creativeStudioRouter.get('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const rows = db.prepare('SELECT * FROM v2_creative_projects WHERE profile_id = ? ORDER BY updated_at DESC').all(profile.id) as Array<Record<string, unknown>>;
    res.json({
      items: rows.map((r) => ({
        id: String(r.id),
        kind: String(r.kind),
        title: String(r.title),
        status: String(r.status),
        version: Number(r.version || 1),
        ...decJson(r.payload_enc, { description: '', objective: '', references: [], materials: [], tasks: [], milestones: [], notes: '', collaborators: [], linkedNodeIds: [], mediaGenerationAvailable: false }),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
      note: 'Студия не заявляет о генерации аудио/видео/изображений без подключённого внешнего адаптера.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки Creative Studio.');
  }
});

creativeStudioRouter.post('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const title = strVal(b.title, 200);
    if (!title) {
      res.status(400).json({ code: 'TITLE_REQUIRED', message: 'Укажите название идеи или проекта.' });
      return;
    }
    const kind = ['idea', 'project', 'writing', 'music', 'visual', 'research_note', 'inspiration', 'experiment'].includes(b.kind) ? b.kind : 'project';
    const payload = {
      description: strVal(b.description, 3000),
      objective: strVal(b.objective, 1000),
      references: strArr(b.references),
      materials: strArr(b.materials),
      tasks: strArr(b.tasks),
      milestones: strArr(b.milestones),
      notes: strVal(b.notes, 3000),
      collaborators: strArr(b.collaborators),
      linkedNodeIds: strArr(b.linkedNodeIds),
      mediaGenerationAvailable: false,
    };
    const id = v2Id('crt');
    const now = new Date().toISOString();
    db.prepare("INSERT INTO v2_creative_projects (id, profile_id, kind, title, status, version, payload_enc, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', 1, ?, ?, ?)").run(
      id,
      profile.id,
      kind,
      title,
      encJson(payload),
      now,
      now
    );
    res.status(201).json({ id, kind, title, status: 'active', version: 1, ...payload, createdAt: now, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения проекта Creative Studio.');
  }
});

creativeStudioRouter.patch('/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db.prepare('SELECT * FROM v2_creative_projects WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Проект не найден.' });
      return;
    }
    const curP = decJson<Record<string, unknown>>(row.payload_enc, {});
    const b = req.body || {};
    const status = ['active', 'paused', 'completed', 'archived'].includes(b.status) ? b.status : String(row.status);
    const nextP = {
      ...curP,
      description: typeof b.description === 'string' ? strVal(b.description, 3000) : curP.description || '',
      objective: typeof b.objective === 'string' ? strVal(b.objective, 1000) : curP.objective || '',
      tasks: b.tasks !== undefined ? strArr(b.tasks) : curP.tasks || [],
      milestones: b.milestones !== undefined ? strArr(b.milestones) : curP.milestones || [],
      notes: typeof b.notes === 'string' ? strVal(b.notes, 3000) : curP.notes || '',
      references: b.references !== undefined ? strArr(b.references) : curP.references || [],
    };
    const now = new Date().toISOString();
    const nextVer = Number(row.version || 1) + 1;
    db.prepare('UPDATE v2_creative_projects SET title = ?, status = ?, version = ?, payload_enc = ?, updated_at = ? WHERE id = ? AND profile_id = ?').run(
      strVal(b.title, 200) || String(row.title),
      status,
      nextVer,
      encJson(nextP),
      now,
      req.params.id,
      profile.id
    );
    res.json({ id: req.params.id, kind: String(row.kind), title: strVal(b.title, 200) || String(row.title), status, version: nextVer, ...nextP, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка обновления проекта Creative Studio.');
  }
});

// ---------- DEEP RESEARCH LAB ----------
researchLabRouter.get('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const rows = db.prepare('SELECT * FROM v2_research_projects WHERE profile_id = ? ORDER BY updated_at DESC').all(profile.id) as Array<Record<string, unknown>>;
    res.json({
      items: rows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        status: String(r.status),
        version: Number(r.version || 1),
        ...decJson(r.payload_enc, { question: '', sources: [], evidence: [], contradictions: [], hypotheses: [], findings: '', openQuestions: [], uncertaintyNote: '' }),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
      note: 'Цитаты и источники не генерируются автоматически; сохраняются только проверенные ссылки пользователя.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки Research Lab.');
  }
});

researchLabRouter.post('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const title = strVal(b.title, 200);
    if (!title) {
      res.status(400).json({ code: 'TITLE_REQUIRED', message: 'Укажите тему исследования.' });
      return;
    }
    const sources = Array.isArray(b.sources)
      ? b.sources.slice(0, 50).map((s: Record<string, unknown>) => ({
          title: strVal(s.title, 200),
          url: strVal(s.url, 400),
          origin: s.origin === 'ai_interpretation' ? 'ai_interpretation' : 'user_source',
        }))
      : [];
    const payload = {
      question: strVal(b.question, 1000),
      sources,
      evidence: strArr(b.evidence),
      contradictions: strArr(b.contradictions),
      hypotheses: strArr(b.hypotheses),
      findings: strVal(b.findings, 3000),
      openQuestions: strArr(b.openQuestions),
      uncertaintyNote: strVal(b.uncertaintyNote, 800),
    };
    const id = v2Id('res');
    const now = new Date().toISOString();
    db.prepare("INSERT INTO v2_research_projects (id, profile_id, title, status, version, payload_enc, created_at, updated_at) VALUES (?, ?, ?, 'open', 1, ?, ?, ?)").run(
      id,
      profile.id,
      title,
      encJson(payload),
      now,
      now
    );
    res.status(201).json({ id, title, status: 'open', version: 1, ...payload, createdAt: now, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка создания исследования.');
  }
});

researchLabRouter.patch('/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db.prepare('SELECT * FROM v2_research_projects WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Исследование не найдено.' });
      return;
    }
    const curP = decJson<Record<string, unknown>>(row.payload_enc, {});
    const b = req.body || {};
    const status = ['open', 'active', 'concluded', 'archived'].includes(b.status) ? b.status : String(row.status);
    const nextP = {
      ...curP,
      question: typeof b.question === 'string' ? strVal(b.question, 1000) : curP.question || '',
      evidence: b.evidence !== undefined ? strArr(b.evidence) : curP.evidence || [],
      contradictions: b.contradictions !== undefined ? strArr(b.contradictions) : curP.contradictions || [],
      hypotheses: b.hypotheses !== undefined ? strArr(b.hypotheses) : curP.hypotheses || [],
      findings: typeof b.findings === 'string' ? strVal(b.findings, 3000) : curP.findings || '',
      openQuestions: b.openQuestions !== undefined ? strArr(b.openQuestions) : curP.openQuestions || [],
      uncertaintyNote: typeof b.uncertaintyNote === 'string' ? strVal(b.uncertaintyNote, 800) : curP.uncertaintyNote || '',
    };
    const now = new Date().toISOString();
    const nextVer = Number(row.version || 1) + 1;
    const nextTitle = strVal(b.title, 200) || String(row.title);
    db.prepare('UPDATE v2_research_projects SET title = ?, status = ?, version = ?, payload_enc = ?, updated_at = ? WHERE id = ? AND profile_id = ?').run(
      nextTitle,
      status,
      nextVer,
      encJson(nextP),
      now,
      req.params.id,
      profile.id
    );
    res.json({ id: req.params.id, title: nextTitle, status, version: nextVer, ...nextP, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка обновления исследования.');
  }
});

// ---------- DEEP SOCIAL INTELLIGENCE (voluntary context; NO secret third-party profiling) ----------
socialIntelRouter.get('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const rows = db.prepare('SELECT * FROM v2_social_contacts WHERE profile_id = ? ORDER BY updated_at DESC').all(profile.id) as Array<Record<string, unknown>>;
    res.json({
      items: rows.map((r) => ({
        id: String(r.id),
        displayLabel: String(r.display_label),
        connectionKind: String(r.connection_kind),
        ...decJson(r.payload_enc, { communicationPreferences: '', sharedExperiences: [], boundaries: [], conversationPrep: '', notes: '' }),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
      privacyInvariant: 'Только добровольные заметки владельца профиля. Скрытое психологическое профилирование третьих лиц запрещено.',
    });
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки Social Intelligence.');
  }
});

socialIntelRouter.post('/', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const b = req.body || {};
    const displayLabel = strVal(b.displayLabel, 120);
    if (!displayLabel) {
      res.status(400).json({ code: 'LABEL_REQUIRED', message: 'Укажите имя или обозначение человека.' });
      return;
    }
    const payload = {
      communicationPreferences: strVal(b.communicationPreferences, 1000),
      sharedExperiences: strArr(b.sharedExperiences),
      boundaries: strArr(b.boundaries),
      conversationPrep: strVal(b.conversationPrep, 1200),
      notes: strVal(b.notes, 1500),
    };
    const id = v2Id('soc');
    const now = new Date().toISOString();
    db.prepare('INSERT INTO v2_social_contacts (id, profile_id, display_label, connection_kind, payload_enc, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      id,
      profile.id,
      displayLabel,
      strVal(b.connectionKind, 40) || 'friend',
      encJson(payload),
      now,
      now
    );
    res.status(201).json({ id, displayLabel, connectionKind: strVal(b.connectionKind, 40) || 'friend', ...payload, createdAt: now, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения контакта.');
  }
});

socialIntelRouter.patch('/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const row = db.prepare('SELECT * FROM v2_social_contacts WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Запись не найдена.' });
      return;
    }
    const curP = decJson<Record<string, unknown>>(row.payload_enc, {});
    const b = req.body || {};
    const nextLabel = strVal(b.displayLabel, 120) || String(row.display_label);
    const nextKind = strVal(b.connectionKind, 40) || String(row.connection_kind);
    const nextP = {
      communicationPreferences: typeof b.communicationPreferences === 'string' ? strVal(b.communicationPreferences, 1000) : curP.communicationPreferences || '',
      sharedExperiences: b.sharedExperiences !== undefined ? strArr(b.sharedExperiences) : curP.sharedExperiences || [],
      boundaries: b.boundaries !== undefined ? strArr(b.boundaries) : curP.boundaries || [],
      conversationPrep: typeof b.conversationPrep === 'string' ? strVal(b.conversationPrep, 1200) : curP.conversationPrep || '',
      notes: typeof b.notes === 'string' ? strVal(b.notes, 1500) : curP.notes || '',
    };
    const now = new Date().toISOString();
    db.prepare('UPDATE v2_social_contacts SET display_label = ?, connection_kind = ?, payload_enc = ?, updated_at = ? WHERE id = ? AND profile_id = ?').run(
      nextLabel,
      nextKind,
      encJson(nextP),
      now,
      req.params.id,
      profile.id
    );
    res.json({ id: req.params.id, displayLabel: nextLabel, connectionKind: nextKind, ...nextP, updatedAt: now });
  } catch (err) {
    sendError(res, err, 'Ошибка обновления записи.');
  }
});

socialIntelRouter.delete('/:id', (req, res) => {
  try {
    const profile = requireSoloProfile(req, res);
    if (!profile) return;
    const info = db.prepare('DELETE FROM v2_social_contacts WHERE id = ? AND profile_id = ?').run(req.params.id, profile.id);
    if (!info.changes) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Запись не найдена.' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    sendError(res, err, 'Ошибка удаления записи.');
  }
});

for (const [router, table] of [
  [creativeStudioRouter, 'v2_creative_projects'],
  [researchLabRouter, 'v2_research_projects'],
] as const) {
  router.delete('/:id', (req, res) => {
    try {
      const profile = requireSoloProfile(req, res);
      if (!profile) return;
      const info = db.prepare(`DELETE FROM ${table} WHERE id = ? AND profile_id = ?`).run(req.params.id, profile.id);
      if (!info.changes) { res.status(404).json({ code: 'NOT_FOUND', message: 'Запись не найдена.' }); return; }
      res.json({ deleted: true, id: req.params.id });
    } catch (err) {
      sendError(res, err, 'Ошибка удаления записи.');
    }
  });
}
