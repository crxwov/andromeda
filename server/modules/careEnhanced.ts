import express from 'express';
import type {
  CareDelegationDataType,
  CareHelpRequest,
  CareSupportPlan,
  CareTimelineEntry,
} from '../../shared/types';
import { hasAuthAccount } from '../auth';
import { decryptSensitive, encryptSensitive } from '../crypto';
import { db, getProfile, logAudit } from '../db';
import { getAuthToken, isMinorsCareFlagEnabled, resolveProfile, sendError, validateAndTouchSession } from '../middleware';
import {
  addInternalClinicalNote,
  assertCareAccess,
  createCareDelegation,
  isProductionEnvironment,
  listAllCareDelegations,
  listInternalClinicalNotes,
  revokeCareDelegation,
} from '../security/core';

export const careExtendedRouter = express.Router();

const ALLOWED_DELEGATION_TYPES: CareDelegationDataType[] = [
  'timeline',
  'support_plan',
  'help_requests',
  'alerts',
  'internal_notes',
  'solo_summary',
  'export',
];

function getRequestAuth(req: express.Request) {
  return validateAndTouchSession(getAuthToken(req));
}

careExtendedRouter.get('/delegations', (req, res) => {
  try {
    const auth = getRequestAuth(req);
    if (hasAuthAccount() && !auth.authenticated) {
      res.status(401).json({ code: 'AUTH_REQUIRED', message: 'Требуется аутентификация.' });
      return;
    }
    if (!hasAuthAccount() && isProductionEnvironment()) {
      res.status(403).json({ code: 'DEMO_MODE_DISABLED_IN_PRODUCTION', message: 'Демо-режим отключён в production.' });
      return;
    }
    const wardFilter = typeof req.query.wardProfileId === 'string' ? req.query.wardProfileId.trim() : undefined;
    let list = listAllCareDelegations();
    if (wardFilter) {
      list = list.filter((d) => d.wardProfileId === wardFilter);
    }
    if (auth.hasAccount) {
      if (auth.accountRole === 'specialist') {
        list = list.filter((d) => d.specialistAccountId === auth.accountId);
      } else if (auth.accountRole === 'member') {
        list = list.filter((d) => (auth.allowedProfileIds || []).includes(d.wardProfileId));
      }
    }
    res.json(list);
  } catch (err) {
    sendError(res, err, 'Ошибка получения назначений CARE.');
  }
});

careExtendedRouter.post('/delegations', (req, res) => {
  try {
    const auth = getRequestAuth(req);
    if (hasAuthAccount() && !auth.authenticated) {
      res.status(401).json({ code: 'AUTH_REQUIRED', message: 'Требуется аутентификация.' });
      return;
    }
    if (!hasAuthAccount() && isProductionEnvironment()) {
      res.status(403).json({ code: 'DEMO_MODE_DISABLED_IN_PRODUCTION', message: 'Демо-режим отключён в production.' });
      return;
    }

    const { wardProfileId, specialistAccountId, purpose, allowedDataTypes, expiresAt } = (req.body || {}) as {
      wardProfileId?: string;
      specialistAccountId?: string;
      purpose?: string;
      allowedDataTypes?: CareDelegationDataType[];
      expiresAt?: string;
    };

    if (!wardProfileId?.trim() || !specialistAccountId?.trim() || !purpose?.trim()) {
      res.status(400).json({ code: 'INVALID_DELEGATION', message: 'Укажите wardProfileId, specialistAccountId и цель назначения.' });
      return;
    }

    if (auth.hasAccount) {
      const canDelegateAsAdmin = auth.accountRole === 'owner' || auth.accountRole === 'care_admin';
      const canDelegateAsWard = auth.accountRole === 'member' && (auth.allowedProfileIds || []).includes(wardProfileId.trim());
      if (!canDelegateAsAdmin && !canDelegateAsWard) {
        res.status(403).json({
          code: 'DELEGATION_FORBIDDEN',
          message: 'Создавать назначения CARE могут только владелец, администратор или сам подопечный.',
        });
        return;
      }
    }

    const ward = getProfile(wardProfileId.trim());
    if (!ward) {
      res.status(404).json({ code: 'PROFILE_NOT_FOUND', message: 'Профиль подопечного CARE не найден.' });
      return;
    }
    if (ward.mode !== 'care') {
      res.status(403).json({ code: 'CARE_ONLY', message: 'Назначение возможно только для профиля в режиме CARE.' });
      return;
    }
    if (ward.ageGroup !== 'adult' && !isMinorsCareFlagEnabled()) {
      res.status(403).json({ code: 'MINORS_CARE_DISABLED', message: 'Режим для несовершеннолетних отключён.' });
      return;
    }

    const cleanedTypes = Array.isArray(allowedDataTypes)
      ? allowedDataTypes.filter((t): t is CareDelegationDataType => ALLOWED_DELEGATION_TYPES.includes(t))
      : [];
    if (cleanedTypes.length === 0) {
      res.status(400).json({ code: 'INVALID_DATA_TYPES', message: 'Укажите хотя бы один разрешённый тип данных.' });
      return;
    }

    const resolvedExpiry =
      expiresAt && !Number.isNaN(Date.parse(expiresAt))
        ? new Date(expiresAt).toISOString()
        : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const record = createCareDelegation({
      wardProfileId: ward.id,
      specialistAccountId: specialistAccountId.trim(),
      purpose: purpose.trim(),
      allowedDataTypes: cleanedTypes,
      expiresAt: resolvedExpiry,
      createdByAccountId: auth.accountId || 'demo',
    });
    logAudit(ward.id, 'web', 'CARE_DELEGATION_CREATED', `Создано назначение ${record.id} для специалиста ${record.specialistAccountId}`);
    res.status(201).json(record);
  } catch (err) {
    sendError(res, err, 'Ошибка создания назначения CARE.');
  }
});

careExtendedRouter.delete('/delegations/:id', (req, res) => {
  try {
    const auth = getRequestAuth(req);
    if (hasAuthAccount() && !auth.authenticated) {
      res.status(401).json({ code: 'AUTH_REQUIRED', message: 'Требуется аутентификация.' });
      return;
    }
    const existing = listAllCareDelegations().find((d) => d.id === req.params.id);
    if (!existing) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Назначение не найдено.' });
      return;
    }
    if (auth.hasAccount) {
      const canRevoke =
        auth.accountRole === 'owner' ||
        auth.accountRole === 'care_admin' ||
        (auth.accountRole === 'member' && (auth.allowedProfileIds || []).includes(existing.wardProfileId));
      if (!canRevoke) {
        res.status(403).json({ code: 'DELEGATION_FORBIDDEN', message: 'Нет прав на отзыв этого назначения CARE.' });
        return;
      }
    }
    const revoked = revokeCareDelegation(req.params.id);
    logAudit(existing.wardProfileId, 'web', 'CARE_DELEGATION_REVOKED', `Отозвано назначение ${req.params.id}`);
    res.json(revoked);
  } catch (err) {
    sendError(res, err, 'Ошибка отзыва назначения CARE.');
  }
});

careExtendedRouter.get('/internal-notes', (req, res) => {
  try {
    const auth = getRequestAuth(req);
    const profile = resolveProfile(req, res);
    const access = assertCareAccess(auth, profile, 'internal_notes');
    if (access.role !== 'specialist') {
      res.status(403).json({ code: 'INTERNAL_NOTES_FORBIDDEN', message: 'Доступ к внутренним клиническим заметкам запрещён.' });
      return;
    }
    const authorFilter = auth.hasAccount && auth.accountRole === 'specialist' ? auth.accountId : undefined;
    res.json(listInternalClinicalNotes(profile.id, authorFilter));
  } catch (err) {
    sendError(res, err, 'Ошибка чтения внутренних заметок специалиста.');
  }
});

careExtendedRouter.post('/internal-notes', (req, res) => {
  try {
    const auth = getRequestAuth(req);
    const profile = resolveProfile(req, res);
    const access = assertCareAccess(auth, profile, 'internal_notes');
    if (access.role !== 'specialist') {
      res.status(403).json({ code: 'SPECIALIST_ONLY', message: 'Создавать внутренние клинические заметки может только уполномоченный специалист.' });
      return;
    }
    const { title, content } = (req.body || {}) as { title?: string; content?: string };
    if (!title?.trim() || !content?.trim()) {
      res.status(400).json({ code: 'INVALID_NOTE', message: 'Укажите заголовок и текст внутренней заметки.' });
      return;
    }
    const note = addInternalClinicalNote({
      wardProfileId: profile.id,
      authorAccountId: auth.accountId || profile.id,
      delegationId: access.delegation?.id || 'demo-delegation',
      title: title.trim(),
      content: content.trim(),
    });
    logAudit(profile.id, 'web', 'CARE_INTERNAL_NOTE_CREATED', `Создана изолированная клиническая заметка ${note.id}`);
    res.status(201).json(note);
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения внутренней клинической заметки.');
  }
});

careExtendedRouter.patch('/help-requests/:id', (req, res) => {
  try {
    const auth = getRequestAuth(req);
    const profile = resolveProfile(req, res);
    const access = assertCareAccess(auth, profile, 'help_requests');
    if (access.role !== 'specialist') {
      res.status(403).json({
        code: 'SPECIALIST_ONLY',
        message: 'Изменение статуса обращений доступно только уполномоченным специалистам.',
      });
      return;
    }

    const { status } = (req.body || {}) as { status?: CareHelpRequest['status'] };
    if (status !== 'open' && status !== 'specialist_reviewing' && status !== 'resolved') {
      res.status(400).json({ code: 'INVALID_STATUS', message: 'Некорректный статус обращения.' });
      return;
    }
    const info = db
      .prepare('UPDATE care_help_requests SET status = ? WHERE id = ? AND profile_id = ?')
      .run(status, req.params.id, profile.id);
    if (info.changes === 0) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Обращение не найдено.' });
      return;
    }
    logAudit(profile.id, 'web', 'CARE_REQUEST_STATUS', `Статус обращения ${req.params.id} -> ${status}`);
    res.json({ ok: true, id: req.params.id, status });
  } catch (err) {
    sendError(res, err, 'Ошибка обновления обращения CARE.');
  }
});

careExtendedRouter.patch('/alerts/:id', (req, res) => {
  try {
    const auth = getRequestAuth(req);
    const profile = resolveProfile(req, res);
    const access = assertCareAccess(auth, profile, 'alerts');
    if (access.role !== 'specialist') {
      res.status(403).json({
        code: 'SPECIALIST_ONLY',
        message: 'Подтверждение алертов доступно только уполномоченным специалистам.',
      });
      return;
    }

    const { acknowledged } = (req.body || {}) as { acknowledged?: boolean };
    const info = db
      .prepare('UPDATE clinical_alerts SET acknowledged = ? WHERE id = ? AND profile_id = ?')
      .run(acknowledged === false ? 0 : 1, req.params.id, profile.id);
    if (info.changes === 0) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Оповещение не найдено.' });
      return;
    }
    logAudit(profile.id, 'web', 'CARE_ALERT_ACK', `Подтверждено прочтение сигнала ${req.params.id}`);
    res.json({ ok: true, id: req.params.id, acknowledged: acknowledged !== false });
  } catch (err) {
    sendError(res, err, 'Ошибка подтверждения алерта CARE.');
  }
});

careExtendedRouter.get('/timeline', (req, res) => {
  try {
    const auth = getRequestAuth(req);
    const profile = resolveProfile(req, res);
    assertCareAccess(auth, profile, 'timeline');
    const rows = db
      .prepare('SELECT payload_enc FROM care_timeline WHERE profile_id = ? ORDER BY created_at DESC')
      .all(profile.id) as Array<{ payload_enc: string }>;
    res.json(
      rows
        .map((r) => decryptSensitive(r.payload_enc))
        .filter((d): d is string => Boolean(d))
        .map((d) => JSON.parse(d) as CareTimelineEntry)
    );
  } catch (err) {
    sendError(res, err, 'Ошибка чтения ленты сопровождения CARE.');
  }
});

careExtendedRouter.post('/timeline', (req, res) => {
  try {
    const auth = getRequestAuth(req);
    const profile = resolveProfile(req, res);
    const access = assertCareAccess(auth, profile, 'timeline');
    const { date, category, title, note } = (req.body || {}) as Partial<CareTimelineEntry>;
    if (!title?.trim()) {
      res.status(400).json({ code: 'INVALID_ENTRY', message: 'Укажите заголовок записи сопровождения.' });
      return;
    }
    const now = new Date().toISOString();
    const entry: CareTimelineEntry = {
      id: `ctim_${Date.now()}`,
      profileId: profile.id,
      authorProfileId: auth.accountId || profile.id,
      authorRole: access.role === 'specialist' ? 'specialist' : (profile.careRole || 'ward'),
      date: date || now.slice(0, 10),
      category: category || 'milestone',
      title: title.trim(),
      note: (note || '').trim(),
      createdAt: now,
    };
    db.prepare('INSERT INTO care_timeline (id, profile_id, payload_enc, created_at) VALUES (?, ?, ?, ?)')
      .run(entry.id, profile.id, encryptSensitive(JSON.stringify(entry)) || '{}', now);
    res.status(201).json(entry);
  } catch (err) {
    sendError(res, err, 'Ошибка создания записи ленты CARE.');
  }
});

careExtendedRouter.get('/support-plan', (req, res) => {
  try {
    const auth = getRequestAuth(req);
    const profile = resolveProfile(req, res);
    assertCareAccess(auth, profile, 'support_plan');
    const row = db
      .prepare('SELECT payload_enc FROM care_support_plans WHERE profile_id = ?')
      .get(profile.id) as { payload_enc: string } | undefined;
    if (!row) {
      res.json({
        profileId: profile.id,
        goals: [],
        trustedAdultNote: '',
        preferredSupportFormat: 'Спокойная переписка и короткие очные встречи',
        schoolOrDailySupports: [],
        prepareForSpecialistNotes: '',
        updatedAt: new Date().toISOString(),
      } satisfies CareSupportPlan);
      return;
    }
    res.json(JSON.parse(decryptSensitive(row.payload_enc) || '{}') as CareSupportPlan);
  } catch (err) {
    sendError(res, err, 'Ошибка загрузки плана поддержки CARE.');
  }
});

careExtendedRouter.put('/support-plan', (req, res) => {
  try {
    const auth = getRequestAuth(req);
    const profile = resolveProfile(req, res);
    assertCareAccess(auth, profile, 'support_plan');
    const now = new Date().toISOString();
    const body = (req.body || {}) as Partial<CareSupportPlan>;
    const plan: CareSupportPlan = {
      profileId: profile.id,
      goals: Array.isArray(body.goals) ? body.goals.map(String).filter(Boolean) : [],
      trustedAdultNote: (body.trustedAdultNote || '').trim(),
      preferredSupportFormat: (body.preferredSupportFormat || 'Спокойная переписка и короткие очные встречи').trim(),
      schoolOrDailySupports: Array.isArray(body.schoolOrDailySupports) ? body.schoolOrDailySupports.map(String).filter(Boolean) : [],
      prepareForSpecialistNotes: (body.prepareForSpecialistNotes || '').trim(),
      updatedAt: now,
    };
    db.prepare(`
      INSERT INTO care_support_plans (profile_id, payload_enc, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(profile_id) DO UPDATE SET payload_enc = excluded.payload_enc, updated_at = excluded.updated_at
    `).run(profile.id, encryptSensitive(JSON.stringify(plan)) || '{}', now);
    logAudit(profile.id, 'web', 'CARE_SUPPORT_PLAN_UPDATED', 'Обновлён план поддержки CARE MODE');
    res.json(plan);
  } catch (err) {
    sendError(res, err, 'Ошибка сохранения плана поддержки CARE.');
  }
});
