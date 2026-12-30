import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ANALYSIS_STAGES,
  type AiConsentRecord,
  type AnalysisStageId,
  type AnalysisStreamEvent,
  type AnalyticalReport,
  type AnswerEntry,
  type AssistantConversation,
  type AuthStatus,
  type CalendarEventItem,
  type CheckinCadence,
  type FearEntry,
  type HabitActionPlan,
  type HabitAnswer,
  type HabitCravingLog,
  type HealthResponse,
  type PeriodReview,
  type PersonalGoal,
  type ReminderSettings,
  type StateCheckin,
  type UserProfile,
} from '../shared/types';
import { getAllAssessmentQuestions } from './data/assessmentBank';
import { isNativeMobile, initNativeBackHandler } from './utils/nativeMobile';
import {
  apiRequest,
  buildApiUrl,
  clearSensitiveClientCacheOnLogout,
  getApiAuthToken,
  getApiProfileId,
  setApiAuthToken,
  setApiProfileId,
  setOnAuthRequired,
} from './utils/api';
import { toLocalIsoDate } from './utils/date';
import { syncLocalOfflineDrafts } from './utils/v2Api';
import { getRenderedTheme, subscribeThemeChanges, toggleColorScheme, type ResolvedTheme } from './utils/theme';
import { navigateWithTransition } from './utils/viewTransition';
import { Header, type WorkspaceTab } from './components/Header';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { LandingView } from './components/LandingView';
import { WelcomeSiteView } from './components/WelcomeSiteView';
import { CrisisScreen } from './components/CrisisScreen';
import { WelcomeExperience, type StartDirectionTab } from './components/guide/WelcomeExperience';
import { clearAllProfileDrafts } from './utils/draftStore';
import { GuidedTour } from './components/guide/GuidedTour';
import { HelpCenter } from './components/guide/HelpCenter';
import { GuidanceStepPlayer } from './components/guide/GuidanceStepPlayer';
import { ModuleGuideBar } from './components/guide/ModuleGuideBar';
import {
  advanceScenarioStep,
  buildGuideStorageKey,
  countLocalLifeRings,
  dismissGuideHint,
  dismissScenario,
  getEffectiveGuidanceLevel,
  loadGuideState,
  markGuideFeatureVisited,
  mergeGuideStates,
  resetScenario,
  resolveLifeRingsStorageKey,
  saveGuideState,
  setGuidanceLevel,
  setGuideHintsEnabled,
  setGuideTourStatus,
  setScenarioStep,
  skipScenarioStep,
  startScenario,
  syncAdaptiveMilestones,
  type GuidanceLevel,
  type GuidanceScenarioId,
  type GuideHintId,
  type GuideState,
  type GuideTargetTab,
} from './utils/andromedaGuide';
import {
  AllAnswersDialog,
  ConsentDialog,
  DeleteConfirmDialog,
  ServerAiSettingsDialog,
} from './components/Dialogs';
import type { AnalysisErrorState, StageStateMap } from './components/AnalysisView';

const UniverseView = lazy(() => import('./components/UniverseView').then((m) => ({ default: m.UniverseView })));
const EcosystemHubView = lazy(() => import('./components/ecosystem/EcosystemHubView').then((m) => ({ default: m.EcosystemHubView })));
const InsightCenterView = lazy(() => import('./components/InsightCenterView').then((m) => ({ default: m.InsightCenterView })));
const DashboardView = lazy(() => import('./components/DashboardView').then((m) => ({ default: m.DashboardView })));
const AssessmentView = lazy(() => import('./components/AssessmentView').then((m) => ({ default: m.AssessmentView })));
const AssessmentStudioView = lazy(() => import('./components/AssessmentStudioView').then((m) => ({ default: m.AssessmentStudioView })));
const MindMapView = lazy(() => import('./components/MindMapView').then((m) => ({ default: m.MindMapView })));
const VoiceView = lazy(() => import('./components/VoiceView').then((m) => ({ default: m.VoiceView })));
const LifeView = lazy(() => import('./components/LifeView').then((m) => ({ default: m.LifeView })));
const SkillsView = lazy(() => import('./components/SkillsView').then((m) => ({ default: m.SkillsView })));
const WearView = lazy(() => import('./components/WearView').then((m) => ({ default: m.WearView })));
const HabitsView = lazy(() => import('./components/HabitsView').then((m) => ({ default: m.HabitsView })));
const AnalysisView = lazy(() => import('./components/AnalysisView').then((m) => ({ default: m.AnalysisView })));
const ReportView = lazy(() => import('./components/ReportView').then((m) => ({ default: m.ReportView })));
const AssistantView = lazy(() => import('./components/AssistantView').then((m) => ({ default: m.AssistantView })));
const GoalsView = lazy(() => import('./components/GoalsView').then((m) => ({ default: m.GoalsView })));
const CalendarView = lazy(() => import('./components/CalendarView').then((m) => ({ default: m.CalendarView })));
const TrackerView = lazy(() => import('./components/TrackerView').then((m) => ({ default: m.TrackerView })));
const AnalyticsView = lazy(() => import('./components/AnalyticsView').then((m) => ({ default: m.AnalyticsView })));
const RelationshipsView = lazy(() => import('./components/RelationshipsView').then((m) => ({ default: m.RelationshipsView })));
const RemindersView = lazy(() => import('./components/RemindersView').then((m) => ({ default: m.RemindersView })));
const CareModeView = lazy(() => import('./components/CareModeView').then((m) => ({ default: m.CareModeView })));
const MemoryView = lazy(() => import('./components/MemoryView').then((m) => ({ default: m.MemoryView })));

function createInitialStages(): Record<AnalysisStageId, StageStateMap> {
  return ANALYSIS_STAGES.reduce((acc, s) => {
    acc[s.id] = { state: 'pending' };
    return acc;
  }, {} as Record<AnalysisStageId, StageStateMap>);
}

const DEFAULT_PROFILE: UserProfile = {
  id: 'personal-default',
  displayName: 'Личный профиль',
  mode: 'personal',
  ageGroup: 'adult',
  createdAt: '',
};

const DEFAULT_REMINDERS: ReminderSettings = {
  profileId: 'personal-default',
  enabled: false,
  cadence: 'daily',
  timeOfDay: '20:00',
  daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
  quietHoursStart: '23:00',
  quietHoursEnd: '08:00',
  pausedUntil: null,
  telegramEnabled: false,
  lastNotifiedAt: null,
};

export const App: React.FC = () => {
  const [theme, setTheme] = useState<ResolvedTheme>(() => getRenderedTheme());
  const [health, setHealth] = useState<HealthResponse>({
    configured: false,
    provider: 'none',
    model: null,
    storageReady: true,
    encryptionEnabled: true,
    pushSupported: true,
    telegramConfigured: false,
  });
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [assistantSeedPrompt, setAssistantSeedPrompt] = useState<string | null>(null);
  const [userName] = useState<string>(() => {
    try {
      return localStorage.getItem('dp:user-name') || '';
    } catch {
      return '';
    }
  });
  const [entryStage, setEntryStage] = useState<'welcome' | 'auth' | 'onboarding' | 'workspace'>(() => {
    const hasTabParam = Boolean(new URLSearchParams(window.location.search).get('tab'));
    if (hasTabParam) return 'workspace';
    try {
      return localStorage.getItem('dp:entered:v1') === '1' ? 'workspace' : 'welcome';
    } catch {
      return 'welcome';
    }
  });

  const [profiles, setProfiles] = useState<UserProfile[]>([DEFAULT_PROFILE]);
  const [activeProfileId, setActiveProfileId] = useState<string>(() => {
    try {
      return localStorage.getItem('deep-profile:active-profile') || 'personal-default';
    } catch {
      return 'personal-default';
    }
  });

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() => {
    const param = new URLSearchParams(window.location.search).get('tab');
    const valid: WorkspaceTab[] = [
      'universe',
      'ecosystem',
      'insights',
      'dashboard',
      'assessment',
      'studio',
      'mind',
      'voice',
      'life',
      'skills',
      'wear',
      'habits',
      'assistant',
      'goals',
      'calendar',
      'tracker',
      'analytics',
      'reports',
      'relationships',
      'reminders',
      'care',
      'memory',
    ];
    return valid.includes(param as WorkspaceTab) ? (param as WorkspaceTab) : 'landing';
  });

  const [consent, setConsent] = useState<AiConsentRecord>({
    granted: false,
    grantedAt: null,
    revokedAt: null,
  });
  const [answers, setAnswers] = useState<AnswerEntry[]>([]);
  const [fears, setFears] = useState<FearEntry[]>([]);
  const [habitAnswers, setHabitAnswers] = useState<HabitAnswer[]>([]);
  const [habitCravings, setHabitCravings] = useState<HabitCravingLog[]>([]);
  const [habitPlans, setHabitPlans] = useState<HabitActionPlan[]>([]);
  const [reports, setReports] = useState<AnalyticalReport[]>([]);
  const [conversations, setConversations] = useState<AssistantConversation[]>([]);
  const [goals, setGoals] = useState<PersonalGoal[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [checkins, setCheckins] = useState<StateCheckin[]>([]);
  const [reviews, setReviews] = useState<PeriodReview[]>([]);
  const [reminders, setReminders] = useState<ReminderSettings>(DEFAULT_REMINDERS);

  const [crisisSource, setCrisisSource] = useState<string | null>(null);
  const [crisisManualOpen, setCrisisManualOpen] = useState(false);
  const [guideHelpOpen, setGuideHelpOpen] = useState(false);
  const [guideHelpTopicId, setGuideHelpTopicId] = useState<string | null>(null);
  const [guideTourOpen, setGuideTourOpen] = useState(false);
  const [activeScenarioId, setActiveScenarioId] = useState<GuidanceScenarioId | null>(null);
  const [guideActivityTick, setGuideActivityTick] = useState(0);
  const guideUserKey = authStatus?.accountId || activeProfileId || 'local';
  const ringsStorageKey = resolveLifeRingsStorageKey(activeProfileId, authStatus?.accountId);
  const [guideSlice, setGuideSlice] = useState<{ key: string; state: GuideState }>(() => ({
    key: 'local',
    state: loadGuideState('local'),
  }));
  const guideState = guideSlice.key === guideUserKey ? guideSlice.state : loadGuideState(guideUserKey);
  const guideHintsEnabled = guideState.hintsEnabled !== false;
  const updateGuideState = useCallback(
    (updater: (prev: GuideState) => GuideState) => {
      setGuideSlice((curr) => {
        const base = curr.key === guideUserKey ? curr.state : loadGuideState(guideUserKey);
        const next = updater(base);
        if (next === base && curr.key === guideUserKey) return curr;
        return { key: guideUserKey, state: next };
      });
    },
    [guideUserKey]
  );
  const [preHelpTab, setPreHelpTab] = useState<WorkspaceTab>('dashboard');
  const [authHelpOpen, setAuthHelpOpen] = useState(false);
  const [stages, setStages] = useState<Record<AnalysisStageId, StageStateMap>>(createInitialStages);
  const [analysisError, setAnalysisError] = useState<AnalysisErrorState | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const loadEpochRef = useRef(0);

  const [consentDialogOpen, setConsentDialogOpen] = useState(false);
  const [pendingConsentAction, setPendingConsentAction] = useState<(() => void) | null>(null);
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [answersDialogOpen, setAnswersDialogOpen] = useState(false);
  const [universeFocusNodeId, setUniverseFocusNodeId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [serverUnreachable, setServerUnreachable] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [offlineSyncNotice, setOfflineSyncNotice] = useState<string | null>(null);
  const [swUpdateWaiting, setSwUpdateWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => subscribeThemeChanges(setTheme), []);
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void syncLocalOfflineDrafts(activeProfileId).then((res) => {
        if (res.total > 0) {
          setOfflineSyncNotice(
            `Сеть восстановлена: синхронизировано ${res.synced}/${res.total}` +
              (res.conflicts ? `, конфликтов (сохранены локально): ${res.conflicts}` : '') +
              (res.errors ? `, ошибок: ${res.errors}` : '')
          );
          setTimeout(() => setOfflineSyncNotice(null), 6000);
        }
      });
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [activeProfileId]);

  // Load persisted Adaptive UI preferences (SOLO profiles only — CARE intentionally blocks /v2/ui-prefs)
  const activeProfileMode = profiles.find((p) => p.id === activeProfileId)?.mode ?? '';
  useEffect(() => {
    if (activeProfileMode !== 'personal') return;
    apiRequest<{ density?: string; motionMode?: string; highContrast?: boolean; fontScale?: number }>('/v2/ui-prefs')
      .then((prefs) => {
        if (prefs.density) document.documentElement.dataset.uiDensity = prefs.density;
        if (prefs.motionMode) document.documentElement.dataset.uiMotion = prefs.motionMode;
        document.documentElement.dataset.highContrast = prefs.highContrast ? 'true' : 'false';
        if (prefs.fontScale) document.documentElement.style.fontSize = `${Math.round(prefs.fontScale * 16)}px`;
      })
      .catch(() => {});
  }, [activeProfileId, activeProfileMode]);

  useEffect(() => {
    if (isNativeMobile() || !('serviceWorker' in navigator)) return;
    let disposed = false;
    let lastCheck = 0;
    let regRef: ServiceWorkerRegistration | null = null;
    const hadController = Boolean(navigator.serviceWorker.controller);

    const trackInstalling = (sw: ServiceWorker | null) => {
      if (!sw) return;
      sw.addEventListener('statechange', () => {
        if (!disposed && sw.state === 'installed' && navigator.serviceWorker.controller) {
          setSwUpdateWaiting(sw);
        }
      });
    };

    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        if (disposed) return;
        regRef = reg;
        if (reg.waiting && hadController) {
          setSwUpdateWaiting(reg.waiting);
        }
        reg.addEventListener('updatefound', () => trackInstalling(reg.installing));
      })
      .catch(() => {});

    const onVisibility = () => {
      if (document.visibilityState !== 'visible' || !regRef) return;
      const now = Date.now();
      if (now - lastCheck < 60_000) return;
      lastCheck = now;
      regRef.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const refreshHealth = useCallback(() => {
    apiRequest<HealthResponse>('/api/health')
      .then((h) => {
        setHealth(h);
        setServerUnreachable(false);
      })
      .catch(() => {
        setServerUnreachable(true);
      });
  }, []);

  const refreshAuthStatus = useCallback(() => {
    apiRequest<AuthStatus>('/api/auth/status')
      .then((st) => setAuthStatus(st))
      .catch(() => {});
  }, []);

  const refreshProfiles = useCallback(() => {
    const epoch = loadEpochRef.current;
    apiRequest<UserProfile[]>('/api/profiles')
      .then((list) => {
        if (epoch !== loadEpochRef.current) return;
        if (list.length > 0) {
          setProfiles(list);
          setActiveProfileId((prev) => (list.some((p) => p.id === prev) ? prev : list[0].id));
        }
      })
      .catch(() => {});
  }, []);

  const refreshHabitsData = useCallback(async () => {
    const [hAns, hCrav, hPlans] = await Promise.all([
      apiRequest<HabitAnswer[]>('/api/habits/answers'),
      apiRequest<HabitCravingLog[]>('/api/habits/cravings'),
      apiRequest<HabitActionPlan[]>('/api/habits/plans'),
    ]);
    setHabitAnswers(hAns);
    setHabitCravings(hCrav);
    setHabitPlans(hPlans);
  }, []);

  const loadAllProfileData = useCallback(async (pid: string) => {
    const epoch = ++loadEpochRef.current;
    setApiProfileId(pid);
    try {
      const boot = await apiRequest<{
        profileId: string;
        consent: AiConsentRecord;
        answers: AnswerEntry[];
        fears: FearEntry[];
        habitAnswers: HabitAnswer[];
        habitCravings: HabitCravingLog[];
        habitPlans: HabitActionPlan[];
        reports: AnalyticalReport[];
        conversations: AssistantConversation[];
        goals: PersonalGoal[];
        calendarEvents: CalendarEventItem[];
        checkins: StateCheckin[];
        reviews: PeriodReview[];
        reminders: ReminderSettings;
      }>('/api/bootstrap');
      // Discard late responses if user switched profile or logged out mid-flight
      if (epoch !== loadEpochRef.current) return;
      setConsent(boot.consent);
      setAnswers(boot.answers);
      setFears(boot.fears);
      setHabitAnswers(boot.habitAnswers);
      setHabitCravings(boot.habitCravings);
      setHabitPlans(boot.habitPlans);
      setReports(boot.reports);
      setConversations(boot.conversations);
      setGoals(boot.goals);
      setCalendarEvents(boot.calendarEvents);
      setCheckins(boot.checkins);
      setReviews(boot.reviews);
      setReminders(boot.reminders);
      setServerUnreachable(false);
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'NETWORK_ERROR') {
        setServerUnreachable(true);
      }
      // Keep graceful defaults if server is locked or temporarily restarting
    }
  }, []);

  const clearPrivateReactState = useCallback((preserveDrafts = false) => {
    loadEpochRef.current += 1;
    setProfiles([DEFAULT_PROFILE]);
    setActiveProfileId('personal-default');
    setApiProfileId('personal-default');
    setConsent({ granted: false, grantedAt: null, revokedAt: null });
    setAnswers([]);
    setFears([]);
    setHabitAnswers([]);
    setHabitCravings([]);
    setHabitPlans([]);
    setReports([]);
    setConversations([]);
    setGoals([]);
    setCalendarEvents([]);
    setCheckins([]);
    setReviews([]);
    setReminders(DEFAULT_REMINDERS);
    setUniverseFocusNodeId(null);
    setGuideTourOpen(false);
    setGuideHelpOpen(false);
    try {
      localStorage.removeItem('deep-profile:active-profile');
    } catch {}
    // Preserve unsaved drafts across 401 session expiry; wipe them on explicit logout.
    if (!preserveDrafts) {
      clearAllProfileDrafts();
    }
  }, []);

  useEffect(() => {
    setOnAuthRequired((expired) => {
      clearPrivateReactState(Boolean(expired));
      if (expired) setSessionExpired(true);
      void refreshAuthStatus();
    });
    return () => setOnAuthRequired(null);
  }, [clearPrivateReactState, refreshAuthStatus]);

  // Mount-once health & auth probe (avoids duplicate pre-auth hydration loops)
  useEffect(() => {
    refreshHealth();
    refreshAuthStatus();
  }, [refreshHealth, refreshAuthStatus]);

  // Auth-gated hydration: wait until authStatus is known before calling private endpoints
  useEffect(() => {
    if (authStatus === null) return;
    if (authStatus.hasAccount && !authStatus.authenticated) return;
    refreshProfiles();
    void loadAllProfileData(activeProfileId);
  }, [activeProfileId, authStatus?.hasAccount, authStatus?.authenticated, refreshProfiles, loadAllProfileData]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0] || DEFAULT_PROFILE,
    [profiles, activeProfileId]
  );

  const totalQuestions = useMemo(
    () => getAllAssessmentQuestions(activeProfile.ageGroup).length,
    [activeProfile.ageGroup]
  );

  const switchTab = useCallback((tab: WorkspaceTab, options?: { skipHistory?: boolean }) => {
    navigateWithTransition(() => {
      setActiveTab(tab);
    }, 'forward');
    if (!options?.skipHistory && typeof window !== 'undefined' && window.history?.pushState) {
      try {
        const nextUrl = new URL(window.location.href);
        if (tab === 'landing') nextUrl.searchParams.delete('tab');
        else nextUrl.searchParams.set('tab', tab);
        const rel = `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;
        const cur = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        if (rel !== cur) {
          window.history.pushState({ tab }, '', rel);
        }
      } catch {
        // Ignore history API errors inside restricted WebViews
      }
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  useEffect(() => {
    const validTabs: WorkspaceTab[] = [
      'landing', 'universe', 'ecosystem', 'insights', 'dashboard', 'assessment',
      'studio', 'mind', 'voice', 'life', 'skills', 'wear', 'habits', 'assistant',
      'goals', 'calendar', 'tracker', 'analytics', 'reports', 'relationships',
      'reminders', 'care', 'memory', 'crisis',
    ];
    const onPopState = () => {
      const param = new URLSearchParams(window.location.search).get('tab');
      const nextTab: WorkspaceTab = validTabs.includes(param as WorkspaceTab) ? (param as WorkspaceTab) : 'landing';
      switchTab(nextTab, { skipHistory: true });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [switchTab]);

  const handleToggleTheme = () => {
    setTheme(toggleColorScheme());
  };

  const handleSwitchProfile = (pid: string) => {
    loadEpochRef.current += 1;
    setApiProfileId(pid);
    setActiveProfileId(pid);
    try {
      localStorage.setItem('deep-profile:active-profile', pid);
    } catch {
      // Ignore storage failures
    }
  };

  const requestConsentWithCallback = (onGranted?: () => void) => {
    setPendingConsentAction(() => onGranted || null);
    setConsentDialogOpen(true);
  };

  const handleSetConsent = async (granted: boolean) => {
    const updated = await apiRequest<AiConsentRecord>('/api/consent', {
      method: 'POST',
      body: JSON.stringify({ granted }),
    });
    setConsent(updated);
    setConsentDialogOpen(false);
    if (granted && pendingConsentAction) {
      const fn = pendingConsentAction;
      setPendingConsentAction(null);
      fn();
    } else {
      setPendingConsentAction(null);
    }
  };

  const startReportAnalysis = useCallback(async () => {
    if (!consent.granted) {
      requestConsentWithCallback(() => void startReportAnalysis());
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setStages(createInitialStages());
    setAnalysisError(null);
    switchTab('analyzing');

    let currentStage: AnalysisStageId = 'systematize';
    let completed = false;

    try {
      const tok = getApiAuthToken();
      const res = await fetch(buildApiUrl('/api/report/analyze'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-profile-id': getApiProfileId(),
          ...(tok ? { 'x-auth-token': tok } : {}),
        },
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        setStages((p) => ({ ...p, [currentStage]: { state: 'error' } }));
        setAnalysisError({
          stage: currentStage,
          code: `HTTP_${res.status}`,
          message: 'Сервер не смог запустить анализ отчёта.',
          hint: 'Проверьте подключение к серверу и настройки ИИ.',
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() || '';

        for (const chunk of chunks) {
          for (const line of chunk.split('\n')) {
            if (!line.startsWith('data: ')) continue;
            const raw = line.slice(6).trim();
            if (!raw) continue;
            let evt: AnalysisStreamEvent;
            try {
              evt = JSON.parse(raw) as AnalysisStreamEvent;
            } catch {
              continue;
            }

            if (evt.type === 'stage') {
              currentStage = evt.stage;
              setStages((prev) => ({
                ...prev,
                [evt.stage]: {
                  state: evt.status === 'running' ? 'running' : 'completed',
                  detail: evt.detail ?? prev[evt.stage]?.detail,
                },
              }));
            } else if (evt.type === 'complete') {
              completed = true;
              setReports((prev) => [evt.report, ...prev]);
              switchTab('reports');
              return;
            } else if (evt.type === 'error') {
              setStages((prev) => ({ ...prev, [evt.stage]: { state: 'error' } }));
              setAnalysisError({
                stage: evt.stage,
                code: evt.code,
                message: evt.message,
                hint: evt.hint,
              });
              return;
            }
          }
        }
      }

      if (!completed) {
        setStages((prev) => ({ ...prev, [currentStage]: { state: 'error' } }));
        setAnalysisError({
          stage: currentStage,
          code: 'STREAM_INTERRUPTED',
          message: 'Поток анализа завершился до готовности документа.',
          hint: 'Повторите запуск анализа.',
        });
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setStages((prev) => ({ ...prev, [currentStage]: { state: 'error' } }));
      setAnalysisError({
        stage: currentStage,
        code: 'NETWORK_ERROR',
        message: 'Потеряно соединение с сервером.',
        hint: 'Проверьте доступность сервера и повторите попытку.',
      });
    }
  }, [consent.granted, switchTab]);

  const handleAddCalendarTask = async (title: string, notes = '', goalId?: string) => {
    const today = toLocalIsoDate();
    await apiRequest('/api/calendar', {
      method: 'POST',
      body: JSON.stringify({
        title,
        notes,
        kind: goalId ? 'goal_step' : 'exercise',
        date: today,
        recurrence: 'none',
        goalId,
      }),
    });
    const list = await apiRequest<CalendarEventItem[]>('/api/calendar');
    setCalendarEvents(list);
  };

  const handleCreateGoal = async (title: string, category: string) => {
    await apiRequest('/api/goals', {
      method: 'POST',
      body: JSON.stringify({ title, category, description: '' }),
    });
    const list = await apiRequest<PersonalGoal[]>('/api/goals');
    setGoals(list);
    switchTab('goals');
  };

  const handleUpdateCadence = async (cadence: CheckinCadence) => {
    const saved = await apiRequest<ReminderSettings>('/api/reminders', {
      method: 'PUT',
      body: JSON.stringify({ cadence }),
    });
    setReminders(saved);
  };

  const handleWipeAllData = async (opts?: { currentPassword?: string; deleteAccount?: boolean }) => {
    await apiRequest('/api/data/wipe', {
      method: 'DELETE',
      body: JSON.stringify({
        currentPassword: opts?.currentPassword,
        deleteAccount: Boolean(opts?.deleteAccount),
      }),
    });
    setDeleteDialogOpen(false);
    if (opts?.deleteAccount) {
      setApiAuthToken(null);
      setEntryStage('welcome');
      refreshAuthStatus();
      return;
    }
    await loadAllProfileData(activeProfileId);
    switchTab('landing');
  };

  const handleCrisis = (source: string) => {
    setCrisisManualOpen(false);
    setCrisisSource(source);
    switchTab('crisis');
  };

  const handleOpenHelp = () => {
    if (activeTab !== 'crisis') setPreHelpTab(activeTab);
    setCrisisManualOpen(true);
    setCrisisSource(null);
    switchTab('crisis');
  };

  const handleLockSession = async () => {
    setGuideTourOpen(false);
    setGuideHelpOpen(false);
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await clearSensitiveClientCacheOnLogout();
    clearPrivateReactState();
    try {
      localStorage.removeItem('dp:entered:v1');
    } catch {}
    setEntryStage('welcome');
    refreshAuthStatus();
  };

  const handleSignOutToWelcome = () => {
    setGuideTourOpen(false);
    setGuideHelpOpen(false);
    try {
      localStorage.removeItem('dp:entered:v1');
    } catch {}
    setEntryStage('welcome');
  };

  const handleStartOnboarding = () => {
    if (authStatus && !authStatus.authenticated && (authStatus.hasAccount || !authStatus.singleUserDemoMode)) {
      setEntryStage('auth');
      return;
    }
    if (guideState.status === 'COMPLETED' || guideState.status === 'SKIPPED') {
      setEntryStage('workspace');
      return;
    }
    setEntryStage('onboarding');
  };

  // Load per-user guide state cleanly whenever account/profile changes (no cross-user overwrite race)
  const [guideHydratedKey, setGuideHydratedKey] = useState<string | null>(null);
  useEffect(() => {
    setGuideSlice((curr) => (curr.key === guideUserKey ? curr : { key: guideUserKey, state: loadGuideState(guideUserKey) }));
    setGuideHydratedKey(null);
  }, [guideUserKey]);

  // Cross-device sync: hydrate ANDROMEDA GUIDE progress from server with conflict-preserving union merge
  useEffect(() => {
    if (entryStage !== 'workspace' && entryStage !== 'onboarding') return;
    let cancelled = false;
    const targetKey = guideUserKey;
    void apiRequest<{ exists?: boolean; state?: Partial<GuideState> | null }>('/api/guide/state')
      .then((res) => {
        if (cancelled) return;
        if (res?.exists && res.state) {
          setGuideSlice((curr) => {
            const base = curr.key === targetKey ? curr.state : loadGuideState(targetKey);
            return { key: targetKey, state: mergeGuideStates(base, res.state!) };
          });
        }
        setGuideHydratedKey(targetKey);
      })
      .catch(() => {
        if (!cancelled) {
          setGuideHydratedKey(targetKey);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [entryStage, guideUserKey]);

  // Persist per-user guide state locally AND debounce-sync to server (never stores personal diary text)
  useEffect(() => {
    if (guideSlice.key !== guideUserKey) return;
    saveGuideState(guideUserKey, guideSlice.state);
    if (guideHydratedKey !== guideUserKey) return;
    if (entryStage !== 'workspace' && entryStage !== 'onboarding') return;
    const payload = guideSlice.state;
    if (Date.parse(payload.updatedAt || '') <= 0) return;
    const timer = window.setTimeout(() => {
      const clientOpId = `${guideUserKey}:${payload.updatedAt}`;
      void apiRequest('/api/guide/state', {
        method: 'PUT',
        body: JSON.stringify({ ...payload, clientOpId }),
      }).catch(() => {
        // Offline-safe: stays saved in localStorage and syncs on next reconnect/update
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [entryStage, guideHydratedKey, guideUserKey, guideSlice, isOnline]);

  // Keep guide state synchronized across browser tabs for the same account
  useEffect(() => {
    const targetStorageKey = buildGuideStorageKey(guideUserKey);
    const onStorage = (e: StorageEvent) => {
      if (e.key === targetStorageKey) {
        setGuideSlice({ key: guideUserKey, state: loadGuideState(guideUserKey) });
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [guideUserKey]);

  // Close guide overlays if user is locked out or leaves the workspace
  useEffect(() => {
    if (entryStage !== 'workspace') {
      setGuideTourOpen(false);
      setGuideHelpOpen(false);
      setActiveScenarioId(null);
    }
  }, [entryStage]);

  // Android hardware back button: dismiss overlays cleanly before returning to landing
  useEffect(() => {
    return initNativeBackHandler(() => {
      if (activeScenarioId) { setActiveScenarioId(null); return true; }
      if (guideHelpOpen) { setGuideHelpOpen(false); return true; }
      if (guideTourOpen) { setGuideTourOpen(false); return true; }
      if (consentDialogOpen) { setPendingConsentAction(null); setConsentDialogOpen(false); return true; }
      if (aiSettingsOpen) { setAiSettingsOpen(false); return true; }
      if (deleteDialogOpen) { setDeleteDialogOpen(false); return true; }
      if (answersDialogOpen) { setAnswersDialogOpen(false); return true; }
      if (entryStage === 'workspace' && activeTab !== 'landing') { switchTab('landing'); return true; }
      return false;
    });
  }, [activeTab, aiSettingsOpen, answersDialogOpen, consentDialogOpen, deleteDialogOpen, entryStage, guideHelpOpen, guideTourOpen, switchTab]);

  // Listen to real sphere/entry creations inside LifeRingsOverlay (scoped to current user's storage key)
  useEffect(() => {
    const onAct = (ev: Event) => {
      const detail = (ev as CustomEvent<{ storageKey?: string }>).detail;
      if (detail?.storageKey && detail.storageKey !== ringsStorageKey) return;
      setGuideActivityTick((n) => n + 1);
    };
    window.addEventListener('dp:guide-activity', onAct);
    return () => window.removeEventListener('dp:guide-activity', onAct);
  }, [ringsStorageKey]);

  // Adaptive milestone sync from real user actions & visited modules (strictly scoped to active account/profile)
  useEffect(() => {
    if (entryStage !== 'workspace') return;
    const { spheres, entries } = countLocalLifeRings(ringsStorageKey);
    const visitTab: GuideTargetTab[] = [];
    if (activeTab === 'universe' || activeTab === 'assistant' || activeTab === 'calendar' || activeTab === 'tracker' || activeTab === 'relationships' || activeTab === 'memory' || activeTab === 'care') {
      visitTab.push(activeTab);
    }
    updateGuideState((prev) =>
      syncAdaptiveMilestones(prev, {
        spheresCount: spheres,
        entriesCount: entries + answers.length + checkins.length,
        conversationsCount: conversations.length,
        visitedTabs: visitTab,
      })
    );
  }, [activeTab, answers.length, checkins.length, conversations.length, entryStage, guideActivityTick, ringsStorageKey, updateGuideState]);

  const handleDismissGuideHint = useCallback((hintId: GuideHintId) => {
    updateGuideState((prev) => dismissGuideHint(prev, hintId));
  }, [updateGuideState]);

  const handleToggleGuideHints = useCallback((enabled: boolean) => {
    updateGuideState((prev) => setGuideHintsEnabled(prev, enabled));
  }, [updateGuideState]);

  const handleSelectGuidanceLevel = useCallback((level: GuidanceLevel) => {
    updateGuideState((prev) => setGuidanceLevel(prev, level));
  }, [updateGuideState]);

  const handleOpenScenario = useCallback((scenarioId: GuidanceScenarioId, version: number) => {
    setGuideHelpOpen(false);
    updateGuideState((prev) => startScenario(prev, scenarioId, version));
    setActiveScenarioId(scenarioId);
  }, [updateGuideState]);

  const handleOpenHelpTopic = useCallback((topicId?: string) => {
    setGuideHelpTopicId(topicId || null);
    setGuideHelpOpen(true);
  }, []);

  const handleStartGuidedTour = useCallback(() => {
    setGuideHelpOpen(false);
    updateGuideState((prev) => setGuideTourStatus(prev, 'IN_PROGRESS', 0));
    try { localStorage.setItem('dp:entered:v1', '1'); } catch {}
    setEntryStage('workspace');
    switchTab('universe');
    setGuideTourOpen(true);
  }, [switchTab, updateGuideState]);

  const handleResumeGuidedTour = useCallback(() => {
    setGuideHelpOpen(false);
    try { localStorage.setItem('dp:entered:v1', '1'); } catch {}
    setEntryStage('workspace');
    setGuideTourOpen(true);
  }, []);

  const handleSkipGuidedTour = useCallback(() => {
    setGuideTourOpen(false);
    updateGuideState((prev) => setGuideTourStatus(prev, 'SKIPPED'));
    try { localStorage.setItem('dp:onboarded:v1', '1'); } catch {}
  }, [updateGuideState]);

  const handleCompleteGuidedTour = useCallback(() => {
    setGuideTourOpen(false);
    updateGuideState((prev) => setGuideTourStatus(prev, 'COMPLETED', 0));
    try { localStorage.setItem('dp:onboarded:v1', '1'); localStorage.setItem('dp:entered:v1', '1'); } catch {}
  }, [updateGuideState]);

  const handleNavigateGuideTab = useCallback((tab: GuideTargetTab) => {
    updateGuideState((prev) => markGuideFeatureVisited(prev, tab));
    switchTab(tab);
  }, [switchTab, updateGuideState]);

  const lockedOut = Boolean(authStatus && !authStatus.authenticated && (authStatus.hasAccount || !authStatus.singleUserDemoMode));

  if (entryStage === 'auth' || (lockedOut && entryStage !== 'welcome')) {
    if (authHelpOpen) {
      return (
        <CrisisScreen
          profile={activeProfile}
          sourceLabel="Экстренная помощь"
          manualOpen
          onAcknowledgeSafe={() => setAuthHelpOpen(false)}
        />
      );
    }
    if (authStatus) {
      return (
        <AuthGate
          authStatus={authStatus}
          onOpenHelp={() => setAuthHelpOpen(true)}
          onAuthenticated={(st) => {
            setAuthStatus(st);
            const allowed = st.allowedProfileIds || [];
            const fallbackPid = allowed[0];
            const nextPid = fallbackPid && !allowed.includes(activeProfileId) ? fallbackPid : activeProfileId;
            if (nextPid !== activeProfileId) {
              setActiveProfileId(nextPid);
              setApiProfileId(nextPid);
              try { localStorage.setItem('deep-profile:active-profile', nextPid); } catch {}
            }
            refreshHealth();
            refreshProfiles();
            void loadAllProfileData(nextPid);
            try {
              const targetGuideKey = st.accountId || nextPid || 'local';
              const userGuide = loadGuideState(targetGuideKey);
              setGuideSlice({ key: targetGuideKey, state: userGuide });
              const isNewUser = st.accountId
                ? userGuide.status === 'NOT_STARTED'
                : userGuide.status === 'NOT_STARTED' && localStorage.getItem('dp:onboarded:v1') !== '1';
              if (isNewUser) {
                setEntryStage('onboarding');
              } else {
                localStorage.setItem('dp:entered:v1', '1');
                setEntryStage('workspace');
              }
            } catch {
              setEntryStage('onboarding');
            }
          }}
        />
      );
    }
  }

  if (entryStage === 'welcome') {
    return (
      <WelcomeSiteView
        hasAccount={Boolean(authStatus?.hasAccount)}
        onStartOnboarding={handleStartOnboarding}
        onSignIn={() => {
          if (authStatus && !authStatus.authenticated && (authStatus.hasAccount || !authStatus.singleUserDemoMode)) {
            setEntryStage('auth');
          } else {
            let onboarded = false;
            try {
              onboarded = localStorage.getItem('dp:onboarded:v1') === '1';
              if (onboarded) localStorage.setItem('dp:entered:v1', '1');
            } catch {}
            setEntryStage(onboarded ? 'workspace' : 'onboarding');
          }
        }}
      />
    );
  }

  if (entryStage === 'onboarding') {
    return (
      <WelcomeExperience
        onStartTour={handleStartGuidedTour}
        onSkipToWorkspace={(preferredTab?: StartDirectionTab) => {
          updateGuideState((prev) => setGuideTourStatus(prev, 'SKIPPED'));
          try {
            localStorage.setItem('dp:onboarded:v1', '1');
            localStorage.setItem('dp:entered:v1', '1');
          } catch {}
          setEntryStage('workspace');
          switchTab(preferredTab || 'universe');
        }}
      />
    );
  }

  return (
    <>
      <Header
        activeTab={activeTab}
        theme={theme}
        profile={activeProfile}
        aiConfigured={health.configured}
        authStatus={authStatus}
        onSelectTab={switchTab}
        onToggleTheme={handleToggleTheme}
        onOpenAiSettings={() => setAiSettingsOpen(true)}
        onLockSession={() => void handleLockSession()}
        onOpenGuide={() => handleOpenHelpTopic()}
        onOpenHelp={handleOpenHelp}
        onSignOutToWelcome={handleSignOutToWelcome}
      />

      {!isOnline && (
        <div role="status" aria-live="polite" style={{ background: 'rgba(255, 255, 255, 0.08)', borderBottom: '1px solid rgba(255, 255, 255, 0.2)', padding: '8px 16px', textAlign: 'center', fontSize: 13 }}>
          Нет подключения к сети. Черновики сохранятся локально и отправятся, когда связь вернётся.
        </div>
      )}
      {isOnline && serverUnreachable && (
        <div role="alert" style={{ background: 'rgba(255, 255, 255, 0.07)', borderBottom: '1px solid rgba(255, 255, 255, 0.22)', padding: '8px 16px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontSize: 13 }}>
          <span>Сервер временно недоступен. Данные в безопасности — попробуй обновить через минуту.</span>
          <button
            type="button"
            className="icon-pill-btn"
            style={{ minHeight: 34 }}
            onClick={() => {
              refreshHealth();
              refreshAuthStatus();
              refreshProfiles();
            }}
          >
            Повторить
          </button>
        </div>
      )}
      {sessionExpired && !authStatus?.authenticated && (
        <div role="status" aria-live="polite" style={{ background: 'rgba(255, 255, 255, 0.08)', borderBottom: '1px solid rgba(255, 255, 255, 0.22)', padding: '8px 16px', textAlign: 'center', fontSize: 13 }}>
          Сессия истекла — войди снова, чтобы продолжить.
        </div>
      )}
      {isOnline && !serverUnreachable && offlineSyncNotice && (
        <div role="status" aria-live="polite" style={{ background: 'rgba(255, 255, 255, 0.06)', borderBottom: '1px solid rgba(255, 255, 255, 0.18)', padding: '6px 16px', textAlign: 'center', fontSize: 13 }}>
          {offlineSyncNotice}
        </div>
      )}
      {swUpdateWaiting && !isNativeMobile() && (
        <div role="status" aria-live="polite" style={{ background: 'rgba(255, 255, 255, 0.08)', borderBottom: '1px solid rgba(255, 255, 255, 0.22)', padding: '8px 16px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontSize: 13 }}>
          <span>Доступна обновлённая версия ANDROMEDA.</span>
          <button
            type="button"
            className="btn-secondary"
            style={{ minHeight: 36, padding: '4px 12px', fontSize: 12 }}
            onClick={() => {
              const onCtrlChange = () => window.location.reload();
              navigator.serviceWorker?.addEventListener('controllerchange', onCtrlChange, { once: true });
              swUpdateWaiting.postMessage({ type: 'SKIP_WAITING' });
              setSwUpdateWaiting(null);
            }}
          >
            Обновить
          </button>
        </div>
      )}

      {guideState.status === 'IN_PROGRESS' && !guideTourOpen && activeTab !== 'crisis' && (
        <div className="guide-resume-pill" role="status" aria-live="polite">
          <span>Знакомство с ANDROMEDA приостановлено · шаг {Math.min(6, guideState.tourStep + 1)}/6</span>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="guide-btn-secondary" style={{ minHeight: 36, padding: '0.25rem 0.85rem', fontSize: '0.8rem' }} onClick={handleResumeGuidedTour}>
              Продолжить знакомство
            </button>
            <button type="button" className="guide-link-btn" style={{ minHeight: 36 }} onClick={handleSkipGuidedTour}>
              Пропустить
            </button>
          </div>
        </div>
      )}

      {activeTab === 'landing' && (
        <LandingView
          answeredCount={answers.length}
          totalQuestions={totalQuestions}
          hasReports={reports.length > 0}
          hasConversations={conversations.length > 0}
          onStartResearch={() => switchTab('assessment')}
          onResumeResearch={() => switchTab('assessment')}
          onOpenCalendar={() => switchTab('calendar')}
          onOpenAssistant={(seedPrompt) => {
            if (seedPrompt) setAssistantSeedPrompt(seedPrompt);
            switchTab('assistant');
          }}
          onOpenDashboard={() => switchTab('dashboard')}
          onOpenHabits={() => switchTab('habits')}
          onOpenUniverse={() => switchTab('universe')}
          onOpenDuo={() => switchTab('relationships')}
          userName={userName}
          onOpenGuide={() => handleOpenHelpTopic()}
          inspectorHintDismissed={!guideHintsEnabled || Boolean(guideState.hintsDismissed.inspector_intro)}
          onDismissInspectorHint={() => handleDismissGuideHint('inspector_intro')}
        />
      )}

      {activeTab !== 'landing' && activeTab !== 'crisis' && (
        <ErrorBoundary key={activeTab} label={activeTab}>
        {activeTab !== 'universe' && activeTab !== 'analyzing' && (
          <ModuleGuideBar
            activeTab={activeTab}
            guidanceLevel={getEffectiveGuidanceLevel(guideState)}
            hintsEnabled={guideHintsEnabled}
            scenarioProgress={guideState.scenarioProgress}
            onOpenScenario={handleOpenScenario}
            onOpenHelp={() => handleOpenHelpTopic()}
          />
        )}
        {activeTab === 'universe' && guideHintsEnabled && (
          <div className="g6-bar g6-bar--minimal" style={{ position: 'fixed', left: '0.75rem', bottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))', width: 'auto', zIndex: 90, margin: 0 }}>
            <button
              type="button"
              className="g6-chip-btn"
              onClick={() => handleOpenScenario('solo_first_space', 1)}
            >
              ? Гид по Вселенной
            </button>
          </div>
        )}
        <Suspense
          fallback={
            <main className="page-shell">
              <p className="muted-text">Загрузка раздела...</p>
            </main>
          }
        >
          {activeTab === 'universe' && (
            <UniverseView
              profileId={activeProfile.id}
              ringsStorageKey={ringsStorageKey}
              theme={theme}
              aiConfigured={health.configured}
              consentGranted={consent.granted}
              onRequestConsent={() => requestConsentWithCallback()}
              onOpenAiSettings={() => setAiSettingsOpen(true)}
              onOpenInsightCenter={() => switchTab('insights')}
              initialFocusNodeId={universeFocusNodeId}
              guideHintsEnabled={guideHintsEnabled}
              guideHintsDismissed={guideState.hintsDismissed}
              onDismissGuideHint={handleDismissGuideHint}
            />
          )}

          {activeTab === 'ecosystem' && <EcosystemHubView />}
          {activeTab === 'insights' && (
            <InsightCenterView
              mode="solo"
              onOpenUniverseNode={(nodeId) => {
                setUniverseFocusNodeId(nodeId);
                switchTab('universe');
              }}
            />
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              checkins={checkins}
              events={calendarEvents}
              goals={goals}
              reviews={reviews}
              reports={reports}
              reminders={reminders}
              habitAnswers={habitAnswers}
              habitCravings={habitCravings}
              answeredCount={answers.length}
              totalQuestions={totalQuestions}
              guideState={guideState}
              onOpenScenario={handleOpenScenario}
              onNavigate={switchTab}
            />
          )}

          {activeTab === 'mind' && (
            <MindMapView
              profileId={activeProfile.id}
              checkins={checkins}
              consentGranted={consent.granted}
              onRequestConsent={() => requestConsentWithCallback()}
            />
          )}

          {activeTab === 'studio' && (
            <AssessmentStudioView
              profileId={activeProfile.id}
              consentGranted={consent.granted}
              onRequestConsent={() => requestConsentWithCallback()}
              onAddStepToCalendar={(t, n) => void handleAddCalendarTask(t, n)}
              onCrisisDetected={handleCrisis}
            />
          )}

          {activeTab === 'voice' && (
            <VoiceView
              profileId={activeProfile.id}
              consentGranted={consent.granted}
              onRequestConsent={() => requestConsentWithCallback()}
              onCrisisDetected={handleCrisis}
            />
          )}

          {activeTab === 'life' && (
            <LifeView
              profileId={activeProfile.id}
              checkins={checkins}
              goals={goals}
            />
          )}

          {activeTab === 'skills' && (
            <SkillsView
              profileId={activeProfile.id}
              onAddExerciseToCalendar={(t, n) => void handleAddCalendarTask(t, n)}
            />
          )}

          {activeTab === 'wear' && (
            <WearView
              profileId={activeProfile.id}
              checkins={checkins}
            />
          )}

          {activeTab === 'relationships' && (
            <RelationshipsView
              profile={activeProfile}
              consentGranted={consent.granted}
              onRequestConsent={() => requestConsentWithCallback()}
              onCrisisDetected={handleCrisis}
              guideHintDismissed={true}
              onDismissGuideHint={() => handleDismissGuideHint('duo_intro')}
            />
          )}

          {activeTab === 'habits' && (
            <HabitsView
              habitAnswers={habitAnswers}
              cravings={habitCravings}
              plans={habitPlans}
              psychAnswers={answers}
              consentGranted={consent.granted}
              onHabitsChanged={() => void refreshHabitsData()}
              onAddStepToCalendar={(t, n) => void handleAddCalendarTask(t, n)}
              onRequestConsent={() => requestConsentWithCallback()}
              onCrisisDetected={handleCrisis}
            />
          )}

          {activeTab === 'assessment' && (
            <AssessmentView
              key={activeProfile.id}
              profile={activeProfile}
              answers={answers}
              fears={fears}
              aiConfigured={health.configured}
              consentGranted={consent.granted}
              onAnswerSaved={(entry) =>
                setAnswers((prev) => {
                  const filtered = prev.filter((a) => a.questionId !== entry.questionId);
                  return [...filtered, entry];
                })
              }
              onFearsSaved={setFears}
              onRequestConsent={() => requestConsentWithCallback()}
              onCrisisDetected={handleCrisis}
              onStartReportAnalysis={() => void startReportAnalysis()}
              onOpenAllAnswers={() => setAnswersDialogOpen(true)}
              onPauseToDashboard={() => switchTab('dashboard')}
            />
          )}

          {activeTab === 'analyzing' && (
            <AnalysisView
              stages={stages}
              error={analysisError}
              onRetry={() => void startReportAnalysis()}
              onOpenAiSettings={() => setAiSettingsOpen(true)}
              onRequestConsent={() => requestConsentWithCallback(() => void startReportAnalysis())}
              onBackToAssessment={() => switchTab('assessment')}
            />
          )}

          {activeTab === 'reports' && (
            <ReportView
              reports={reports}
              onStartNewAnalysis={() => void startReportAnalysis()}
              onExportPdf={() => window.print()}
              onOpenAllAnswers={() => setAnswersDialogOpen(true)}
              onOpenDeleteConfirm={() => setDeleteDialogOpen(true)}
              onOpenAssistant={() => switchTab('assistant')}
              onAddPlanStepToCalendar={(step) => void handleAddCalendarTask(step.title, step.rationale)}
            />
          )}

          {activeTab === 'assistant' && (
            <AssistantView
              key={activeProfile.id}
              profile={activeProfile}
              conversations={conversations}
              answersCount={answers.length}
              habitsCount={habitAnswers.length}
              goalsCount={goals.length}
              checkinsCount={checkins.length}
              aiConfigured={health.configured}
              consentGranted={consent.granted}
              onConversationsChanged={() =>
                void apiRequest<AssistantConversation[]>('/api/assistant/conversations').then(setConversations)
              }
              onAddStepToCalendar={(t, n) => void handleAddCalendarTask(t, n)}
              onCreateGoalFromAssistant={(t, c) => void handleCreateGoal(t, c)}
              onRequestConsent={() => requestConsentWithCallback()}
              onOpenAiSettings={() => setAiSettingsOpen(true)}
              onCrisisDetected={handleCrisis}
              initialPrompt={assistantSeedPrompt}
              onConsumeInitialPrompt={() => setAssistantSeedPrompt(null)}
              guideHintDismissed={true}
              onDismissGuideHint={handleDismissGuideHint}
              onOpenHelpTopic={(id) => handleOpenHelpTopic(id)}
            />
          )}

          {activeTab === 'goals' && (
            <GoalsView
              key={activeProfile.id}
              goals={goals}
              consentGranted={consent.granted}
              onGoalsChanged={() => void apiRequest<PersonalGoal[]>('/api/goals').then(setGoals)}
              onAddStepToCalendar={(t, gid) => void handleAddCalendarTask(t, 'Шаг к цели', gid)}
              onRequestConsent={() => requestConsentWithCallback()}
            />
          )}

          {activeTab === 'calendar' && (
            <CalendarView
              events={calendarEvents}
              goals={goals}
              consentGranted={consent.granted}
              onEventsChanged={() => void apiRequest<CalendarEventItem[]>('/api/calendar').then(setCalendarEvents)}
              onRequestConsent={() => requestConsentWithCallback()}
              guideHintDismissed={true}
              onDismissGuideHint={handleDismissGuideHint}
            />
          )}

          {activeTab === 'tracker' && (
            <TrackerView
              checkins={checkins}
              reviews={reviews}
              reminderSettings={reminders}
              consentGranted={consent.granted}
              onCheckinsChanged={() => {
                void apiRequest<StateCheckin[]>('/api/checkins').then(setCheckins);
                void apiRequest<CalendarEventItem[]>('/api/calendar').then(setCalendarEvents);
              }}
              onReviewsChanged={() => void apiRequest<PeriodReview[]>('/api/reviews').then(setReviews)}
              onCadenceChanged={(c) => void handleUpdateCadence(c)}
              onCrisisDetected={handleCrisis}
              onRequestConsent={() => requestConsentWithCallback()}
              guideHintDismissed={true}
              onDismissGuideHint={handleDismissGuideHint}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsView
              checkins={checkins}
              goals={goals}
              events={calendarEvents}
              habitAnswers={habitAnswers}
              habitCravings={habitCravings}
              reports={reports}
              reviews={reviews}
              onOpenTracker={() => switchTab('tracker')}
            />
          )}

          {activeTab === 'reminders' && (
            <RemindersView
              profileId={activeProfile.id}
              settings={reminders}
              onSettingsChanged={setReminders}
            />
          )}

          {activeTab === 'care' && activeProfile.mode === 'care' && (
            <CareModeView
              profile={activeProfile}
              onProfileUpdated={refreshProfiles}
              onCrisisTriggered={handleCrisis}
              guideHintDismissed={true}
              onDismissGuideHint={() => handleDismissGuideHint('care_intro')}
            />
          )}

          {activeTab === 'memory' && (
            <MemoryView
              profiles={profiles}
              activeProfile={activeProfile}
              consent={consent}
              answers={answers}
              authStatus={authStatus}
              aiConfigured={health.configured}
              minorsCareEnabled={Boolean(health.minorsCareEnabled)}
              onSwitchProfile={handleSwitchProfile}
              onProfilesChanged={refreshProfiles}
              onConsentToggle={(g) => void handleSetConsent(g)}
              onAnswersChanged={() => void apiRequest<AnswerEntry[]>('/api/answers').then(setAnswers)}
              onAuthChanged={setAuthStatus}
              onOpenAiSettings={() => setAiSettingsOpen(true)}
              onOpenCareTab={() => switchTab('care')}
              onOpenDeleteConfirm={() => setDeleteDialogOpen(true)}
              guideState={guideState}
              onNavigateGuideTab={handleNavigateGuideTab}
              onOpenHelpCenter={() => handleOpenHelpTopic()}
              onReplayTour={handleStartGuidedTour}
              onToggleHintsEnabled={handleToggleGuideHints}
              onSelectGuidanceLevel={handleSelectGuidanceLevel}
            />
          )}
        </Suspense>
        </ErrorBoundary>
      )}

      <GuidedTour
        open={guideTourOpen}
        stepIndex={guideState.tourStep}
        guideState={guideState}
        onChangeStep={(idx) => updateGuideState((prev) => setGuideTourStatus(prev, 'IN_PROGRESS', idx))}
        onNavigateTab={handleNavigateGuideTab}
        onSkip={handleSkipGuidedTour}
        onComplete={handleCompleteGuidedTour}
      />

      <HelpCenter
        open={guideHelpOpen}
        initialTopicId={guideHelpTopicId}
        guideState={guideState}
        aiConfigured={health.configured}
        consentGranted={consent.granted}
        onClose={() => setGuideHelpOpen(false)}
        onNavigateTab={handleNavigateGuideTab}
        onStartTour={handleStartGuidedTour}
        onOpenCrisisHelp={handleOpenHelp}
        onToggleHintsEnabled={handleToggleGuideHints}
        onSelectGuidanceLevel={handleSelectGuidanceLevel}
        onOpenScenario={handleOpenScenario}
        onRequestConsent={() => requestConsentWithCallback()}
      />

      <GuidanceStepPlayer
        scenarioId={activeScenarioId}
        progress={activeScenarioId ? guideState.scenarioProgress?.[activeScenarioId] : undefined}
        aiConfigured={health.configured}
        consentGranted={consent.granted}
        onRequestConsent={() => requestConsentWithCallback()}
        onAdvance={(id, idx, ver, total) => updateGuideState((prev) => advanceScenarioStep(prev, id, idx, ver, total))}
        onSkipStep={(id, idx, ver, total) => updateGuideState((prev) => skipScenarioStep(prev, id, idx, ver, total))}
        onSelectStep={(id, idx, ver, total) => updateGuideState((prev) => setScenarioStep(prev, id, idx, ver, total))}
        onDismissLater={(id, ver) => updateGuideState((prev) => dismissScenario(prev, id, ver))}
        onReplay={(id, ver) => updateGuideState((prev) => resetScenario(prev, id, ver))}
        onClose={() => setActiveScenarioId(null)}
      />

      {activeTab === 'crisis' && (
        <CrisisScreen
          profile={activeProfile}
          sourceLabel={crisisSource || 'Критический сигнал'}
          manualOpen={crisisManualOpen}
          onAcknowledgeSafe={() => {
            const wasManual = crisisManualOpen;
            setCrisisSource(null);
            setCrisisManualOpen(false);
            switchTab(wasManual && preHelpTab !== 'crisis' ? preHelpTab : 'dashboard');
          }}
        />
      )}

      <ConsentDialog
        open={consentDialogOpen}
        onAccept={() => void handleSetConsent(true)}
        onDecline={() => void handleSetConsent(false)}
        onDismiss={() => {
          setPendingConsentAction(null);
          setConsentDialogOpen(false);
        }}
      />

      <ServerAiSettingsDialog
        open={aiSettingsOpen}
        configured={health.configured}
        provider={health.provider}
        model={health.model}
        onUpdated={refreshHealth}
        onClose={() => setAiSettingsOpen(false)}
      />

      <DeleteConfirmDialog
        open={deleteDialogOpen}
        requiresPassword={Boolean(authStatus?.hasAccount)}
        onClose={() => setDeleteDialogOpen(false)}
        onConfirmDelete={(opts) => void handleWipeAllData(opts)}
      />

      <AllAnswersDialog
        open={answersDialogOpen}
        answers={answers}
        onClose={() => setAnswersDialogOpen(false)}
      />
    </>
  );
};
