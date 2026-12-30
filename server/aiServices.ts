import type {
  AdaptiveProbe,
  AnalysisStageId,
  AnalysisStreamEvent,
  AnalyticalReport,
  AnswerEntry,
  AssistantActionPlan,
  AssistantMessage,
  AssistantTopic,
  CalendarEventItem,
  CheckinCadence,
  DomainChartPoint,
  EpistemicReportSection,
  HabitActionPlan,
  HabitCategory,
  PeriodReview,
  PersonalGoal,
  StateCheckin,
  UserProfile,
} from '../shared/types';
import { DOMAINS } from '../src/data/assessmentBankPart1';
import { computeScreenerResults } from '../src/data/screenings';
import { AiServiceError, generateStructuredJson, resolveAiConfig, type ResolvedAiConfig } from './aiClient';
import { decryptSensitive } from './crypto';
import {
  db,
  listAnswers,
  listCalendarEvents,
  listCheckins,
  listFears,
  listGoals,
  listHabitAnswers,
  listHabitCravings,
  listReports,
  logAudit,
  saveHabitPlan,
  saveReport,
} from './db';
import { detectTextCrisis } from './safety';
import {
  getConsentEpoch,
  resolveConsentGranted,
  runGuardedAiJson,
  sanitizeUntrustedData,
  SecurityHttpError,
} from './security/core';

const SYSTEM_CLINICAL_PROMPT = `Ты — интеллектуальное ядро системы DEEP PROFILE (Personal AI Support Ecosystem).
Строгие клинические и этические правила:
1. Никогда не ставь диагнозы, не выдумывай проценты или вероятности болезней, не объявляй выздоровление по графикам.
2. Чётко разделяй: (а) факты из ответов пользователя, (б) осторожные гипотезы, (в) что пока невозможно установить, (г) вопросы для специалиста.
3. Любой вывод обязан сопровождаться объяснением, на каких конкретных ответах он основан.
4. Используй только доказательные техники (КПТ, поведенческая активация, решение проблем, мотивационное интервьюирование, эмоциональная регуляция, безопасное управление стрессом). Никогда не назначай лекарства и не советуй отменять назначенное лечение.
5. В теме диссоциации не внушай существование альтернативных личностей. При необычном восприятии не подтверждай неподтверждённые убеждения. При зависимостях от алкоголя/ПАВ предупреждай о необходимости очной медицинской оценки и никогда не давай инструкций по употреблению.
6. Поддерживай реальные человеческие связи и обращение к живым специалистам, не создавая психологической зависимости от ИИ.`;

function requireConsentAndAi(
  profileId: string,
  expectedEpoch?: number
): { config: ResolvedAiConfig; consentEpoch: number } {
  if (!resolveConsentGranted(profileId, 'ai_dialogue')) {
    throw new AiServiceError(
      'CONSENT_REQUIRED',
      'Не получено согласие ai_dialogue на отправку обезличенного контекста внешней ИИ-модели.',
      'Предоставьте согласие в окне конфиденциальности.',
      403
    );
  }
  const consentEpoch = getConsentEpoch(profileId);
  if (expectedEpoch !== undefined && expectedEpoch !== consentEpoch) {
    throw new SecurityHttpError(
      403,
      'CONSENT_EPOCH_STALE',
      'Согласие было изменено: требуется актуальная сессия перед обработкой ИИ.'
    );
  }
  const config = resolveAiConfig();
  if (!config) {
    throw new AiServiceError(
      'AI_NOT_CONFIGURED',
      'Серверный ИИ-провайдер не настроен.',
      'Задайте GEMINI_API_KEY в .env на сервере или сохраните параметры в настройках сервера.',
      401
    );
  }
  return { config, consentEpoch };
}

function getBlockedProvenanceIds(profileId: string): Set<string> {
  const blocked = new Set<string>();
  const nowIso = new Date().toISOString();
  try {
    const rows = db
      .prepare('SELECT entity_id, disputed_by_user, valid_until FROM data_provenance WHERE profile_id = ?')
      .all(profileId) as Array<{ entity_id: string; disputed_by_user: number; valid_until: string | null }>;
    for (const r of rows) {
      const expired = Boolean(r.valid_until && r.valid_until <= nowIso);
      if (r.disputed_by_user === 1 || expired) {
        blocked.add(r.entity_id);
      }
    }
  } catch {
    // Ignore if provenance table unavailable
  }
  return blocked;
}

function assertConsentStillFresh(profileId: string, startEpoch: number): void {
  if (!resolveConsentGranted(profileId, 'ai_dialogue') || getConsentEpoch(profileId) !== startEpoch) {
    throw new SecurityHttpError(
      403,
      'CONSENT_EPOCH_STALE',
      'Согласие на обработку ИИ было отозвано или изменено во время генерации; сохранение результата отменено.'
    );
  }
}

function clampLevel(v: unknown, fallback = 3): 1 | 2 | 3 | 4 | 5 {
  const n = Math.round(Number(v));
  if (n >= 1 && n <= 5) return n as 1 | 2 | 3 | 4 | 5;
  return fallback as 1 | 2 | 3 | 4 | 5;
}

const LEVEL_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Минимальная выраженность',
  2: 'Лёгкий фон',
  3: 'Умеренная выраженность',
  4: 'Выраженное проявление',
  5: 'Высокая нагрузка',
};

function buildProfileMemorySnapshot(profile: UserProfile) {
  const allowMemory = resolveConsentGranted(profile.id, 'memory_extraction');
  const allowWear = resolveConsentGranted(profile.id, 'wear_telemetry');
  const blockedIds = getBlockedProvenanceIds(profile.id);
  const consentEpoch = getConsentEpoch(profile.id);

  const answers = listAnswers(profile.id).filter((a) => !blockedIds.has(a.questionId));
  const fears = listFears(profile.id).filter((f) => !blockedIds.has(f.id));
  const habitAnswers = listHabitAnswers(profile.id);
  const cravings = listHabitCravings(profile.id).slice(0, 12);
  const goals = listGoals(profile.id).filter((g) => !blockedIds.has(g.id));
  const checkins = listCheckins(profile.id).slice(0, 14);
  const calendar = listCalendarEvents(profile.id).slice(0, 25);
  const latestReport = allowMemory ? listReports(profile.id).find((r) => !blockedIds.has(r.id)) || null : null;

  let mindNodes: unknown[] = [];
  let lifeEvents: unknown[] = [];
  let memoryCapsules: unknown[] = [];
  let universeStars: unknown[] = [];
  let universeAntinomies: unknown[] = [];
  if (allowMemory) {
    try {
      const mRows = db
        .prepare('SELECT id, payload_enc FROM mind_nodes WHERE profile_id = ? ORDER BY updated_at DESC LIMIT 12')
        .all(profile.id) as Array<{ id: string; payload_enc: string }>;
      mindNodes = mRows
        .filter((r) => !blockedIds.has(r.id))
        .map((r) => decryptSensitive(r.payload_enc))
        .filter((d): d is string => Boolean(d))
        .map((d) => JSON.parse(d));

      const lRows = db
        .prepare('SELECT id, payload_enc FROM life_events WHERE profile_id = ? ORDER BY date DESC LIMIT 10')
        .all(profile.id) as Array<{ id: string; payload_enc: string }>;
      lifeEvents = lRows
        .filter((r) => !blockedIds.has(r.id))
        .map((r) => decryptSensitive(r.payload_enc))
        .filter((d): d is string => Boolean(d))
        .map((d) => JSON.parse(d));

      const cRows = db
        .prepare('SELECT id, payload_enc FROM memory_capsules WHERE profile_id = ? ORDER BY moment_date DESC LIMIT 8')
        .all(profile.id) as Array<{ id: string; payload_enc: string }>;
      memoryCapsules = cRows
        .filter((r) => !blockedIds.has(r.id))
        .map((r) => decryptSensitive(r.payload_enc))
        .filter((d): d is string => Boolean(d))
        .map((d) => JSON.parse(d));

      // Include approved non-archived Universe stars & antinomies (exclude disputed/rejected/expired)
      const nowIso = new Date().toISOString();
      const uRows = db
        .prepare("SELECT id, star_type, domain_id, personality_layer, verification_status, payload_enc FROM universe_nodes WHERE profile_id = ? AND archived = 0 AND node_kind IN ('star','event','experience','object','branch') AND verification_status != 'disputed' ORDER BY updated_at DESC LIMIT 24")
        .all(profile.id) as Array<{ id: string; star_type: string | null; domain_id: string | null; personality_layer: string | null; verification_status: string; payload_enc: string }>;
      universeStars = uRows
        .filter((r) => !blockedIds.has(r.id))
        .map((r) => {
          const dec = decryptSensitive(r.payload_enc);
          if (!dec) return null;
          const p = JSON.parse(dec) as { title?: string; description?: string; validUntil?: string | null };
          if (p.validUntil && p.validUntil <= nowIso) return null;
          return { id: r.id, title: p.title, description: p.description, starType: r.star_type, domainId: r.domain_id, personalityLayer: r.personality_layer, status: r.verification_status };
        })
        .filter(Boolean);

      const aRows = db
        .prepare("SELECT id, antinomy_type, status, payload_enc FROM universe_antinomies WHERE profile_id = ? AND archived = 0 ORDER BY updated_at DESC LIMIT 12")
        .all(profile.id) as Array<{ id: string; antinomy_type: string; status: string; payload_enc: string }>;
      universeAntinomies = aRows
        .filter((r) => !blockedIds.has(r.id))
        .map((r) => {
          const dec = decryptSensitive(r.payload_enc);
          if (!dec) return null;
          const p = JSON.parse(dec) as { title?: string; poleALabel?: string; poleBLabel?: string; summary?: string };
          return { id: r.id, type: r.antinomy_type, status: r.status, title: p.title, poles: [p.poleALabel, p.poleBLabel], summary: p.summary };
        })
        .filter(Boolean);
    } catch {
      // Optional tables best-effort read
    }
  }

  let wearSummary: unknown[] | null = null;
  if (allowWear) {
    try {
      const wRows = db
        .prepare('SELECT id, payload_enc FROM wear_metrics WHERE profile_id = ? ORDER BY date DESC LIMIT 7')
        .all(profile.id) as Array<{ id: string; payload_enc: string }>;
      wearSummary = wRows
        .filter((r) => !blockedIds.has(r.id))
        .map((r) => decryptSensitive(r.payload_enc))
        .filter((d): d is string => Boolean(d))
        .map((d) => JSON.parse(d));
    } catch {
      wearSummary = null;
    }
  }

  return {
    consentEpoch,
    memoryExtractionActive: allowMemory,
    wearTelemetryActive: allowWear,
    profileContext: {
      mode: profile.mode,
      ageGroup: profile.ageGroup,
      preferredStyle: profile.preferredStyle || 'calm_concise',
      dailyAvailableMinutes: profile.dailyAvailableMinutes || 30,
    },
    latestReportSummary: latestReport
      ? {
          createdAt: latestReport.createdAt,
          headline: latestReport.headline,
          leadSummary: latestReport.leadSummary,
          topRecommendations: latestReport.weeklyActionPlan.slice(0, 4),
          screeners: latestReport.screenerResults.map((s) => `${s.id}: ${s.rawScore}/${s.maxScore} (${s.bandLabel})`),
        }
      : null,
    keyAnswers: answers
      .filter((a) => (a.textValue && a.textValue.trim().length > 0) || (typeof a.weight === 'number' && a.weight >= 3))
      .slice(-45)
      .map((a) => ({
        domain: a.domainId,
        topic: a.topicTag,
        prompt: a.questionPrompt,
        answer: a.choiceLabel || a.textValue,
      })),
    fears: fears.map((f) => ({
      name: f.name,
      origin: f.origin,
      frequency: f.frequency,
      intensity: f.intensity,
      actions: f.actionsTaken,
    })),
    habitsSummary: habitAnswers.map((h) => ({
      category: h.category,
      prompt: h.prompt,
      answer: h.choiceLabel || h.textValue,
    })),
    recentCravings: cravings,
    goals: goals.map((g) => ({
      title: g.title,
      category: g.category,
      status: g.status,
      completedSteps: g.subtasks.filter((s) => s.done).length,
      totalSteps: g.subtasks.length,
    })),
    recentCheckins: checkins.map((c) => ({
      date: c.date,
      moodLevel: c.moodLevel,
      stress: c.stressLevel,
      anxiety: c.anxietyPresent,
      craving: c.habitCravingStrong,
      sleep: c.sleepQuality,
      mainEvent: c.mainEvent,
    })),
    mindNodes: allowMemory ? mindNodes : undefined,
    lifeEvents: allowMemory ? lifeEvents : undefined,
    memoryCapsules: allowMemory ? memoryCapsules : undefined,
    universeStars: allowMemory ? universeStars : undefined,
    universeAntinomies: allowMemory ? universeAntinomies : undefined,
    wearSummary,
    calendarSummary: {
      completedCount: calendar.filter((e) => e.completed).length,
      pendingCount: calendar.filter((e) => !e.completed).length,
      upcomingTasks: calendar
        .filter((e) => !e.completed)
        .slice(0, 8)
        .map((e) => `${e.date}: ${e.title}`),
    },
  };
}

export async function evaluateAdaptiveProbe(params: {
  profile: UserProfile;
  latestAnswer: AnswerEntry;
  alreadyAskedPrompts: string[];
}): Promise<{ needsClarification: boolean; probe?: AdaptiveProbe; crisisTriggered?: boolean }> {
  const { profile, latestAnswer, alreadyAskedPrompts } = params;

  if (latestAnswer.textValue && detectTextCrisis(latestAnswer.textValue)) {
    return { needsClarification: false, crisisTriggered: true };
  }

  const isOpen = latestAnswer.kind === 'open' || latestAnswer.kind === 'adaptive_probe';
  const isElevatedChoice = typeof latestAnswer.weight === 'number' && latestAnswer.weight >= 3;
  if (!isOpen && !isElevatedChoice) {
    return { needsClarification: false };
  }

  const { config } = requireConsentAndAi(profile.id);
  const recentDomainAnswers = listAnswers(profile.id)
    .filter((a) => a.domainId === latestAnswer.domainId)
    .slice(-8)
    .map((a) => ({ topic: a.topicTag, prompt: a.questionPrompt, answer: a.choiceLabel || a.textValue }));

  const result = await runGuardedAiJson<{
    needsClarification: boolean;
    rationale?: string;
    prompt?: string;
    focusAspects?: string[];
    placeholder?: string;
  }>({
    callerProfileId: profile.id,
    systemInstruction: SYSTEM_CLINICAL_PROMPT,
    invoke: (hardenedSystemInstruction) =>
      generateStructuredJson({
        config,
        systemInstruction: hardenedSystemInstruction,
        userPrompt: `Оцени, достаточно ли информации в ответе пользователя или нужен один точный уточняющий вопрос.
Возрастная группа: ${profile.ageGroup} (${profile.ageGroup === 'child' ? 'пиши простым, тёплым, понятным ребёнку языком' : 'спокойный уважительный тон'}).
Раздел: ${latestAnswer.domainId} (${latestAnswer.topicTag})
Вопрос: ${latestAnswer.questionPrompt}
Ответ: ${sanitizeUntrustedData('latest_answer', latestAnswer.choiceLabel || latestAnswer.textValue || '')}

Контекст раздела:
${sanitizeUntrustedData('recent_domain_answers', JSON.stringify(recentDomainAnswers, null, 2))}

Уже заданные уточнения (НЕ повторяй!):
${JSON.stringify(alreadyAskedPrompts)}

При необходимости уточняй: частоту, длительность, возраст первого появления, обстоятельства, триггеры, степень контроля, последствия и изменения со временем. Если уже всё ясно или ответ отрицательный — верни needsClarification: false.`,
        jsonSchema: {
          type: 'object',
          required: ['needsClarification'],
          properties: {
            needsClarification: { type: 'boolean' },
            rationale: { type: 'string' },
            prompt: { type: 'string' },
            focusAspects: { type: 'array', items: { type: 'string' } },
            placeholder: { type: 'string' },
          },
        },
        timeoutMs: 30000,
      }),
  });

  if (!result.needsClarification || !result.prompt?.trim()) {
    return { needsClarification: false };
  }

  return {
    needsClarification: true,
    probe: {
      id: `probe_${Date.now()}`,
      parentQuestionId: latestAnswer.questionId,
      domainId: latestAnswer.domainId,
      prompt: result.prompt.trim(),
      rationale: result.rationale?.trim() || 'Уточнение обстоятельств, давности и степени влияния на жизнь.',
      focusAspects: Array.isArray(result.focusAspects) ? result.focusAspects.slice(0, 3).map(String) : [],
      placeholder: result.placeholder?.trim() || 'Опишите подробнее своими словами...',
    },
  };
}

export async function generateHabitPlanWithAi(params: {
  profile: UserProfile;
  category: Exclude<HabitCategory, 'reasons'>;
}): Promise<HabitActionPlan> {
  const { profile, category } = params;
  const { config, consentEpoch: startEpoch } = requireConsentAndAi(profile.id);
  const habitAnswers = listHabitAnswers(profile.id);
  const cravings = listHabitCravings(profile.id).slice(0, 10);
  const psychAnswers = listAnswers(profile.id)
    .filter((a) => (typeof a.weight === 'number' && a.weight >= 3) || Boolean(a.textValue))
    .slice(-25);

  logAudit(profile.id, 'web', 'AI_HABIT_PLAN', `Запрошен план работы с привычкой: ${category}`);

  const result = await runGuardedAiJson<{
    title: string;
    triggersIdentified: string[];
    alternatives: string[];
    achievableGoals: string[];
    medicalEvaluationAdvice?: string;
    nextStep: string;
  }>({
    callerProfileId: profile.id,
    systemInstruction: SYSTEM_CLINICAL_PROMPT,
    invoke: (hardenedSystemInstruction) =>
      generateStructuredJson({
        config,
        systemInstruction: hardenedSystemInstruction,
        userPrompt: `Составь персональный план постепенной работы с привычкой категории "${category}" (без обвинений и принуждения к одновременному отказу от всего).
Сопоставь привычку и её причины (стресс, подавление эмоций, одиночество, скука, окружение) с ответами психологического исследования (тревожность, депрессивный фон, сон), НЕ объявляя гипотетическую связь доказанной.
Если категория "alcohol" или "substances" или "medications" и видны признаки физической зависимости / абстиненции / смены дозировок — обязательно включи в medicalEvaluationAdvice рекомендацию очной медицинской оценки (и запрет резкой самостоятельной отмены).

Ответы модуля привычек:
${sanitizeUntrustedData('habit_answers', JSON.stringify(habitAnswers, null, 2))}
Журнал тяги:
${sanitizeUntrustedData('cravings', JSON.stringify(cravings, null, 2))}
Сопутствующие психологические ответы:
${sanitizeUntrustedData('psych_answers', JSON.stringify(psychAnswers.map((a) => ({ domain: a.domainId, topic: a.topicTag, answer: a.choiceLabel || a.textValue })), null, 2))}`,
        jsonSchema: {
          type: 'object',
          required: ['title', 'triggersIdentified', 'alternatives', 'achievableGoals', 'nextStep'],
          properties: {
            title: { type: 'string' },
            triggersIdentified: { type: 'array', items: { type: 'string' } },
            alternatives: { type: 'array', items: { type: 'string' } },
            achievableGoals: { type: 'array', items: { type: 'string' } },
            medicalEvaluationAdvice: { type: 'string' },
            nextStep: { type: 'string' },
          },
        },
        timeoutMs: 45000,
      }),
  });
  assertConsentStillFresh(profile.id, startEpoch);

  const plan: HabitActionPlan = {
    id: `hp_${Date.now()}`,
    category,
    title: result.title,
    triggersIdentified: result.triggersIdentified || [],
    alternatives: result.alternatives || [],
    achievableGoals: result.achievableGoals || [],
    medicalEvaluationAdvice: result.medicalEvaluationAdvice,
    nextStep: result.nextStep,
    createdAt: new Date().toISOString(),
  };
  return saveHabitPlan(profile.id, plan);
}

export async function runFullReportPipeline(params: {
  profile: UserProfile;
  emit: (event: AnalysisStreamEvent) => void;
}): Promise<void> {
  const { profile, emit } = params;
  let currentStage: AnalysisStageId = 'systematize';

  try {
    emit({ type: 'stage', stage: 'systematize', status: 'running' });

    const blockedIds = getBlockedProvenanceIds(profile.id);
    const answers = listAnswers(profile.id).filter((a) => !blockedIds.has(a.questionId));
    if (answers.length < 3) {
      throw new AiServiceError(
        'INSUFFICIENT_DATA',
        'Недостаточно ответов для формирования профиля.',
        'Ответьте минимум на 3 вопроса исследования.',
        400
      );
    }

    const { config, consentEpoch: startEpoch } = requireConsentAndAi(profile.id);
    logAudit(profile.id, 'web', 'AI_REPORT_STARTED', `Запуск анализа по ${answers.length} ответам`);

    const fears = listFears(profile.id).filter((f) => !blockedIds.has(f.id));
    const habitAnswers = listHabitAnswers(profile.id);
    const checkins = listCheckins(profile.id).slice(0, 14);
    const goals = listGoals(profile.id).filter((g) => !blockedIds.has(g.id));

    const byDomain = new Map<string, AnswerEntry[]>();
    for (const d of DOMAINS) byDomain.set(d.id, []);
    for (const a of answers) {
      const arr = byDomain.get(a.domainId) || [];
      arr.push(a);
      byDomain.set(a.domainId, arr);
    }

    const domainBaselines: DomainChartPoint[] = DOMAINS.filter((d) => d.id !== 'S_screeners').map((d) => {
      const items = byDomain.get(d.id) || [];
      const weights = items.map((i) => i.weight).filter((w): w is number => typeof w === 'number');
      const avg = weights.length > 0 ? weights.reduce((s, v) => s + v, 0) / weights.length : 1;
      const lvl = clampLevel(avg, 1);
      return {
        domainId: d.id,
        code: d.code,
        shortLabel: d.shortLabel,
        level: lvl,
        levelLabel: LEVEL_LABELS[lvl],
        answeredCount: items.length,
      };
    });

    emit({
      type: 'stage',
      stage: 'systematize',
      status: 'completed',
      detail: `Систематизировано ${answers.length} ответов, ${fears.length} страхов и ${habitAnswers.length} ответов о привычках.`,
    });

    currentStage = 'screenings';
    emit({ type: 'stage', stage: 'screenings', status: 'running' });
    const screenerResults = computeScreenerResults(answers, profile.ageGroup);
    emit({
      type: 'stage',
      stage: 'screenings',
      status: 'completed',
      detail: `Рассчитаны шкалы: ${screenerResults.map((s) => `${s.id} (${s.rawScore})`).join(', ')}.`,
    });

    currentStage = 'cross_patterns';
    emit({ type: 'stage', stage: 'cross_patterns', status: 'running' });

    const compactDossier = {
      mode: profile.mode,
      ageGroup: profile.ageGroup,
      domainBaselines,
      screenerResults,
      fears,
      habitAnswers: habitAnswers.map((h) => ({ category: h.category, prompt: h.prompt, answer: h.choiceLabel || h.textValue })),
      openAndElevatedAnswers: answers
        .filter((a) => (a.textValue && a.textValue.trim().length > 0) || (typeof a.weight === 'number' && a.weight >= 3))
        .map((a) => ({ domain: a.domainId, topic: a.topicTag, prompt: a.questionPrompt, answer: a.choiceLabel || a.textValue })),
      recentCheckins: checkins.slice(0, 7),
      goals: goals.map((g) => g.title),
    };

    const patternsResult = await runGuardedAiJson<{
      repeatedModels: string[];
      stressors: string[];
      resources: string[];
      habitsCrossLinks: string[];
    }>({
      callerProfileId: profile.id,
      systemInstruction: SYSTEM_CLINICAL_PROMPT,
      invoke: (hardenedSystemInstruction) =>
        generateStructuredJson({
          config,
          systemInstruction: hardenedSystemInstruction,
          userPrompt: `Проанализируй досье пользователя: выдели повторяющиеся модели поведения, стрессоры, ресурсы и гипотетические связи между психологическим фоном и привычками (без утверждения недоказанной причинности).
Досье:
${sanitizeUntrustedData('compact_dossier', JSON.stringify(compactDossier, null, 2))}`,
          jsonSchema: {
            type: 'object',
            required: ['repeatedModels', 'stressors', 'resources', 'habitsCrossLinks'],
            properties: {
              repeatedModels: { type: 'array', items: { type: 'string' } },
              stressors: { type: 'array', items: { type: 'string' } },
              resources: { type: 'array', items: { type: 'string' } },
              habitsCrossLinks: { type: 'array', items: { type: 'string' } },
            },
          },
          timeoutMs: 65000,
        }),
    });

    const repeatedModels = Array.isArray(patternsResult.repeatedModels) ? patternsResult.repeatedModels : [];
    const habitsCrossLinks = Array.isArray(patternsResult.habitsCrossLinks) ? patternsResult.habitsCrossLinks : [];

    emit({
      type: 'stage',
      stage: 'cross_patterns',
      status: 'completed',
      detail: `Выявлено ${repeatedModels.length} повторяющихся моделей и ${habitsCrossLinks.length} связок с привычками.`,
    });

    currentStage = 'contradictions';
    emit({ type: 'stage', stage: 'contradictions', status: 'running' });

    const openEntries = answers.filter((a) => a.textValue && a.textValue.trim().length >= 8);
    const quoteCheck = await runGuardedAiJson<{
      verbatimQuotes: Array<{ quote: string; sourceLabel: string; commentary: string }>;
    }>({
      callerProfileId: profile.id,
      systemInstruction: SYSTEM_CLINICAL_PROMPT,
      invoke: (hardenedSystemInstruction) =>
        generateStructuredJson({
          config,
          systemInstruction: hardenedSystemInstruction,
          userPrompt: `Выбери до 4 точных дословных цитат из открытых ответов пользователя и поясни, почему они важны.
Ответы:
${sanitizeUntrustedData('open_entries', JSON.stringify(openEntries.map((e) => ({ section: `${e.domainId} / ${e.topicTag}`, text: e.textValue })), null, 2))}`,
          jsonSchema: {
            type: 'object',
            required: ['verbatimQuotes'],
            properties: {
              verbatimQuotes: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['quote', 'sourceLabel', 'commentary'],
                  properties: {
                    quote: { type: 'string' },
                    sourceLabel: { type: 'string' },
                    commentary: { type: 'string' },
                  },
                },
              },
            },
          },
          timeoutMs: 45000,
        }),
    });

    const openTextsLower = openEntries.map((e) => e.textValue!.toLowerCase());
    const verifiedQuotes = (quoteCheck.verbatimQuotes || [])
      .filter((q) => {
        const cleaned = String(q.quote || '').replace(/^[«"'\s]+|[»"'\s]+$/g, '').trim().toLowerCase();
        if (cleaned.length < 6) return false;
        const probe = cleaned.slice(0, Math.min(cleaned.length, 22));
        return openTextsLower.some((t) => t.includes(probe));
      })
      .slice(0, 4)
      .map((q, idx) => ({
        id: `q_${idx + 1}`,
        quote: `«${String(q.quote).replace(/^[«"'\s]+|[»"'\s]+$/g, '').trim()}»`,
        sourceLabel: String(q.sourceLabel || 'Ответ пользователя').trim(),
        commentary: String(q.commentary || '').trim(),
      }));

    emit({
      type: 'stage',
      stage: 'contradictions',
      status: 'completed',
      detail: `Подтверждено ${verifiedQuotes.length} дословных цитат и доказательные основания.`,
    });

    currentStage = 'synthesize_report';
    emit({ type: 'stage', stage: 'synthesize_report', status: 'running' });

    const REQUIRED_SECTIONS_SPEC = [
      ['01', 'Общее описание состояния'],
      ['02', 'Основные трудности'],
      ['03', 'Выраженные страхи'],
      ['04', 'Депрессивные проявления'],
      ['05', 'Тревожные проявления'],
      ['06', 'Особенности самооценки'],
      ['07', 'Отношения и привязанность'],
      ['08', 'Диссоциативные переживания'],
      ['09', 'Изменения настроения и энергии'],
      ['10', 'Повторяющиеся модели поведения и привычки'],
      ['11', 'Стрессовые факторы'],
      ['12', 'Ресурсы и поддерживающие факторы'],
      ['13', 'Неоднозначные ответы'],
      ['14', 'Области, требующие дополнительного внимания'],
      ['15', 'Персональные рекомендации'],
      ['16', 'План действий на ближайшую неделю'],
    ];

    const finalSynth = await runGuardedAiJson<{
      headline: string;
      leadSummary: string;
      sections: Array<{
        number: string;
        title: string;
        summary: string;
        userReportedFacts: string[];
        possibleInterpretations: string[];
        unknownOrUnclear: string[];
        specialistQuestions: string[];
      }>;
      weeklyActionPlan: Array<{
        title: string;
        rationale: string;
        suggestedSchedule: string;
      }>;
      safetyNote: string;
    }>({
      callerProfileId: profile.id,
      systemInstruction: SYSTEM_CLINICAL_PROMPT,
      invoke: (hardenedSystemInstruction) =>
        generateStructuredJson({
          config,
          systemInstruction: hardenedSystemInstruction,
          userPrompt: `Сформируй полный аналитический отчёт строго из 16 разделов с обязательным разделением на факты, гипотезы, неизвестное и вопросы для специалиста.
Каждый вывод обязан прямо ссылаться на конкретные ответы пользователя (указывай в userReportedFacts).
Учитывай лимит свободного времени пользователя (${profile.dailyAvailableMinutes || 30} мин/день) и не перегружай план на неделю.

16 разделов:
${REQUIRED_SECTIONS_SPEC.map(([num, title]) => `${num}. ${title}`).join('\n')}

Данные:
${sanitizeUntrustedData('synthesis_input', JSON.stringify({ compactDossier, patternsResult, verifiedQuotes }, null, 2))}`,
          jsonSchema: {
            type: 'object',
            required: ['headline', 'leadSummary', 'sections', 'weeklyActionPlan', 'safetyNote'],
            properties: {
              headline: { type: 'string' },
              leadSummary: { type: 'string' },
              sections: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['number', 'title', 'summary', 'userReportedFacts', 'possibleInterpretations', 'unknownOrUnclear', 'specialistQuestions'],
                  properties: {
                    number: { type: 'string' },
                    title: { type: 'string' },
                    summary: { type: 'string' },
                    userReportedFacts: { type: 'array', items: { type: 'string' } },
                    possibleInterpretations: { type: 'array', items: { type: 'string' } },
                    unknownOrUnclear: { type: 'array', items: { type: 'string' } },
                    specialistQuestions: { type: 'array', items: { type: 'string' } },
                  },
                },
              },
              weeklyActionPlan: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['title', 'rationale', 'suggestedSchedule'],
                  properties: {
                    title: { type: 'string' },
                    rationale: { type: 'string' },
                    suggestedSchedule: { type: 'string' },
                  },
                },
              },
              safetyNote: { type: 'string' },
            },
          },
          timeoutMs: 85000,
        }),
    });
    assertConsentStillFresh(profile.id, startEpoch);

    const normalizedSections: EpistemicReportSection[] = REQUIRED_SECTIONS_SPEC.map(([num, defaultTitle], idx) => {
      const matched = finalSynth.sections?.find((s) => s.number === num) || finalSynth.sections?.[idx];
      return {
        id: `sec_${num}`,
        number: num,
        title: matched?.title?.trim() || defaultTitle,
        summary: matched?.summary?.trim() || 'Недостаточно данных; раздел дополняется по мере наблюдения.',
        userReportedFacts: (matched?.userReportedFacts || []).map(String).filter(Boolean),
        possibleInterpretations: (matched?.possibleInterpretations || []).map(String).filter(Boolean),
        unknownOrUnclear: (matched?.unknownOrUnclear || []).map(String).filter(Boolean),
        specialistQuestions: (matched?.specialistQuestions || []).map(String).filter(Boolean),
      };
    });

    const nowIso = new Date().toISOString();
    const report: AnalyticalReport = {
      id: `rep_${Date.now()}`,
      profileId: profile.id,
      periodLabel: new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long' }).format(new Date()),
      createdAt: nowIso,
      providerLabel: `${config.provider === 'gemini' ? 'Gemini' : 'OpenAI-API'} · ${config.model}`,
      answerCount: answers.length + habitAnswers.length,
      headline: finalSynth.headline?.trim() || 'Аналитический профиль состояния',
      leadSummary: finalSynth.leadSummary?.trim() || '',
      sections: normalizedSections,
      domainChart: domainBaselines,
      screenerResults,
      verbatimQuotes: verifiedQuotes,
      weeklyActionPlan: (finalSynth.weeklyActionPlan || []).slice(0, 5).map((step, i) => ({
        id: `plan_${i + 1}`,
        title: String(step.title || '').trim(),
        rationale: String(step.rationale || '').trim(),
        suggestedSchedule: String(step.suggestedSchedule || 'На этой неделе').trim(),
      })),
      safetyNote:
        finalSynth.safetyNote?.trim() ||
        'Настоящий отчёт не заменяет врача-психиатра, психолога или медицинское лечение.',
    };

    saveReport(report);
    emit({ type: 'stage', stage: 'synthesize_report', status: 'completed', detail: 'Отчёт сохранён в зашифрованном хранилище.' });
    emit({ type: 'complete', report });
  } catch (err) {
    if (err instanceof AiServiceError || err instanceof SecurityHttpError) {
      emit({
        type: 'error',
        stage: currentStage,
        code: err.code,
        message: err.message,
        hint: err.hint || 'Проверьте права доступа и актуальность согласий.',
      });
      return;
    }
    emit({
      type: 'error',
      stage: currentStage,
      code: 'PIPELINE_ERROR',
      message: err instanceof Error ? err.message : 'Ошибка формирования отчёта.',
      hint: 'Проверьте серверные настройки ИИ и повторите попытку.',
    });
  }
}

export async function generateAssistantReply(params: {
  profile: UserProfile;
  topic: AssistantTopic;
  history: AssistantMessage[];
  userText: string;
  createActionPlan: boolean;
}): Promise<{
  replyText: string;
  structuredPlan: AssistantActionPlan | null;
  suggestedGoalTitle: string | null;
  evidenceBasis: string | null;
  crisisTriggered: boolean;
}> {
  const { profile, topic, history, userText, createActionPlan } = params;

  if (detectTextCrisis(userText)) {
    return {
      replyText:
        'Зафиксированы признаки острого риска для вашей безопасности. Пожалуйста, немедленно обратитесь к человеку рядом или в службу помощи (112, 8-800-333-44-34). Обычный диалог и упражнения приостановлены.',
      structuredPlan: null,
      suggestedGoalTitle: null,
      evidenceBasis: 'Прямая проверка безопасности сообщения.',
      crisisTriggered: true,
    };
  }

  const { config, consentEpoch: startEpoch } = requireConsentAndAi(profile.id);
  const memory = buildProfileMemorySnapshot(profile);
  logAudit(profile.id, 'web', 'AI_ASSISTANT_QUERY', `Запрос в теме: ${topic}`);

  const result = await runGuardedAiJson<{
    replyText: string;
    evidenceBasis: string;
    crisisDetected: boolean;
    suggestedGoalTitle?: string | null;
    structuredPlan?: {
      title: string;
      targetArea: string;
      situations: string[];
      characteristicThoughts: string[];
      realityVsAssumptions: string;
      exercises: Array<{ title: string; description: string; frequency: string }>;
      nextSingleStep: string;
    } | null;
  }>({
    callerProfileId: profile.id,
    systemInstruction: SYSTEM_CLINICAL_PROMPT,
    invoke: (hardenedSystemInstruction) =>
      generateStructuredJson({
        config,
        systemInstruction: hardenedSystemInstruction,
        userPrompt: `Ты — единый ИИ-помощник DEEP PROFILE.
Тема: ${topic}. Стиль общения: ${profile.preferredStyle || 'calm_concise'}. Доступное время пользователя в день: ${profile.dailyAvailableMinutes || 30} мин.
Возрастная группа: ${profile.ageGroup} (${profile.mode === 'care' ? 'CARE MODE: учитывай бережную возрастную адаптацию и не обещай сокрытия угроз безопасности' : 'PERSONAL MODE'}).
Запрос пошагового плана: ${createActionPlan ? 'ДА' : 'если уместно'}.

Долговременный контекст:
${sanitizeUntrustedData('memory_snapshot', JSON.stringify(memory, null, 2))}

История диалога:
${sanitizeUntrustedData('chat_history', JSON.stringify(history.slice(-10).map((m) => ({ role: m.role, content: m.content })), null, 2))}

Сообщение пользователя:
${sanitizeUntrustedData('user_message', userText)}

Правила:
- Найди относящиеся к запросу прошлые ответы (исследование, привычки, чекины) и прямо укажи их в evidenceBasis.
- Отдели факт от предположения. Если прошлые рекомендации не сработали, предложи альтернативу, не повторяя старое и не перегружая задачами.
- Выбери один посильный следующий шаг.`,
        jsonSchema: {
          type: 'object',
          required: ['replyText', 'evidenceBasis', 'crisisDetected'],
          properties: {
            replyText: { type: 'string' },
            evidenceBasis: { type: 'string' },
            crisisDetected: { type: 'boolean' },
            suggestedGoalTitle: { type: ['string', 'null'] },
            structuredPlan: {
              type: ['object', 'null'],
              properties: {
                title: { type: 'string' },
                targetArea: { type: 'string' },
                situations: { type: 'array', items: { type: 'string' } },
                characteristicThoughts: { type: 'array', items: { type: 'string' } },
                realityVsAssumptions: { type: 'string' },
                exercises: {
                  type: 'array',
                  items: {
                    type: 'object',
                    required: ['title', 'description', 'frequency'],
                    properties: {
                      title: { type: 'string' },
                      description: { type: 'string' },
                      frequency: { type: 'string' },
                    },
                  },
                },
                nextSingleStep: { type: 'string' },
              },
            },
          },
        },
        timeoutMs: 60000,
      }),
  });
  assertConsentStillFresh(profile.id, startEpoch);

  if (typeof result.replyText !== 'string' || !result.replyText.trim()) {
    throw new AiServiceError(
      'AI_INVALID_JSON',
      'Модель вернула неполный ответ без текста сообщения.',
      'Повторите запрос или выберите модель со строгой поддержкой JSON-схемы.',
      502
    );
  }

  if (result.crisisDetected) {
    return {
      replyText: result.replyText,
      structuredPlan: null,
      suggestedGoalTitle: null,
      evidenceBasis: result.evidenceBasis || null,
      crisisTriggered: true,
    };
  }

  return {
    replyText: result.replyText,
    structuredPlan: result.structuredPlan ? { id: `ap_${Date.now()}`, ...result.structuredPlan } : null,
    suggestedGoalTitle: result.suggestedGoalTitle || null,
    evidenceBasis: result.evidenceBasis || null,
    crisisTriggered: false,
  };
}

export async function decomposeGoalWithAi(params: {
  profile: UserProfile;
  goal: PersonalGoal;
}): Promise<Array<{ id: string; title: string; done: boolean }>> {
  const { config } = requireConsentAndAi(params.profile.id);
  const memory = buildProfileMemorySnapshot(params.profile);
  const res = await runGuardedAiJson<{ steps: string[] }>({
    callerProfileId: params.profile.id,
    systemInstruction: SYSTEM_CLINICAL_PROMPT,
    invoke: (hardenedSystemInstruction) =>
      generateStructuredJson<{ steps: string[] }>({
        config,
        systemInstruction: hardenedSystemInstruction,
        userPrompt: `Разбей цель (${params.goal.category}) на 4–5 маленьких посильных шагов с учётом лимита времени ${params.profile.dailyAvailableMinutes || 30} мин/день и текущего состояния:\n${sanitizeUntrustedData('goal_title', params.goal.title)}\n${sanitizeUntrustedData('goal_context', JSON.stringify({ latestReportSummary: memory.latestReportSummary, recentCheckins: memory.recentCheckins.slice(0, 4) }))}`,
        jsonSchema: {
          type: 'object',
          required: ['steps'],
          properties: { steps: { type: 'array', minItems: 3, maxItems: 6, items: { type: 'string' } } },
        },
        timeoutMs: 35000,
      }),
  });

  return (res.steps || []).slice(0, 6).map((s, idx) => ({
    id: `sub_${Date.now()}_${idx + 1}`,
    title: String(s).trim(),
    done: false,
  }));
}

export async function supportMissedTaskWithAi(params: {
  profile: UserProfile;
  task: CalendarEventItem;
  userReason: string;
}): Promise<{ reflection: string; adjustedTitle: string; suggestedDateOffsetDays: number }> {
  const { config } = requireConsentAndAi(params.profile.id);
  return runGuardedAiJson<{ reflection: string; adjustedTitle: string; suggestedDateOffsetDays: number }>({
    callerProfileId: params.profile.id,
    systemInstruction: SYSTEM_CLINICAL_PROMPT,
    invoke: (hardenedSystemInstruction) =>
      generateStructuredJson<{ reflection: string; adjustedTitle: string; suggestedDateOffsetDays: number }>({
        config,
        systemInstruction: hardenedSystemInstruction,
        userPrompt: `Задача (${params.task.date}) не выполнена. Без упрёков помоги понять причину и предложи более лёгкий альтернативный шаг.\n${sanitizeUntrustedData('missed_task', params.task.title)}\n${sanitizeUntrustedData('missed_reason', params.userReason || 'не указана')}`,
        jsonSchema: {
          type: 'object',
          required: ['reflection', 'adjustedTitle', 'suggestedDateOffsetDays'],
          properties: {
            reflection: { type: 'string' },
            adjustedTitle: { type: 'string' },
            suggestedDateOffsetDays: { type: 'integer', minimum: 0, maximum: 7 },
          },
        },
        timeoutMs: 30000,
      }),
  });
}

export async function generatePeriodReviewWithAi(params: {
  profile: UserProfile;
  periodType: 'weekly' | 'monthly';
  checkins: StateCheckin[];
}): Promise<PeriodReview> {
  const { config, consentEpoch: startEpoch } = requireConsentAndAi(params.profile.id);
  const memory = buildProfileMemorySnapshot(params.profile);
  const sorted = [...params.checkins].sort((a, b) => a.date.localeCompare(b.date));
  const startDate = sorted[0]?.date || new Date().toISOString().slice(0, 10);
  const endDate = sorted[sorted.length - 1]?.date || startDate;

  const res = await runGuardedAiJson<{
    summary: string;
    evidenceBasis: string;
    keyPatterns: string[];
    habitsSummary: string;
    changesObserved: string[];
    nextPeriodPlan: string[];
    suggestedCadence: CheckinCadence;
  }>({
    callerProfileId: params.profile.id,
    systemInstruction: SYSTEM_CLINICAL_PROMPT,
    invoke: (hardenedSystemInstruction) =>
      generateStructuredJson({
        config,
        systemInstruction: hardenedSystemInstruction,
        userPrompt: `Составь ${params.periodType === 'weekly' ? 'еженедельный' : 'ежемесячный'} обзор.
Включи анализ привычек/тяги, сна, выполнения целей, повторяющихся проблем и положительных сдвигов. Объясни, на каких конкретных записях и ответах основаны выводы (evidenceBasis).
Не объявляй пользователя выздоровевшим по графикам.
Записи периода (${startDate} — ${endDate}):
${sanitizeUntrustedData('period_checkins', JSON.stringify(sorted, null, 2))}
Контекст профиля:
${sanitizeUntrustedData('period_memory', JSON.stringify(memory, null, 2))}`,
        jsonSchema: {
          type: 'object',
          required: ['summary', 'evidenceBasis', 'keyPatterns', 'habitsSummary', 'changesObserved', 'nextPeriodPlan', 'suggestedCadence'],
          properties: {
            summary: { type: 'string' },
            evidenceBasis: { type: 'string' },
            keyPatterns: { type: 'array', items: { type: 'string' } },
            habitsSummary: { type: 'string' },
            changesObserved: { type: 'array', items: { type: 'string' } },
            nextPeriodPlan: { type: 'array', items: { type: 'string' } },
            suggestedCadence: { type: 'string', enum: ['daily', 'every_two_days', 'weekly', 'monthly'] },
          },
        },
        timeoutMs: 55000,
      }),
  });
  assertConsentStillFresh(params.profile.id, startEpoch);

  return {
    id: `rev_${Date.now()}`,
    profileId: params.profile.id,
    periodType: params.periodType,
    startDate,
    endDate,
    summary: res.summary,
    evidenceBasis: res.evidenceBasis,
    keyPatterns: res.keyPatterns || [],
    habitsSummary: res.habitsSummary || '',
    changesObserved: res.changesObserved || [],
    nextPeriodPlan: res.nextPeriodPlan || [],
    suggestedCadence: params.profile.mode === 'care' ? undefined : res.suggestedCadence,
    createdAt: new Date().toISOString(),
  };
}
