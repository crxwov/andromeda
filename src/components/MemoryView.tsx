import React, { useEffect, useState } from 'react';
import type {
  AiConsentRecord,
  AnswerEntry,
  AuditLogEntry,
  AuthStatus,
  CareStaffRole,
  ClinicalAlertRecord,
  ConsentScope,
  CountryCode,
  GranularConsentRecord,
  ProfileMode,
  UserProfile,
} from '../../shared/types';
import { apiDownloadBlob, apiRequest, getApiBaseUrl, setApiAuthToken, setApiBaseUrl } from '../utils/api';
import { buildMobileCapabilities } from '../utils/androidDemoEnv';
import { isNativeMobile } from '../utils/nativeMobile';
import { getSavedPrivacyScreenPref, setAndroidPrivacyScreen } from '../utils/secureTokenVault';
import { DownloadIcon, PlusIcon, TrashIcon } from './Icons';
import { BridgeV2Panel } from './ecosystem/BridgeCareDuoV2Panels';
import { OwnerAccessPanel } from './OwnerAccessPanel';
import { GuideProgressMap } from './guide/GuideProgressMap';
import { GuidanceLevelPicker } from './guide/GuidanceLevelPicker';
import { SmartEmptyState } from './guide/SmartEmptyState';
import { InlineFieldHint } from './guide/InlineFieldHint';
import { getEffectiveGuidanceLevel, type GuidanceLevel, type GuideState, type GuideTargetTab } from '../utils/andromedaGuide';

interface MemoryViewProps {
  profiles: UserProfile[];
  activeProfile: UserProfile;
  consent: AiConsentRecord;
  answers: AnswerEntry[];
  authStatus: AuthStatus | null;
  aiConfigured?: boolean;
  minorsCareEnabled: boolean;
  onSwitchProfile: (profileId: string) => void;
  onProfilesChanged: () => void;
  onConsentToggle: (granted: boolean) => void;
  onAnswersChanged: () => void;
  onAuthChanged: (next: AuthStatus) => void;
  onOpenAiSettings: () => void;
  onOpenCareTab: () => void;
  onOpenDeleteConfirm: () => void;
  guideState?: GuideState;
  onNavigateGuideTab?: (tab: GuideTargetTab) => void;
  onOpenHelpCenter?: () => void;
  onReplayTour?: () => void;
  onToggleHintsEnabled?: (enabled: boolean) => void;
  onSelectGuidanceLevel?: (level: GuidanceLevel) => void;
}

export const MemoryView: React.FC<MemoryViewProps> = ({
  profiles,
  activeProfile,
  consent,
  answers,
  authStatus,
  aiConfigured = false,
  minorsCareEnabled,
  onSwitchProfile,
  onProfilesChanged,
  onConsentToggle,
  onAnswersChanged,
  onAuthChanged,
  onOpenAiSettings,
  onOpenCareTab,
  onOpenDeleteConfirm,
  guideState,
  onNavigateGuideTab,
  onOpenHelpCenter,
  onReplayTour,
  onToggleHintsEnabled,
  onSelectGuidanceLevel,
}) => {
  const [newName, setNewName] = useState('');
  const [newMode, setNewMode] = useState<ProfileMode>('personal');
  const [newAgeGroup, setNewAgeGroup] = useState<UserProfile['ageGroup']>('adult');
  const [newCareRole, setNewCareRole] = useState<CareStaffRole>('ward');
  const [editingAnswerId, setEditingAnswerId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [careAlerts, setCareAlerts] = useState<ClinicalAlertRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [granularConsents, setGranularConsents] = useState<GranularConsentRecord[]>([]);

  // Auth setup state
  const [regUser, setRegUser] = useState('');
  const [regPass, setRegPass] = useState('');
  const [regSetupToken, setRegSetupToken] = useState('');
  const [lockMins, setLockMins] = useState<number>(authStatus?.autoLockMinutes || 30);
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [backendUrlDraft, setBackendUrlDraft] = useState<string>(() => getApiBaseUrl());
  const [urlSavedMsg, setUrlSavedMsg] = useState<string | null>(null);
  const [privacyScreenOn, setPrivacyScreenOn] = useState<boolean>(() => getSavedPrivacyScreenPref());
  const nativeAndroid = isNativeMobile();
  const mobileCapabilities = buildMobileCapabilities({
    aiConfigured,
    minorsCareEnabled,
    isDemoMode: false,
  });

  useEffect(() => {
    setLockMins(authStatus?.autoLockMinutes || 30);
  }, [authStatus?.autoLockMinutes]);

  useEffect(() => {
    apiRequest<AuditLogEntry[]>('/api/audit-logs', {
      headers: { 'x-profile-id': activeProfile.id },
    })
      .then(setAuditLogs)
      .catch(() => setAuditLogs([]));

    apiRequest<GranularConsentRecord[]>('/api/consents/granular', {
      headers: { 'x-profile-id': activeProfile.id },
    })
      .then(setGranularConsents)
      .catch(() => setGranularConsents([]));

    if (activeProfile.mode === 'care') {
      apiRequest<ClinicalAlertRecord[]>('/api/care/alerts', {
        headers: { 'x-profile-id': activeProfile.id },
      })
        .then(setCareAlerts)
        .catch(() => setCareAlerts([]));
    } else {
      setCareAlerts([]);
    }
  }, [activeProfile.id, activeProfile.mode]);

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = await apiRequest<UserProfile>('/api/profiles', {
      method: 'POST',
      body: JSON.stringify({
        displayName: newName.trim(),
        mode: newMode,
        ageGroup: newAgeGroup,
        careRole: newMode === 'care' ? newCareRole : undefined,
      }),
    });
    setNewName('');
    onProfilesChanged();
    onSwitchProfile(created.id);
  };

  const handleUpdatePrefs = async (patch: Partial<UserProfile>) => {
    await apiRequest(`/api/profiles/${activeProfile.id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    onProfilesChanged();
  };

  const handleSaveEditedAnswer = async (ans: AnswerEntry) => {
    await apiRequest('/api/answers', {
      method: 'POST',
      body: JSON.stringify({
        ...ans,
        textValue: ans.kind === 'choice' ? ans.textValue : editDraft,
        choiceLabel: ans.kind === 'choice' ? editDraft : ans.choiceLabel,
      }),
    });
    setEditingAnswerId(null);
    onAnswersChanged();
  };

  const handleDeleteSingleAnswer = async (questionId: string) => {
    await apiRequest(`/api/answers/${questionId}`, { method: 'DELETE' });
    onAnswersChanged();
  };

  const toggleGranular = async (scope: ConsentScope, nextVal: boolean) => {
    const updated = await apiRequest<GranularConsentRecord>(`/api/consents/granular/${scope}`, {
      method: 'PUT',
      headers: { 'x-profile-id': activeProfile.id },
      body: JSON.stringify({ granted: nextVal }),
    });
    setGranularConsents((prev) => prev.map((g) => (g.scope === scope ? updated : g)));
    if (scope === 'ai_dialogue') {
      onConsentToggle(nextVal);
    }
  };

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">Память, шифрование и настройки</span>
          <h1 className="page-title">Настройки, безопасность и данные</h1>
          <p className="page-subtitle">
            Личное пространство и работа со специалистом строго разделены. Чувствительные записи надёжно шифруются на сервере. Вы можете включить вход по паролю, изменить стиль ИИ, просмотреть аудит и полностью удалить данные.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void apiDownloadBlob('/api/data/export', `deep-profile-${activeProfile.id}.json`)}
          >
            <DownloadIcon />
            <span>Экспорт данных (JSON)</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            title="Однократная выгрузка архивных голосовых заметок (ADR-017)"
            onClick={() => void apiDownloadBlob('/api/voice', `deep-profile-legacy-voice-${activeProfile.id}.json`)}
          >
            <DownloadIcon />
            <span>Экспорт архива заметок</span>
          </button>
          <button type="button" className="btn-danger-ghost" onClick={onOpenDeleteConfirm}>
            <TrashIcon />
            <span>Удалить данные</span>
          </button>
        </div>
      </div>

      <section className="grid-2">
        <article className="surface-card">
          <span className="card-kicker">Разделение режимов</span>
          <h2 className="card-heading">Активный профиль и архитектура для пользователей</h2>

          <div className="field-group">
            <label htmlFor="profile-switcher" className="field-label">Выбрать профиль</label>
            <select
              id="profile-switcher"
              className="field-select"
              value={activeProfile.id}
              onChange={(e) => onSwitchProfile(e.target.value)}
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName} ({p.mode === 'care' ? 'CARE MODE' : 'PERSONAL MODE'} ·{' '}
                  {p.ageGroup === 'child' ? 'Ребёнок' : p.ageGroup === 'teen' ? 'Подросток PHQ-A' : 'Взрослый PHQ-9'})
                </option>
              ))}
            </select>
          </div>

          {activeProfile.mode === 'care' && (
            <div style={{ marginBottom: '0.65rem' }}>
              <button type="button" className="btn-accent" onClick={onOpenCareTab}>
                Открыть модуль сопровождения CARE MODE
              </button>
            </div>
          )}

          <div className="grid-3" style={{ marginBottom: '0.85rem', alignItems: 'end' }}>
            <div className="field-group">
              <label htmlFor="pref-style" className="field-label">Стиль ИИ-помощника</label>
              <select
                id="pref-style"
                className="field-select"
                value={activeProfile.preferredStyle || 'calm_concise'}
                onChange={(e) => void handleUpdatePrefs({ preferredStyle: e.target.value as UserProfile['preferredStyle'] })}
              >
                <option value="calm_concise">Спокойный и краткий</option>
                <option value="detailed_analytical">Подробный аналитический</option>
                <option value="gentle_supportive">Мягкий поддерживающий</option>
              </select>
            </div>

            <div className="field-group">
              <label htmlFor="pref-minutes" className="field-label">Доступное время (мин/день)</label>
              <select
                id="pref-minutes"
                className="field-select"
                value={activeProfile.dailyAvailableMinutes || 20}
                onChange={(e) => void handleUpdatePrefs({ dailyAvailableMinutes: Number(e.target.value) })}
              >
                <option value={10}>10 минут</option>
                <option value={20}>20 минут</option>
                <option value={30}>30 минут</option>
                <option value={45}>45 минут</option>
                <option value={60}>60 минут</option>
              </select>
            </div>

            <div className="field-group">
              <label htmlFor="pref-country" className="field-label">Страна (для контактов помощи)</label>
              <select
                id="pref-country"
                className="field-select"
                value={activeProfile.countryCode || 'RU'}
                onChange={(e) => void handleUpdatePrefs({ countryCode: e.target.value as CountryCode })}
              >
                <option value="RU">Россия (RU)</option>
                <option value="KZ">Казахстан (KZ)</option>
                <option value="BY">Беларусь (BY)</option>
                <option value="US">США (US)</option>
                <option value="UK">Великобритания (UK)</option>
                <option value="DE">Германия (DE)</option>
                <option value="INTL">Международный</option>
              </select>
            </div>
          </div>

          <form onSubmit={handleCreateProfile} style={{ display: 'grid', gap: '0.65rem', paddingTop: '0.6rem', borderTop: '1px solid var(--border-hairline)' }}>
            <span className="field-label">Создать изолированный профиль</span>
            <input
              type="text"
              className="field-input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Название профиля..."
            />
            <div className="grid-2">
              <select
                aria-label="Режим нового профиля"
                className="field-select"
                value={newMode}
                onChange={(e) => {
                  const m = e.target.value as ProfileMode;
                  setNewMode(m);
                  if (!minorsCareEnabled) setNewAgeGroup('adult');
                }}
              >
                <option value="personal">PERSONAL MODE</option>
                <option value="care">CARE MODE (взрослые и специалисты)</option>
              </select>
              <select aria-label="Возрастная группа нового профиля" className="field-select" value={newAgeGroup} onChange={(e) => setNewAgeGroup(e.target.value as UserProfile['ageGroup'])}>
                <option value="adult">Взрослый (PHQ-9)</option>
                <option value="teen" disabled={!minorsCareEnabled}>
                  Подросток{!minorsCareEnabled ? ' — пока недоступно' : ''}
                </option>
                <option value="child" disabled={!minorsCareEnabled}>
                  Ребёнок{!minorsCareEnabled ? ' — пока недоступно' : ''}
                </option>
              </select>
            </div>
            {!minorsCareEnabled && (
              <p className="question-hint">
                Детский и подростковый режим работы со специалистом временно выключен до завершения проверки безопасности.
              </p>
            )}
            {newMode === 'care' && (
              <select aria-label="Роль в CARE MODE" className="field-select" value={newCareRole} onChange={(e) => setNewCareRole(e.target.value as CareStaffRole)}>
                <option value="ward">Роль: Подопечный</option>
                <option value="specialist">Роль: Специалист</option>
                <option value="coordinator">Роль: Координатор</option>
              </select>
            )}
            <div>
              <button type="submit" className="btn-secondary" disabled={!newName.trim()}>
                <PlusIcon />
                <span>Создать профиль</span>
              </button>
            </div>
          </form>
        </article>

        <article className="surface-card surface-card--elevated">
          <span className="card-kicker">Согласие и серверная безопасность</span>
          <h2 className="card-heading">Управление доступом ИИ к данным</h2>
          <p className="muted-text">
            Согласие на передачу выбранных текстов ИИ-провайдеру (сообщения могут содержать имена и личные детали):{' '}
            <strong>{consent.granted ? 'Разрешено' : 'Не предоставлено / Отозвано'}</strong>
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
            <button
              type="button"
              className={consent.granted ? 'btn-secondary' : 'btn-accent'}
              onClick={() => onConsentToggle(!consent.granted)}
            >
              {consent.granted ? 'Отозвать согласие на ИИ' : 'Предоставить согласие на ИИ'}
            </button>
            <button type="button" className="btn-secondary" onClick={onOpenAiSettings}>
              Подключить свою нейросеть (опционально)
            </button>
          </div>

          <p className="question-hint">
            В проекте не используются скрытые трекеры, рекламные SDK и телеметрия. Ключи Gemini API хранятся исключительно на серверной стороне.
          </p>

          {granularConsents.length > 0 && (
            <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: '0.85rem', marginTop: '0.5rem', display: 'grid', gap: '0.45rem' }}>
              <span className="card-kicker">Раздельные разрешения (7 независимых областей)</span>
              {granularConsents.map((gc) => (
                <label
                  key={gc.scope}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', padding: '0.35rem 0', cursor: 'pointer' }}
                >
                  <div>
                    <div style={{ fontSize: '0.9rem', fontWeight: 500 }}>{gc.title || gc.scope}</div>
                    <div className="question-hint" style={{ margin: 0 }}>{gc.purpose}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={gc.granted}
                    onChange={(e) => void toggleGranular(gc.scope, e.target.checked)}
                  />
                </label>
              ))}
            </div>
          )}

          {authStatus?.singleUserDemoMode && authStatus.securityWarning && (
            <div className="ai-rationale-box" style={{ marginTop: '0.6rem', borderColor: 'var(--accent)' }}>
              <strong>Режим безопасности:</strong> {authStatus.securityWarning}
            </div>
          )}

          <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: '0.85rem', marginTop: '0.5rem' }}>
            <span className="card-kicker">Пароль и автоблокировка доступа</span>
            {!authStatus?.hasAccount ? (
              <div style={{ display: 'grid', gap: '0.55rem', marginTop: '0.4rem' }}>
                {authStatus?.setupTokenRequired !== false && (
                  <div style={{ display: 'grid', gap: '0.35rem' }}>
                    <label className="field-label" htmlFor="memory-setup-token">Setup-токен сервера (DEEP_PROFILE_SETUP_TOKEN)</label>
                    <input
                      id="memory-setup-token"
                      type="password"
                      className="field-input"
                      autoComplete="off"
                      value={regSetupToken}
                      onChange={(e) => setRegSetupToken(e.target.value)}
                      placeholder="Одноразовый setup-токен..."
                    />
                    {authStatus?.setupTokenConfigured === false && (
                      <p className="question-hint" style={{ margin: 0 }}>
                        На сервере не задан DEEP_PROFILE_SETUP_TOKEN — задайте его и перезапустите сервер (или используйте DEEP_PROFILE_DEV_MODE=1 локально).
                      </p>
                    )}
                  </div>
                )}
                <div className="grid-2">
                  <input
                    type="text"
                    className="field-input"
                    value={regUser}
                    onChange={(e) => setRegUser(e.target.value)}
                    placeholder="Логин..."
                  />
                  <input
                    type="password"
                    className="field-input"
                    value={regPass}
                    onChange={(e) => setRegPass(e.target.value)}
                    placeholder="Пароль (мин. 8 знаков)..."
                  />
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={
                    !regUser.trim() ||
                    regPass.length < 8 ||
                    (authStatus?.setupTokenRequired !== false && !regSetupToken.trim())
                  }
                  onClick={async () => {
                    try {
                      const out = await apiRequest<{ token: string; status: AuthStatus }>('/api/auth/register', {
                        method: 'POST',
                        body: JSON.stringify({
                          username: regUser.trim(),
                          password: regPass,
                          autoLockMinutes: lockMins,
                          setupToken: regSetupToken.trim() || undefined,
                        }),
                      });
                      setApiAuthToken(out.token);
                      setRegPass('');
                      setRegSetupToken('');
                      setAuthMsg('Защита паролем включена.');
                      onAuthChanged(out.status);
                    } catch (err) {
                      setAuthMsg(err instanceof Error ? err.message : 'Ошибка настройки пароля.');
                    }
                  }}
                >
                  Включить вход по паролю
                </button>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '0.55rem', marginTop: '0.4rem' }}>
                <div className="muted-text">
                  Аккаунт: <strong>{authStatus.username}</strong> · Автоблокировка: {authStatus.autoLockMinutes} мин.
                </div>
                <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    className="field-select"
                    style={{ width: 'auto' }}
                    value={lockMins}
                    onChange={async (e) => {
                      const mins = Number(e.target.value);
                      setLockMins(mins);
                      try {
                        const st = await apiRequest<AuthStatus>('/api/auth/auto-lock', {
                          method: 'PATCH',
                          body: JSON.stringify({ minutes: mins }),
                        });
                        onAuthChanged(st);
                        setAuthMsg(`Автоблокировка: ${mins} мин.`);
                      } catch (err) {
                        setAuthMsg(err instanceof Error ? err.message : 'Не удалось изменить автоблокировку.');
                      }
                    }}
                  >
                    <option value={5}>Блокировка: 5 мин</option>
                    <option value={15}>Блокировка: 15 мин</option>
                    <option value={30}>Блокировка: 30 мин</option>
                    <option value={60}>Блокировка: 60 мин</option>
                  </select>
                  <button
                    type="button"
                    className="btn-danger-ghost"
                    onClick={async () => {
                      try {
                        await apiRequest('/api/auth/disable', { method: 'POST' });
                        setApiAuthToken(null);
                        const st = await apiRequest<AuthStatus>('/api/auth/status');
                        setAuthMsg('Вход по паролю отключён.');
                        onAuthChanged(st);
                      } catch (err) {
                        setAuthMsg(err instanceof Error ? err.message : 'Не удалось отключить пароль.');
                      }
                    }}
                  >
                    Отключить пароль
                  </button>
                </div>
              </div>
            )}
            {authMsg && <p className="muted-text" style={{ color: 'var(--accent)', marginTop: '0.4rem' }}>{authMsg}</p>}
            {authStatus?.hasAccount && authStatus?.authenticated && (
              <OwnerAccessPanel
                authStatus={authStatus}
                activeProfile={activeProfile}
                profiles={profiles}
              />
            )}
          </div>

          <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: '0.85rem', marginTop: '0.65rem' }}>
            <span className="card-kicker">Адрес серверного ядра (для Android APK и синхронизации)</span>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.4rem' }}>
              <input
                type="url"
                className="field-input"
                style={{ flex: '1 1 200px' }}
                value={backendUrlDraft}
                onChange={(e) => setBackendUrlDraft(e.target.value)}
                placeholder="По умолчанию текущий хост (для эмулятора Android: http://10.0.2.2:3001)"
              />
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  const res = setApiBaseUrl(backendUrlDraft);
                  if (!res.ok) {
                    setUrlSavedMsg(res.error || 'Некорректный URL сервера.');
                    return;
                  }
                  setUrlSavedMsg(
                    backendUrlDraft.trim()
                      ? `Адрес ядра сохранён: ${backendUrlDraft.trim()}`
                      : 'Используется текущий веб-хост.'
                  );
                }}
              >
                Применить URL
              </button>
            </div>
            {urlSavedMsg && <p className="muted-text" style={{ color: 'var(--accent)', marginTop: '0.35rem' }}>{urlSavedMsg}</p>}
          </div>

          <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: '0.85rem', marginTop: '0.65rem', display: 'grid', gap: '0.65rem' }}>
            <span className="card-kicker">Мобильный клиент ANDROMEDA (Android)</span>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <span className="muted-text">
                {nativeAndroid
                  ? 'Защита экрана в переключателе задач (FLAG_SECURE)'
                  : 'FLAG_SECURE и Android Keystore активны только внутри установленного APK.'}
              </span>
              <button
                type="button"
                className="btn-secondary"
                style={{ minHeight: 40 }}
                aria-pressed={privacyScreenOn}
                onClick={() => {
                  const next = !privacyScreenOn;
                  setPrivacyScreenOn(next);
                  void setAndroidPrivacyScreen(next);
                }}
              >
                {privacyScreenOn ? 'Скрытие: вкл' : 'Скрытие: выкл'}
              </button>
            </div>
            <div style={{ display: 'grid', gap: '0.45rem' }}>
              {mobileCapabilities.map((cap) => (
                <div
                  key={cap.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '0.6rem',
                    paddingBottom: '0.35rem',
                    borderBottom: '1px solid rgba(255,255,255,0.06)',
                    fontSize: '0.82rem',
                  }}
                >
                  <div style={{ display: 'grid', gap: '0.12rem', minWidth: 0 }}>
                    <span>{cap.label}</span>
                    <span className="muted-text" style={{ fontSize: '0.75rem', lineHeight: 1.35 }}>{cap.note}</span>
                  </div>
                  <span className="profile-badge-pill" style={{ flexShrink: 0 }}>{cap.mode}</span>
                </div>
              ))}
            </div>
          </div>
        </article>
      </section>

      {activeProfile.mode === 'care' && (
        <section className="surface-card" style={{ borderColor: 'var(--accent)' }}>
          <span className="card-kicker">CARE MODE · Журнал критических оповещений</span>
          <h2 className="card-heading">Уведомления для ответственного специалиста</h2>
          {careAlerts.length === 0 ? (
            <p className="muted-text">Критических сигналов по этому профилю не зафиксировано.</p>
          ) : (
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              {careAlerts.map((al) => (
                <div key={al.id} className="answer-review-item" style={{ borderColor: 'var(--danger)' }}>
                  <div className="answer-review-meta" style={{ color: 'var(--danger)' }}>
                    {al.createdAt} · {al.source}
                  </div>
                  <div className="answer-review-a" style={{ color: 'var(--text-primary)' }}>{al.summary}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="surface-card">
        <span className="card-kicker">Резервная копия личных данных</span>
        <h2 className="card-heading">Личный архив с проверкой целостности</h2>
        <p className="muted-text">
          Локальная база может быть потеряна при поломке устройства. Скачайте проверенный личный архив и восстанавливайте только собственные записи без раскрытия партнёру.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', marginTop: '0.6rem', alignItems: 'center' }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              try {
                const payload = await apiRequest<{ manifest: { sha256: string }; archive: unknown }>('/v1/solo/export', {
                  method: 'POST',
                  headers: { 'x-profile-id': activeProfile.id },
                });
                const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `deep-profile-solo-${activeProfile.id}.json`;
                a.click();
                URL.revokeObjectURL(url);
                setUrlSavedMsg('Личный архив создан и проверен.');
              } catch {
                setUrlSavedMsg('Ошибка формирования SOLO-архива.');
              }
            }}
          >
            <DownloadIcon />
            <span>Скачать личный архив</span>
          </button>

          <label className="icon-pill-btn" style={{ cursor: 'pointer' }}>
            <span>Восстановить из архива JSON</span>
            <input
              type="file"
              accept="application/json"
              style={{ display: 'none' }}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const text = await file.text();
                  const parsed = JSON.parse(text) as unknown;
                  const res = await apiRequest<{ restored_universe_nodes: number; checksum_verified: boolean }>('/v1/solo/restore', {
                    method: 'POST',
                    headers: { 'x-profile-id': activeProfile.id },
                    body: JSON.stringify(parsed),
                  });
                  setUrlSavedMsg(`Целостность архива подтверждена. Восстановлено записей: ${res.restored_universe_nodes}.`);
                } catch (err) {
                  setUrlSavedMsg(err instanceof Error ? err.message : 'Ошибка проверки архива.');
                }
              }}
            />
          </label>
        </div>
      </section>

      <BridgeV2Panel />

      {guideState && onNavigateGuideTab && (
        <section className="surface-card" aria-label="Карта знакомства с ANDROMEDA">
          <GuideProgressMap state={guideState} onNavigate={onNavigateGuideTab} />
          {onSelectGuidanceLevel && (
            <div style={{ marginTop: '0.7rem' }}>
              <GuidanceLevelPicker
                value={getEffectiveGuidanceLevel(guideState)}
                onChange={onSelectGuidanceLevel}
              />
              <InlineFieldHint
                text="Уровень сопровождения меняет только подробность подсказок и не влияет на анализ или оценки."
                privacy="В таблице обучения хранятся только ID пройденных шагов — без текста твоих ответов."
              />
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', marginTop: '0.7rem' }}>
            {onOpenHelpCenter && (
              <button type="button" className="btn-secondary" style={{ minHeight: 44 }} onClick={onOpenHelpCenter}>
                Открыть центр помощи
              </button>
            )}
            {onReplayTour && (
              <button type="button" className="btn-secondary" style={{ minHeight: 44 }} onClick={onReplayTour}>
                Повторить знакомство
              </button>
            )}
            {onToggleHintsEnabled && (
              <button
                type="button"
                className="btn-secondary"
                style={{ minHeight: 44 }}
                aria-pressed={guideState.hintsEnabled !== false}
                onClick={() => onToggleHintsEnabled(guideState.hintsEnabled === false)}
              >
                {guideState.hintsEnabled !== false ? 'Подсказки: включены' : 'Подсказки: выключены'}
              </button>
            )}
          </div>
        </section>
      )}

      <section className="surface-card">
        <span className="card-kicker">Архив старых записей</span>
        <h2 className="card-heading">Экспорт голосовых заметок</h2>
        <p className="muted-text">
          Голосовой раздел убран из основного меню. Все прежние записи сохранены в базе и доступны для скачивания в один клик.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', marginTop: '0.6rem' }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              try {
                const entries = await apiRequest<unknown[]>('/api/voice', {
                  headers: { 'x-profile-id': activeProfile.id },
                });
                const blob = new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `deep-voice-legacy-${activeProfile.id}.json`;
                a.click();
                URL.revokeObjectURL(url);
                setUrlSavedMsg(`Экспортировано архивных записей DEEP VOICE: ${entries.length}.`);
              } catch {
                setUrlSavedMsg('Не удалось загрузить архив DEEP VOICE.');
              }
            }}
          >
            <DownloadIcon />
            <span>Экспортировать архив DEEP VOICE (JSON)</span>
          </button>
        </div>
      </section>

      <section className="surface-card">
        <h2 className="card-heading">Журнал синхронизации и доступа (последние {auditLogs.length})</h2>
        {auditLogs.length === 0 ? (
          <SmartEmptyState
            kicker="Журнал доступа"
            title="Событий аудита пока нет"
            body="Здесь фиксируются важные действия: входы, изменения ключей, экспорт и управление согласиями (без текста личного дневника)."
            whoSees="Только владелец профиля."
          />
        ) : (
          <div style={{ display: 'grid', gap: '0.45rem' }}>
            {auditLogs.slice(0, 12).map((log) => (
              <div key={log.id} className="answer-review-item">
                <div className="answer-review-meta">
                  [{log.channel.toUpperCase()}] {log.action} · {new Date(log.createdAt).toLocaleString('ru-RU')}
                </div>
                {log.detail && <div className="muted-text">{log.detail}</div>}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="surface-card">
        <h2 className="card-heading">Сохранённые ответы исследования ({answers.length})</h2>
        {answers.length === 0 ? (
          <SmartEmptyState
            kicker="Личная память"
            title="Ответов исследования пока нет"
            body="Когда ответишь на вопросы в разделе «Исследование», здесь можно будет просматривать, редактировать и удалять любой ответ."
            purpose="Позволяет управлять тем, какие факты о себе ты сохраняешь."
            whatNext="Отдельно передавать материалы в DUO можно только явно через BRIDGE."
            whoSees="Только ты."
          />
        ) : (
          <div className="answers-review-list">
            {answers.map((ans) => (
              <article key={ans.id} className="answer-review-item">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <span className="answer-review-meta">{ans.domainId} · {ans.topicTag}</span>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button
                      type="button"
                      className="icon-pill-btn"
                      onClick={() => {
                        setEditingAnswerId(ans.id);
                        setEditDraft(ans.textValue || ans.choiceLabel || '');
                      }}
                    >
                      Изменить
                    </button>
                    <button
                      type="button"
                      className="icon-pill-btn"
                      onClick={() => void handleDeleteSingleAnswer(ans.questionId)}
                      aria-label="Удалить ответ"
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </div>

                <div className="answer-review-q">{ans.questionPrompt}</div>

                {editingAnswerId === ans.id ? (
                  <div style={{ display: 'grid', gap: '0.5rem' }}>
                    <textarea
                      className="open-textarea"
                      style={{ minBlockSize: '2.5lh' }}
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button type="button" className="btn-accent" onClick={() => void handleSaveEditedAnswer(ans)}>
                        Сохранить
                      </button>
                      <button type="button" className="btn-secondary" onClick={() => setEditingAnswerId(null)}>
                        Отмена
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="answer-review-a">{ans.choiceLabel || ans.textValue || '—'}</div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
};
