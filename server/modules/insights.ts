import express from 'express';
import {
  PERSONALITY_LAYERS_9,
  type AntinomyType,
  type BridgeShareItem,
  type CoupleAssessmentEntry,
  type DuoInsightCenterData,
  type InsightMetricMeta,
  type RelationshipCase,
  type RelationshipMessage,
  type SoloInsightCenterData,
  type UniverseAntinomy,
  type UniverseNode,
  type UniverseVerificationStatus,
} from '../../shared/types';
import { decryptSensitive } from '../crypto';
import {
  db,
  listAuditLogs,
  listCalendarEvents,
  listCheckins,
  listGoals,
  listReports,
} from '../db';
import { resolveProfile, sendError } from '../middleware';
import {
  assertRelationshipMembership,
  getConsentEpoch,
  hasActiveDuoSafety,
  hasDuoSeparationState,
} from '../security/core';
import { ensureUniverseBootstrapped } from './universe';

export const insightsRouter = express.Router();

function mkMetric(
  key: string,
  label: string,
  value: string | number,
  definition: string,
  source: string,
  period: string,
  limitations: string,
  verificationMethod: string
): InsightMetricMeta {
  return {
    key,
    label,
    value,
    definition,
    source,
    period,
    limitations,
    verificationMethod,
    disputable: true,
  };
}

function decryptJson<T>(raw: string): T | null {
  const dec = decryptSensitive(raw);
  if (!dec) return null;
  try {
    return JSON.parse(dec) as T;
  } catch {
    return null;
  }
}

insightsRouter.get('/solo', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    if (profile.mode !== 'personal') {
      res.status(403).json({
        code: 'CARE_MODE_ISOLATED',
        message: 'SOLO Insight Center доступен только в личном пространстве DEEP SOLO.',
      });
      return;
    }
    ensureUniverseBootstrapped(profile.id);

    const periodDays = Math.max(7, Math.min(365, Number(req.query.periodDays || 30)));
    const domainFilter = typeof req.query.domainId === 'string' && req.query.domainId ? req.query.domainId : undefined;
    const verifiedOnly = req.query.verifiedOnly === 'true';
    const cutoffIso = new Date(Date.now() - periodDays * 86400_000).toISOString();
    const cutoffDay = cutoffIso.slice(0, 10);
    const periodLabel = `Последние ${periodDays} дн. (с ${cutoffDay})`;

    const allCheckins = listCheckins(profile.id);
    const periodCheckins = allCheckins.filter((c) => c.date >= cutoffDay).sort((a, b) => a.date.localeCompare(b.date));
    const goals = listGoals(profile.id);
    const calendar = listCalendarEvents(profile.id);
    const reports = listReports(profile.id);

    const nodeRows = db.prepare('SELECT * FROM universe_nodes WHERE profile_id = ?').all(profile.id) as Array<Record<string, unknown>>;
    const allNodes: UniverseNode[] = nodeRows.map((r) => {
      const p = decryptJson<{ title?: string; description?: string; evidenceBasis?: string; validUntil?: string | null }>(String(r.payload_enc || '')) || {};
      return {
        id: String(r.id),
        profileId: profile.id,
        nodeKind: String(r.node_kind) as UniverseNode['nodeKind'],
        starType: r.star_type ? (String(r.star_type) as UniverseNode['starType']) : null,
        domainId: r.domain_id ? (String(r.domain_id) as UniverseNode['domainId']) : null,
        personalityLayer: r.personality_layer ? (String(r.personality_layer) as UniverseNode['personalityLayer']) : null,
        parentId: r.parent_id ? String(r.parent_id) : null,
        posX: Number(r.pos_x || 0),
        posY: Number(r.pos_y || 0),
        posZ: Number(r.pos_z || 0),
        visualSize: Number(r.visual_size || 1),
        visualBrightness: Number(r.visual_brightness || 0.85),
        visualColor: String(r.visual_color || '#7db1ff'),
        visualGlow: Number(r.visual_glow || 0.7),
        orbitSpeed: Number(r.orbit_speed || 0.14),
        privacyScope: String(r.privacy_scope || 'private') as UniverseNode['privacyScope'],
        sourceKind: String(r.source_kind || 'manual') as UniverseNode['sourceKind'],
        verificationStatus: String(r.verification_status || 'reported') as UniverseVerificationStatus,
        archived: Boolean(r.archived),
        version: Number(r.version || 1),
        title: p.title || 'Без названия',
        description: p.description || '',
        notes: '',
        tags: [],
        evidenceBasis: p.evidenceBasis || '',
        confidence: 'unspecified',
        validUntil: p.validUntil ?? null,
        history: [],
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    });

    const activeNodes = allNodes.filter((n) => {
      if (n.archived) return false;
      if (domainFilter && n.domainId !== domainFilter) return false;
      if (verifiedOnly && n.verificationStatus !== 'confirmed' && n.verificationStatus !== 'reported') return false;
      return true;
    });
    const archivedCount = allNodes.filter((n) => n.archived).length;
    const totalEdges = (db.prepare('SELECT count(id) AS c FROM universe_edges WHERE profile_id = ? AND archived = 0').get(profile.id) as { c: number }).c;

    const antRows = db.prepare('SELECT * FROM universe_antinomies WHERE profile_id = ? AND archived = 0 ORDER BY updated_at DESC').all(profile.id) as Array<Record<string, unknown>>;
    const antinomies: UniverseAntinomy[] = antRows.map((r) => {
      const p = decryptJson<Partial<UniverseAntinomy>>(String(r.payload_enc || '')) || {};
      return {
        id: String(r.id),
        profileId: profile.id,
        antinomyType: String(r.antinomy_type) as AntinomyType,
        poleANodeId: r.pole_a_node_id ? String(r.pole_a_node_id) : null,
        poleBNodeId: r.pole_b_node_id ? String(r.pole_b_node_id) : null,
        status: String(r.status || 'exploring') as UniverseAntinomy['status'],
        archived: false,
        title: p.title || 'Антиномия',
        poleALabel: p.poleALabel || 'Полюс A',
        poleBLabel: p.poleBLabel || 'Полюс B',
        summary: p.summary || '',
        contexts: p.contexts || [],
        evidence: p.evidence || [],
        counterevidence: p.counterevidence || [],
        alternativeExplanations: p.alternativeExplanations || [],
        timeline: p.timeline || [],
        verificationStatus: p.verificationStatus || 'reported',
        confidence: p.confidence || 'unspecified',
        validUntil: p.validUntil ?? null,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    });

    const byType: Record<AntinomyType, number> = {
      internal: 0,
      contextual: 0,
      temporal: 0,
      value: 0,
      behavioral: 0,
    };
    for (const a of antinomies) {
      byType[a.antinomyType] = (byType[a.antinomyType] || 0) + 1;
    }

    const propRows = db.prepare('SELECT status, created_at FROM universe_proposals WHERE profile_id = ?').all(profile.id) as Array<{ status: string; created_at: string }>;
    const pendingProposals = propRows.filter((p) => p.status === 'pending').length;

    const avgMood = periodCheckins.length > 0 ? Number((periodCheckins.reduce((s, c) => s + c.moodLevel, 0) / periodCheckins.length).toFixed(2)) : 'Нет записей';
    const avgSleep = periodCheckins.length > 0 ? Number((periodCheckins.reduce((s, c) => s + c.sleepQuality, 0) / periodCheckins.length).toFixed(2)) : 'Нет записей';
    const customStars = activeNodes.filter((n) => !['galaxy', 'system', 'constellation'].includes(n.nodeKind));

    const lifeRows = db.prepare('SELECT id, date, payload_enc FROM life_events WHERE profile_id = ? ORDER BY date DESC LIMIT 20').all(profile.id) as Array<{ id: string; date: string; payload_enc: string }>;
    const lifeTimeline = lifeRows.map((r) => {
      const p = decryptJson<{ title?: string; category?: string }>(r.payload_enc) || {};
      return { id: r.id, date: r.date, title: p.title || 'Событие', category: p.category || 'life', source: 'DEEP LIFE' };
    });
    for (const ev of customStars.filter((n) => n.nodeKind === 'event' || n.nodeKind === 'experience').slice(0, 12)) {
      lifeTimeline.push({ id: ev.id, date: ev.createdAt.slice(0, 10), title: ev.title, category: ev.nodeKind, source: 'DEEP UNIVERSE' });
    }
    lifeTimeline.sort((a, b) => b.date.localeCompare(a.date));

    const byKind: Record<string, number> = {};
    for (const n of activeNodes) byKind[n.nodeKind] = (byKind[n.nodeKind] || 0) + 1;

    const patterns: SoloInsightCenterData['patterns'] = [];
    const lowSleepCount = periodCheckins.filter((c) => c.sleepQuality <= 2 && c.energyLevel <= 2).length;
    if (lowSleepCount > 0) {
      patterns.push({
        id: 'pat_sleep_energy',
        title: 'Сон и энергия (сопутствующее наблюдение)',
        evidence: `${lowSleepCount} дн. с низким сном (<=2) и сниженной энергией (<=2) в выбранном периоде.`,
        note: 'Совпадение во времени не доказывает единственную причину — учитывайте нагрузку и внешние события.',
        confidence: 'observational',
      });
    }
    const anxiousDays = periodCheckins.filter((c) => c.anxietyPresent).length;
    if (anxiousDays > 0) {
      patterns.push({
        id: 'pat_anxiety_freq',
        title: 'Эпизоды отмеченной тревоги',
        evidence: `Отмечено в ${anxiousDays} из ${periodCheckins.length} записей трекера.`,
        note: 'Это самонаблюдение по вашим отметкам, не диагностический показатель.',
        confidence: 'reported',
      });
    }
    if (antinomies.length > 0) {
      patterns.push({
        id: 'pat_antinomies_active',
        title: 'Исследуемые внутренние антиномии',
        evidence: `${antinomies.length} активных пар противоположностей в DEEP UNIVERSE.`,
        note: 'Противоречия являются нормальной частью развития и не считаются патологией.',
        confidence: 'reported',
      });
    }

    const helpfulActions = Array.from(
      new Set(periodCheckins.map((c) => (c.whatHelped || '').trim()).filter(Boolean))
    ).slice(0, 12);

    const payload: SoloInsightCenterData = {
      periodDays,
      generatedAt: new Date().toISOString(),
      consentEpoch: getConsentEpoch(profile.id),
      overview: {
        summary: 'Все показатели SOLO Insight Center формируются исключительно из ваших фактических записей и подтверждённых объектов вселенной. Выдуманные оценки здоровья, успешности или счастья не применяются.',
        metrics: [
          mkMetric('checkin_count', 'Записи состояния', periodCheckins.length, 'Количество заполненных записей в трекере за период.', 'state_checkins', periodLabel, 'Не отражает дни без записей.', 'Сравните со списком в «Трекере».'),
          mkMetric('universe_stars', 'Объекты вселенной', customStars.length, 'Активные звёзды, ветви, папки и события вне базовых структур.', 'universe_nodes', 'Актуальный срез', 'Не оценивает «глубину» личности.', 'Проверьте список узлов в DEEP UNIVERSE.'),
          mkMetric('antinomies_total', 'Антиномии', antinomies.length, 'Зафиксированные пары естественных внутренних противоречий.', 'universe_antinomies', 'Актуальный срез', 'Наличие противоречий не является проблемой.', 'Откройте раздел «Антиномии».'),
          mkMetric('active_goals', 'Активные цели', goals.filter((g) => g.status === 'active').length, 'Цели в статусе active.', 'goals', 'Актуальный срез', 'Не учитывает неформальные намерения.', 'Проверьте раздел «Цели».'),
        ],
      },
      emotionalDynamics: {
        series: periodCheckins.map((c) => ({
          date: c.date,
          moodLevel: c.moodLevel,
          stressLevel: c.stressLevel,
          sleepQuality: c.sleepQuality,
          energyLevel: c.energyLevel,
          anxietyPresent: c.anxietyPresent,
        })),
        metrics: [
          mkMetric('avg_mood', 'Среднее настроение (1–5)', avgMood, 'Среднее ваших отметок настроения за выбранные дни.', 'state_checkins', periodLabel, 'Чувствительно к числу заполненных дней.', 'Сверьте с точками на графике.'),
          mkMetric('avg_sleep', 'Средняя оценка сна (1–5)', avgSleep, 'Среднее субъективной оценки сна.', 'state_checkins', periodLabel, 'Субъективная отметка, не полисомнография.', 'Сравните с личными заметками.'),
        ],
      },
      personalityEvolution: {
        layers: PERSONALITY_LAYERS_9.map((meta) => {
          const items = customStars.filter((n) => n.personalityLayer === meta.id);
          return {
            layerId: meta.id,
            label: meta.label,
            ruLabel: meta.ruLabel,
            nodeCount: items.length,
            confirmedCount: items.filter((i) => i.verificationStatus === 'confirmed').length,
            hypothesizedCount: items.filter((i) => i.verificationStatus === 'hypothesized').length,
          };
        }),
        recentChanges: customStars
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .slice(0, 8)
          .map((n) => ({ id: n.id, title: n.title, layer: n.personalityLayer, updatedAt: n.updatedAt, status: n.verificationStatus })),
      },
      patterns,
      antinomies: { total: antinomies.length, byType, items: antinomies },
      lifeTimeline: lifeTimeline.slice(0, 25),
      goalsAndChanges: {
        activeCount: goals.filter((g) => g.status === 'active').length,
        completedCount: goals.filter((g) => g.status === 'completed').length,
        items: goals.slice(0, 12).map((g) => ({
          id: g.id,
          title: g.title,
          status: g.status,
          completedSteps: g.subtasks.filter((s) => s.done).length,
          totalSteps: g.subtasks.length,
        })),
      },
      resourcesAndRecovery: {
        resourceStars: customStars.filter((n) => n.starType === 'resource' || n.domainId === 'deep_wellbeing').map((n) => ({ id: n.id, title: n.title, domainId: n.domainId })),
        helpfulActions,
      },
      evidenceAndHypotheses: {
        confirmedCount: customStars.filter((n) => n.verificationStatus === 'confirmed').length,
        reportedCount: customStars.filter((n) => n.verificationStatus === 'reported').length,
        hypothesizedCount: customStars.filter((n) => n.verificationStatus === 'hypothesized').length,
        disputedCount: customStars.filter((n) => n.verificationStatus === 'disputed').length,
        pendingProposals,
        recentHypotheses: customStars
          .filter((n) => n.verificationStatus === 'hypothesized' || n.verificationStatus === 'disputed' || n.starType === 'hypothesis')
          .slice(0, 10)
          .map((n) => ({ id: n.id, title: n.title, status: n.verificationStatus, evidenceBasis: n.evidenceBasis, validUntil: n.validUntil })),
      },
      universeActivity: {
        totalNodes: activeNodes.length,
        totalEdges,
        byKind,
        archivedCount,
      },
      historyOfChanges: [
        ...reports.slice(0, 3).map((r) => ({ at: r.createdAt, action: 'REPORT_CREATED', detail: r.headline })),
        ...listAuditLogs(profile.id).slice(0, 12).map((l) => ({ at: l.createdAt, action: l.action, detail: l.detail })),
        ...calendar.filter((e) => e.completed && e.completedAt).slice(0, 5).map((e) => ({ at: e.completedAt!, action: 'TASK_DONE', detail: e.title })),
      ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 15),
    };

    res.json(payload);
  } catch (err) {
    sendError(res, err, 'Ошибка расчёта SOLO Insight Center.');
  }
});

insightsRouter.get('/duo/:relId', (req, res) => {
  try {
    const profile = resolveProfile(req, res);
    const relId = String(req.params.relId);
    assertRelationshipMembership(relId, profile);
    const periodDays = Math.max(7, Math.min(365, Number(req.query.periodDays || 30)));
    const periodLabel = `Последние ${periodDays} дн.`;
    const restricted = hasActiveDuoSafety(relId) || hasDuoSeparationState(relId);

    // Strictly shared, consented records only — NEVER read partner's SOLO profile or privateDraftContext!
    const msgRows = db
      .prepare('SELECT payload_enc, created_at FROM relationship_messages WHERE relationship_id = ? ORDER BY created_at DESC LIMIT 200')
      .all(relId) as Array<{ payload_enc: string; created_at: string }>;
    const msgs = msgRows.map((r) => decryptJson<RelationshipMessage>(r.payload_enc)).filter((m): m is RelationshipMessage => Boolean(m));

    const caseRows = db
      .prepare('SELECT payload_enc FROM relationship_cases WHERE relationship_id = ? ORDER BY updated_at DESC')
      .all(relId) as Array<{ payload_enc: string }>;
    const visibleCases = caseRows
      .map((r) => decryptJson<RelationshipCase>(r.payload_enc))
      .filter((c): c is RelationshipCase => Boolean(c && (c.authorProfileId === profile.id || !['draft', 'preview', 'awaiting_consent'].includes(c.status))));

    const bridgeRows = db
      .prepare("SELECT payload_enc FROM bridge_shares WHERE relationship_id = ? AND status != 'draft_private'")
      .all(relId) as Array<{ payload_enc: string }>;
    const sharedBridges = bridgeRows
      .map((r) => decryptJson<BridgeShareItem>(r.payload_enc))
      .filter((b): b is BridgeShareItem => Boolean(b && b.consentConfirmed));

    const itemRows = db
      .prepare('SELECT id, item_type, payload_enc, created_at FROM relationship_shared_items WHERE relationship_id = ? ORDER BY created_at DESC')
      .all(relId) as Array<{ id: string; item_type: string; payload_enc: string; created_at: string }>;

    let sharedSpaceCount = 0;
    let storiesCount = 0;
    let consentedAssessments = 0;
    const sharedAgreements: Array<{ id: string; title: string; completed: boolean }> = [];
    const upcomingSharedTitles: string[] = [];
    const timeline: Array<{ id: string; date: string; title: string; kind: string }> = [];

    for (const r of itemRows) {
      const obj = decryptJson<Record<string, unknown>>(r.payload_enc);
      if (!obj) continue;
      if (r.item_type === 'shared_space') {
        sharedSpaceCount += 1;
        const title = String(obj.title || 'Совместная запись');
        const completed = Boolean(obj.completed);
        sharedAgreements.push({ id: r.id, title, completed });
        if (!completed) upcomingSharedTitles.push(title);
        timeline.push({ id: r.id, date: r.created_at.slice(0, 10), title, kind: 'shared_space' });
      } else if (r.item_type === 'story') {
        storiesCount += 1;
        timeline.push({ id: r.id, date: r.created_at.slice(0, 10), title: String(obj.title || 'Совместное событие'), kind: 'story' });
      } else if (r.item_type === 'couple_assessment') {
        const ca = obj as unknown as CoupleAssessmentEntry;
        const hasShared = Object.values(ca.responsesByProfile || {}).some((resp) => resp?.sharedByConsent);
        if (hasShared) consentedAssessments += 1;
      }
    }

    const bothGrantsFuture = db
      .prepare("SELECT count(DISTINCT owner_profile_id) AS c FROM disclosure_grants WHERE relationship_id = ? AND target_scope = 'shared_future' AND granted = 1 AND revoked_at IS NULL")
      .get(relId) as { c: number };

    const data: DuoInsightCenterData = {
      relationshipId: relId,
      periodDays,
      generatedAt: new Date().toISOString(),
      restrictedForSafety: restricted,
      overview: {
        notice: 'Показатели DUO Insight Center используют исключительно совместно согласованные записи. Оценок качества отношений, процентов совместимости и рейтингов партнёров нет.',
        metrics: [
          mkMetric('duo_messages', 'Сообщения в общем чате', restricted ? 0 : msgs.length, 'Количество записей в общем мессенджере пространства.', 'relationship_messages', periodLabel, 'Не отражает качество общения.', 'Откройте общий чат.'),
          mkMetric('duo_bridge', 'Переданные сообщения DEEP BRIDGE', restricted ? 0 : sharedBridges.length, 'Только подтверждённые к отправке сообщения (без личных черновиков).', 'bridge_shares', 'Актуальный срез', 'Не раскрывает privateDraftContext.', 'Откройте DEEP BRIDGE.'),
          mkMetric('duo_shared_items', 'Совместные договорённости и дела', sharedSpaceCount, 'Общие задачи, планы и события.', 'relationship_shared_items', 'Актуальный срез', 'Разная активность не означает холодность.', 'Откройте Shared Space.'),
        ],
      },
      emotionalCloseness: {
        sharedEntriesCount: storiesCount,
        notes: ['Формируется только по совместно добавленным моментам и историям.'],
      },
      communication: {
        messageCount: restricted ? 0 : msgs.length,
        bridgeSentCount: restricted ? 0 : sharedBridges.length,
        activeTopicHints: restricted ? [] : Array.from(new Set(sharedBridges.map((b) => b.mode))).slice(0, 6),
      },
      trust: {
        sharedNotice: 'Независимые состояния доверия участников приватны и не отображаются второму партнёру автоматически.',
        consentedPerspectiveCount: consentedAssessments,
      },
      boundaries: {
        sharedAssessmentsCount: consentedAssessments,
        note: 'Показаны только явно отмеченные к совместному сравнению ответы.',
      },
      reciprocity: {
        note: 'Отсутствие частых сообщений или разная активность участников никогда не трактуются как отсутствие взаимности.',
      },
      care: {
        sharedSpaceItemsCount: sharedSpaceCount,
        upcomingSharedTitles: upcomingSharedTitles.slice(0, 6),
      },
      conflictDynamics: {
        visibleCasesCount: restricted ? 0 : visibleCases.length,
        closedCount: restricted ? 0 : visibleCases.filter((c) => c.status === 'closed').length,
        discussionCount: restricted ? 0 : visibleCases.filter((c) => c.status === 'joint_discussion').length,
        note: restricted
          ? 'Подробная динамика обращений сейчас временно ограничена.'
          : 'Приватные черновики обращений не учитываются в общей сводке.',
      },
      agreements: { items: sharedAgreements.slice(0, 12) },
      sharedFuture: {
        unlockedByMutualConsent: !restricted && bothGrantsFuture.c >= 2,
        note:
          bothGrantsFuture.c >= 2 && !restricted
            ? 'Согласие обоих участников на сравнение планов активно.'
            : 'Сравнение разделов Shared Future открывается только после отдельного согласия обоих участников.',
      },
      timeline: timeline.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20),
      development: {
        storiesCount,
        note: 'История изменений сохраняется без оценок и автоматических вердиктов.',
      },
    };

    res.json(data);
  } catch (err) {
    sendError(res, err, 'Ошибка расчёта DUO Insight Center.');
  }
});
