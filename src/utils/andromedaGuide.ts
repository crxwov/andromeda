export type GuideStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED';

export type GuideMilestoneId =
  | 'first_sphere'
  | 'first_entry'
  | 'try_ai'
  | 'explore_calendar'
  | 'customize_space'
  | 'learn_duo';

export type GuideHintId =
  | 'empty_universe'
  | 'create_sphere'
  | 'open_sphere'
  | 'create_entry'
  | 'ai_intro'
  | 'duo_intro'
  | 'tracker_intro'
  | 'calendar_intro'
  | 'inspector_intro'
  | 'care_intro';

export type GuideTargetTab =
  | 'universe'
  | 'assistant'
  | 'calendar'
  | 'tracker'
  | 'relationships'
  | 'memory'
  | 'care'
  | 'landing';

export interface GuideState {
  version: 1;
  status: GuideStatus;
  tourStep: number;
  hintsEnabled: boolean;
  hintsDismissed: Partial<Record<GuideHintId, boolean>>;
  milestonesCompleted: Partial<Record<GuideMilestoneId, boolean>>;
  featuresVisited: Partial<Record<GuideTargetTab, boolean>>;
  updatedAt: string;
}

export interface AdaptiveSignals {
  spheresCount: number;
  entriesCount: number;
  conversationsCount: number;
  visitedTabs?: GuideTargetTab[];
  spaceCustomized?: boolean;
}

export interface GuideMilestoneMeta {
  id: GuideMilestoneId;
  title: string;
  hint: string;
  targetTab: GuideTargetTab;
}

export interface GuideHintCopy {
  id: GuideHintId;
  kicker: string;
  title: string;
  body: string;
  actionLabel?: string;
}

export interface HelpTopic {
  id: string;
  title: string;
  summary: string;
  details: string[];
  targetTab?: GuideTargetTab;
  targetLabel?: string;
  startsTour?: boolean;
  keywords: string[];
}

export const GUIDE_STORAGE_PREFIX = 'dp:guide:v1:';

export const GUIDE_MILESTONES: readonly GuideMilestoneMeta[] = [
  {
    id: 'first_sphere',
    title: 'Создать первую сферу',
    hint: 'Выбери важную область жизни в личной вселенной.',
    targetTab: 'universe',
  },
  {
    id: 'first_entry',
    title: 'Сохранить первую запись',
    hint: 'Одной короткой мысли уже достаточно.',
    targetTab: 'universe',
  },
  {
    id: 'try_ai',
    title: 'Познакомиться с AI',
    hint: 'Открой диалог, когда захочешь разобрать мысль.',
    targetTab: 'assistant',
  },
  {
    id: 'explore_calendar',
    title: 'Изучить календарь',
    hint: 'События и записи в контексте времени.',
    targetTab: 'calendar',
  },
  {
    id: 'customize_space',
    title: 'Настроить пространство',
    hint: 'Подбери спокойный визуальный режим и приватность.',
    targetTab: 'memory',
  },
  {
    id: 'learn_duo',
    title: 'Узнать о DUO',
    hint: 'Личное остаётся приватным, общее — только по согласию.',
    targetTab: 'relationships',
  },
];

export const GUIDE_HINTS: Record<GuideHintId, GuideHintCopy> = {
  empty_universe: {
    id: 'empty_universe',
    kicker: 'Вселенная',
    title: 'Пока здесь ничего нет',
    body: 'Создай первую сферу, чтобы начать собирать собственное пространство.',
    actionLabel: 'Создать сферу',
  },
  create_sphere: {
    id: 'create_sphere',
    kicker: 'Новая сфера',
    title: 'Выбери область жизни или придумай собственную',
    body: 'Можно начать с примеров вроде «Отношения», «Работа и учёба» или задать своё название.',
  },
  open_sphere: {
    id: 'open_sphere',
    kicker: 'Сфера',
    title: 'Место для связанного опыта',
    body: 'Здесь будут собираться связанные с этой темой записи, трудности, опоры и важные события.',
  },
  create_entry: {
    id: 'create_entry',
    kicker: 'Запись',
    title: 'Не обязательно писать много',
    body: 'Иногда достаточно одной короткой мысли. Всё остальное откроется постепенно.',
  },
  ai_intro: {
    id: 'ai_intro',
    kicker: 'Диалог',
    title: 'Можешь начать с любого вопроса',
    body: 'Необязательно заранее знать, что именно обсудить. ИИ может ошибаться и не ставит медицинских диагнозов.',
  },
  duo_intro: {
    id: 'duo_intro',
    kicker: 'DUO',
    title: 'Ты контролируешь, чем делишься',
    body: 'Личные записи остаются приватными и не становятся общими автоматически. Согласие можно отозвать в любой момент.',
  },
  tracker_intro: {
    id: 'tracker_intro',
    kicker: 'Трекер',
    title: 'Отмечай состояние в удобном ритме',
    body: 'Здесь можно наблюдать за изменениями со временем. Пропущенный день не является неудачей.',
  },
  calendar_intro: {
    id: 'calendar_intro',
    kicker: 'Календарь',
    title: 'Записи в контексте времени',
    body: 'Здесь можно возвращаться к событиям, шагам и записям по дням.',
  },
  inspector_intro: {
    id: 'inspector_intro',
    kicker: 'Вид',
    title: 'Настройки пространства',
    body: 'Здесь можно менять визуальное представление вселенной. Основные параметры уже подобраны за тебя.',
  },
  care_intro: {
    id: 'care_intro',
    kicker: 'CARE',
    title: 'Работа со специалистом',
    body: 'Специалист видит только те фрагменты, к которым ты дал явное согласие. Доступ отзывается в один клик.',
  },
};

export const HELP_TOPICS: readonly HelpTopic[] = [
  {
    id: 'overview',
    title: 'Как устроена ANDROMEDA',
    summary: 'Не нужно понимать всю вселенную сразу. Начни с одного объекта — остальное откроется постепенно.',
    details: [
      'База: Личная вселенная, сферы и записи, спокойный AI-диалог.',
      'По желанию позже: календарь, трекер состояния, аналитика, DUO для двоих и CARE со специалистом.',
      'Личные данные по умолчанию приватны. Технически к базе и ключу на сервере имеет доступ только владелец сервера.',
    ],
    targetTab: 'landing',
    targetLabel: 'На главную',
    keywords: ['обзор', 'начать', 'структура', 'andromeda', 'первый'],
  },
  {
    id: 'universe',
    title: 'Моя личная вселенная',
    summary: 'Пространственная карта важных областей жизни и связанных событий.',
    details: [
      'Центр — основа твоего пространства.',
      'Ветвь / сфера — отдельная тематическая область жизни (например, Отношения или Работа).',
      'Звезда — важное событие, мысль или наблюдение.',
      'Запись — содержание, которое ты решил сохранить внутри сферы или звезды.',
    ],
    targetTab: 'universe',
    targetLabel: 'Открыть вселенную',
    keywords: ['вселенная', '3d', 'космос', 'дерево', 'звезда', 'ветвь', 'жесты', 'масштаб'],
  },
  {
    id: 'spheres',
    title: 'Как создавать сферы',
    summary: 'Сфера объединяет связанные мысли, события и воспоминания вокруг одной темы.',
    details: [
      'Открой раздел «Вселенная» и нажми «Создать первую сферу» или «+ Добавить сферу».',
      'Выбери готовый пример (Отношения, Работа и учёба, Здоровье, Семья, Привычки) или напиши собственное название.',
      'Сферы появляются на орбите только после твоего действия — ничего не создаётся автоматически.',
    ],
    targetTab: 'universe',
    targetLabel: 'Перейти к сферам',
    keywords: ['сфера', 'кольцо', 'орбита', 'создать', 'категория', 'область'],
  },
  {
    id: 'entries',
    title: 'Как создавать записи',
    summary: 'Достаточно одной короткой мысли — длинные тексты не обязательны.',
    details: [
      'Выбери сферу на орбите или в нижнем ряду — откроется её папка.',
      'Добавь короткую заметку в один из блоков: хорошие моменты, трудности, проблемы или что доработать.',
      'В режиме карты/дерева можно также создавать отдельные звёзды и редактировать их в любой момент.',
    ],
    targetTab: 'universe',
    targetLabel: 'Открыть записи',
    keywords: ['запись', 'заметка', 'дневник', 'мысль', 'сохранить', 'редактировать'],
  },
  {
    id: 'ai',
    title: 'Как работает AI',
    summary: 'Помощник помогает разбирать мысли, структурировать идеи и находить вопросы для размышления.',
    details: [
      'AI может ошибаться, его предположения не являются фактами.',
      'AI не ставит медицинские диагнозы и не заменяет врача или психотерапевта.',
      'При включённом AI выбранный текст диалога отправляется настроенному провайдеру. Ты сам решаешь, давать ли согласие и что писать.',
    ],
    targetTab: 'assistant',
    targetLabel: 'Открыть диалог',
    keywords: ['ai', 'ии', 'диалог', 'помощник', 'согласие', 'диагноз', 'вопрос'],
  },
  {
    id: 'duo_privacy',
    title: 'Приватность и DUO',
    summary: 'Общее пространство с другим человеком, где личное остаётся строго приватным.',
    details: [
      'Личный дневник и черновики не видны партнёру автоматически.',
      'В DUO общими становятся только те материалы, которыми ты явно поделился.',
      'Любое согласие можно отозвать, а совместное пространство — закрыть.',
    ],
    targetTab: 'relationships',
    targetLabel: 'Открыть DUO',
    keywords: ['duo', 'приватность', 'партнёр', 'отношения', 'согласие', 'секрет', 'общее'],
  },
  {
    id: 'calendar_tracker',
    title: 'Календарь и трекер',
    summary: 'Спокойный способ видеть события и изменения состояния во времени.',
    details: [
      'В календаре хранятся шаги и события в привязке к датам.',
      'В трекере можно отмечать состояние в удобном темпе — пропущенный день не является неудачей.',
      'Сводки показывают твои собственные отметки, а не диагноз.',
    ],
    targetTab: 'tracker',
    targetLabel: 'Открыть трекер',
    keywords: ['календарь', 'трекер', 'состояние', 'ритм', 'время', 'дата'],
  },
  {
    id: 'settings',
    title: 'Настройки пространства',
    summary: 'Внешний вид, пароль, приглашения, резервная копия и удаление данных.',
    details: [
      'Визуальный режим сцены меняется кнопкой «Вид» (Inspector) — базовые параметры уже настроены спокойно.',
      'В разделе настроек можно управлять согласиями, приглашениями, экспортом и полным удалением данных.',
      'Помощь по экстренным контактам всегда доступна через кнопку «Помощь» в верхней панели.',
    ],
    targetTab: 'memory',
    targetLabel: 'Открыть настройки',
    keywords: ['настройки', 'вид', 'inspector', 'пароль', 'экспорт', 'удалить', 'приглашения'],
  },
  {
    id: 'replay_tour',
    title: 'Повторить знакомство',
    summary: 'Пройди интерактивный тур ещё раз в любое время. Уже освоенные действия сохранятся.',
    details: [
      'Интерактивный тур напомнит структуру вселенной, жесты управления, создание сферы, записи и границы AI.',
      'Его можно пропустить на любом шаге без ограничений в работе с приложением.',
    ],
    startsTour: true,
    targetLabel: 'Запустить тур',
    keywords: ['тур', 'обучение', 'повторить', 'гид', 'онбординг', 'знакомство', 'начало'],
  },
];

export function buildGuideStorageKey(userKey: string | null | undefined): string {
  const clean = (userKey || 'local').trim().replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 80);
  return `${GUIDE_STORAGE_PREFIX}${clean || 'local'}`;
}

export function createDefaultGuideState(): GuideState {
  return {
    version: 1,
    status: 'NOT_STARTED',
    tourStep: 0,
    hintsEnabled: true,
    hintsDismissed: {},
    milestonesCompleted: {},
    featuresVisited: {},
    // Epoch zero ensures an untouched default state on a new device never beats real server state
    updatedAt: new Date(0).toISOString(),
  };
}

export function loadGuideState(userKey: string | null | undefined): GuideState {
  if (typeof window === 'undefined') return createDefaultGuideState();
  try {
    const raw = window.localStorage.getItem(buildGuideStorageKey(userKey));
    if (!raw) return createDefaultGuideState();
    const parsed = JSON.parse(raw) as Partial<GuideState>;
    const validStatus: GuideStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED'];
    return {
      version: 1,
      status: validStatus.includes(parsed.status as GuideStatus) ? (parsed.status as GuideStatus) : 'NOT_STARTED',
      tourStep: typeof parsed.tourStep === 'number' && parsed.tourStep >= 0 ? Math.floor(parsed.tourStep) : 0,
      hintsEnabled: parsed.hintsEnabled !== false,
      hintsDismissed: parsed.hintsDismissed && typeof parsed.hintsDismissed === 'object' ? { ...parsed.hintsDismissed } : {},
      milestonesCompleted:
        parsed.milestonesCompleted && typeof parsed.milestonesCompleted === 'object' ? { ...parsed.milestonesCompleted } : {},
      featuresVisited: parsed.featuresVisited && typeof parsed.featuresVisited === 'object' ? { ...parsed.featuresVisited } : {},
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createDefaultGuideState();
  }
}

export function saveGuideState(userKey: string | null | undefined, state: GuideState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(buildGuideStorageKey(userKey), JSON.stringify(state));
  } catch {
    // Ignore storage quota issues safely
  }
}

export function syncAdaptiveMilestones(prev: GuideState, signals: AdaptiveSignals): GuideState {
  const nextMilestones: Partial<Record<GuideMilestoneId, boolean>> = { ...prev.milestonesCompleted };
  const nextVisited: Partial<Record<GuideTargetTab, boolean>> = { ...prev.featuresVisited };
  let changed = false;

  const mark = (id: GuideMilestoneId) => {
    if (!nextMilestones[id]) {
      nextMilestones[id] = true;
      changed = true;
    }
  };

  if (signals.visitedTabs) {
    for (const tab of signals.visitedTabs) {
      if (!nextVisited[tab]) {
        nextVisited[tab] = true;
        changed = true;
      }
    }
  }

  if (signals.spheresCount > 0) mark('first_sphere');
  if (signals.entriesCount > 0) mark('first_entry');
  if (signals.conversationsCount > 0 || nextVisited.assistant) mark('try_ai');
  if (nextVisited.calendar) mark('explore_calendar');
  if (signals.spaceCustomized || nextVisited.memory) mark('customize_space');
  if (nextVisited.relationships) mark('learn_duo');

  if (!changed) return prev;
  return {
    ...prev,
    milestonesCompleted: nextMilestones,
    featuresVisited: nextVisited,
    updatedAt: new Date().toISOString(),
  };
}

export function dismissGuideHint(prev: GuideState, hintId: GuideHintId): GuideState {
  if (prev.hintsDismissed[hintId]) return prev;
  return {
    ...prev,
    hintsDismissed: { ...prev.hintsDismissed, [hintId]: true },
    updatedAt: new Date().toISOString(),
  };
}

export function markGuideFeatureVisited(prev: GuideState, tab: GuideTargetTab): GuideState {
  const alreadyVisited = Boolean(prev.featuresVisited[tab]);
  const base = alreadyVisited
    ? prev
    : {
        ...prev,
        featuresVisited: { ...prev.featuresVisited, [tab]: true },
        updatedAt: new Date().toISOString(),
      };
  return syncAdaptiveMilestones(base, {
    spheresCount: 0,
    entriesCount: 0,
    conversationsCount: 0,
    visitedTabs: [tab],
  });
}

export function setGuideHintsEnabled(prev: GuideState, enabled: boolean): GuideState {
  if (prev.hintsEnabled === enabled) return prev;
  return {
    ...prev,
    hintsEnabled: enabled,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Conflict-preserving merge between local and server ANDROMEDA GUIDE states:
 * - Logical OR union for hintsDismissed, milestonesCompleted, featuresVisited (progress is never lost).
 * - Newer updatedAt wins for status, tourStep, and hintsEnabled.
 */
export function mergeGuideStates(local: GuideState, remote: Partial<GuideState>): GuideState {
  const validStatus: GuideStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED'];
  const remoteStatus = validStatus.includes(remote.status as GuideStatus) ? (remote.status as GuideStatus) : 'NOT_STARTED';
  const localMs = Date.parse(local.updatedAt || '');
  const remoteMs = Date.parse(remote.updatedAt || '');
  const remoteIsNewer = Number.isFinite(remoteMs) && (!Number.isFinite(localMs) || remoteMs > localMs);

  const union = <T extends string>(a: Partial<Record<T, boolean>>, b?: Partial<Record<T, boolean>>) => {
    const out: Partial<Record<T, boolean>> = { ...a };
    if (b && typeof b === 'object') {
      for (const [k, v] of Object.entries(b)) {
        if (v === true) out[k as T] = true;
      }
    }
    return out;
  };

  return {
    version: 1,
    status: remoteIsNewer ? remoteStatus : local.status,
    tourStep: remoteIsNewer && typeof remote.tourStep === 'number' ? Math.max(0, Math.min(5, Math.floor(remote.tourStep))) : local.tourStep,
    hintsEnabled: remoteIsNewer && typeof remote.hintsEnabled === 'boolean' ? remote.hintsEnabled : local.hintsEnabled,
    hintsDismissed: union(local.hintsDismissed, remote.hintsDismissed),
    milestonesCompleted: union(local.milestonesCompleted, remote.milestonesCompleted),
    featuresVisited: union(local.featuresVisited, remote.featuresVisited),
    updatedAt: remoteIsNewer ? String(remote.updatedAt) : local.updatedAt,
  };
}

export function setGuideTourStatus(prev: GuideState, status: GuideStatus, step?: number): GuideState {
  return {
    ...prev,
    status,
    tourStep: step !== undefined ? Math.max(0, Math.floor(step)) : prev.tourStep,
    updatedAt: new Date().toISOString(),
  };
}

export function resolveLifeRingsStorageKey(
  profileId?: string | null,
  accountId?: string | null
): string {
  const cleanAccount = (accountId || '').trim().replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 80);
  const cleanProfile = (profileId || '').trim().replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 80);
  if (!cleanAccount && (!cleanProfile || cleanProfile === 'local')) {
    return 'dp:life-rings:v1';
  }
  const scope = cleanAccount ? `${cleanAccount}:${cleanProfile || 'default'}` : cleanProfile;
  return `dp:life-rings:v1:${scope}`;
}

export function searchHelpTopics(query: string): HelpTopic[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...HELP_TOPICS];
  return HELP_TOPICS.filter((topic) => {
    const haystack = [topic.title, topic.summary, ...topic.details, ...topic.keywords].join(' ').toLowerCase();
    return haystack.includes(q);
  });
}

export function countLocalLifeRings(storageKey = 'dp:life-rings:v1'): { spheres: number; entries: number } {
  if (typeof window === 'undefined') return { spheres: 0, entries: 0 };
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { spheres: 0, entries: 0 };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { spheres: 0, entries: 0 };
    let entries = 0;
    for (const r of parsed) {
      const b = r?.buckets;
      if (b && typeof b === 'object') {
        for (const k of ['good', 'hard', 'problems', 'improve']) {
          if (Array.isArray(b[k])) entries += b[k].length;
        }
      }
    }
    return { spheres: parsed.length, entries };
  } catch {
    return { spheres: 0, entries: 0 };
  }
}
