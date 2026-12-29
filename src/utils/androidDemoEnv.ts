export type ModuleRuntimeMode = 'REAL' | 'LOCAL' | 'DEMO' | 'UNAVAILABLE';

export interface MobileModuleCapability {
  id: string;
  label: string;
  category: 'A' | 'B' | 'C' | 'D';
  mode: ModuleRuntimeMode;
  note: string;
}

export const DEMO_STORAGE_KEY = 'dp:android-demo:v1';

export interface AndroidDemoSnapshot {
  version: 1;
  spheres: Array<{ id: string; title: string; summary: string }>;
  entries: Array<{ id: string; sphereId: string; text: string; createdAt: string }>;
  updatedAt: string;
}

export function buildMobileCapabilities(opts: {
  aiConfigured: boolean;
  minorsCareEnabled: boolean;
  isDemoMode: boolean;
}): MobileModuleCapability[] {
  return [
    {
      id: 'auth',
      label: 'Авторизация и сессии',
      category: 'A',
      mode: opts.isDemoMode ? 'DEMO' : 'REAL',
      note: opts.isDemoMode
        ? 'Изолированный локальный демо-контур без доступа к серверным аккаунтам.'
        : 'Единый backend, токен хранится в Android Keystore (AES-256-GCM).',
    },
    {
      id: 'universe',
      label: 'Личная вселенная (SOLO)',
      category: 'A',
      mode: opts.isDemoMode ? 'DEMO' : 'REAL',
      note: '3D-сцена WebGL (ASTROCORTEX / Кольца) через /api/universe и /v1/graph.',
    },
    {
      id: 'diary',
      label: 'Дневник и сферы жизни',
      category: 'A',
      mode: opts.isDemoMode ? 'DEMO' : 'LOCAL',
      note: 'Локальные черновики с фоновой синхронизацией сфер через /api/universe/nodes.',
    },
    {
      id: 'guide',
      label: 'ANDROMEDA GUIDE',
      category: 'A',
      mode: 'LOCAL',
      note: 'Welcome, тур (6 шагов), 10 подсказок и Центр помощи. Прогресс хранится локально на устройстве.',
    },
    {
      id: 'ai_companion',
      label: 'AI-помощник',
      category: 'A',
      mode: opts.isDemoMode ? 'UNAVAILABLE' : opts.aiConfigured ? 'REAL' : 'UNAVAILABLE',
      note: opts.aiConfigured && !opts.isDemoMode
        ? 'Подключён к серверному AI backend с явным согласием.'
        : 'AI_NOT_CONFIGURED — ответы не подменяются заглушками.',
    },
    {
      id: 'calendar_tracker',
      label: 'Календарь и трекер',
      category: 'B',
      mode: opts.isDemoMode ? 'DEMO' : 'REAL',
      note: 'Синхронизируются с общими /api/calendar и /api/checkins.',
    },
    {
      id: 'memory_knowledge',
      label: 'Память и настройки приватности',
      category: 'B',
      mode: opts.isDemoMode ? 'DEMO' : 'REAL',
      note: 'Управление согласиями, экспортом, удалением и инвайтами.',
    },
    {
      id: 'duo',
      label: 'DUO (Для двоих)',
      category: 'B',
      mode: opts.isDemoMode ? 'UNAVAILABLE' : 'REAL',
      note: 'Только через явное приглашение и согласие обоих участников.',
    },
    {
      id: 'care_minors',
      label: 'CARE (несовершеннолетние)',
      category: 'D',
      mode: opts.minorsCareEnabled && !opts.isDemoMode ? 'REAL' : 'UNAVAILABLE',
      note: opts.minorsCareEnabled
        ? 'Требуется отдельная роль и клиническая проверка.'
        : 'Отключено флагом CARE_MINORS_ENABLED=false.',
    },
    {
      id: 'voice',
      label: 'Голосовой интерфейс',
      category: 'C',
      mode: 'UNAVAILABLE',
      note: 'Не включён в V1 по продуктовому решению. Архивные записи доступны только на экспорт.',
    },
    {
      id: 'simulations',
      label: 'Time Machine / What-If / Self Lab',
      category: 'C',
      mode: 'UNAVAILABLE',
      note: 'Серверные V2-маршруты существуют, но выключены из мобильного V1 до отдельного UX-этапа.',
    },
  ];
}

export function createInitialDemoSnapshot(): AndroidDemoSnapshot {
  return {
    version: 1,
    spheres: [
      { id: 'demo-sphere-1', title: 'Спокойный ритм', summary: 'Демо-пример сферы для знакомства с навигацией.' },
      { id: 'demo-sphere-2', title: 'Работа и учёба', summary: 'Демо-пример рабочей области без реальных данных.' },
    ],
    entries: [
      {
        id: 'demo-entry-1',
        sphereId: 'demo-sphere-1',
        text: 'Демо-запись: вечерняя прогулка помогла переключиться.',
        createdAt: new Date().toISOString(),
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

export function loadDemoSnapshot(): AndroidDemoSnapshot {
  if (typeof window === 'undefined') return createInitialDemoSnapshot();
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return createInitialDemoSnapshot();
    const parsed = JSON.parse(raw) as Partial<AndroidDemoSnapshot>;
    if (!Array.isArray(parsed.spheres) || !Array.isArray(parsed.entries)) {
      return createInitialDemoSnapshot();
    }
    return {
      version: 1,
      spheres: parsed.spheres,
      entries: parsed.entries,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createInitialDemoSnapshot();
  }
}

export function resetDemoSnapshot(): AndroidDemoSnapshot {
  const fresh = createInitialDemoSnapshot();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(DEMO_STORAGE_KEY);
    } catch {}
  }
  return fresh;
}
