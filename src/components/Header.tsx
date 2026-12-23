import React from 'react';
import type { AuthStatus, UserProfile } from '../../shared/types';
import { BrandMark, MoonIcon, SlidersIcon, SunIcon } from './Icons';
import type { ResolvedTheme } from '../utils/theme';

export type WorkspaceTab =
  | 'landing'
  | 'dashboard'
  | 'assessment'
  | 'studio'
  | 'mind'
  | 'voice'
  | 'life'
  | 'skills'
  | 'wear'
  | 'habits'
  | 'assistant'
  | 'goals'
  | 'calendar'
  | 'tracker'
  | 'analytics'
  | 'reports'
  | 'relationships'
  | 'reminders'
  | 'care'
  | 'memory'
  | 'analyzing'
  | 'crisis';

type SpaceGroupId = 'solo' | 'mind_life' | 'relationships' | 'care' | 'settings';

interface HeaderProps {
  activeTab: WorkspaceTab;
  theme: ResolvedTheme;
  profile: UserProfile;
  aiConfigured: boolean;
  authStatus: AuthStatus | null;
  onSelectTab: (tab: WorkspaceTab) => void;
  onToggleTheme: () => void;
  onOpenAiSettings: () => void;
  onLockSession: () => void;
}

const SOLO_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'dashboard', label: 'Профиль' },
  { id: 'assessment', label: 'Исследование' },
  { id: 'studio', label: 'Студия' },
  { id: 'assistant', label: 'Помощник' },
  { id: 'habits', label: 'Привычки' },
  { id: 'goals', label: 'Цели' },
  { id: 'calendar', label: 'Календарь' },
  { id: 'tracker', label: 'Трекер' },
  { id: 'analytics', label: 'Аналитика' },
  { id: 'reports', label: 'Отчёты' },
];

const MIND_LIFE_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'mind', label: 'DEEP MIND' },
  { id: 'voice', label: 'DEEP VOICE' },
  { id: 'life', label: 'DEEP LIFE' },
  { id: 'skills', label: 'DEEP SKILLS' },
  { id: 'wear', label: 'DEEP WEAR' },
];

const SETTINGS_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'reminders', label: 'Напоминания и Telegram' },
  { id: 'memory', label: 'Настройки, аудит и данные' },
];

function resolveSpaceGroup(tab: WorkspaceTab): SpaceGroupId {
  if (MIND_LIFE_TABS.some((t) => t.id === tab)) return 'mind_life';
  if (tab === 'relationships') return 'relationships';
  if (tab === 'care') return 'care';
  if (SETTINGS_TABS.some((t) => t.id === tab)) return 'settings';
  return 'solo';
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  theme,
  profile,
  aiConfigured,
  authStatus,
  onSelectTab,
  onToggleTheme,
  onOpenAiSettings,
  onLockSession,
}) => {
  const showWorkspaceBar = activeTab !== 'landing' && activeTab !== 'crisis';
  const activeSpace = resolveSpaceGroup(activeTab);
  const subTabs =
    activeSpace === 'mind_life'
      ? MIND_LIFE_TABS
      : activeSpace === 'settings'
      ? SETTINGS_TABS
      : activeSpace === 'solo'
      ? SOLO_TABS
      : [];

  return (
    <header className="site-header">
      <div className="header-inner">
        <button
          type="button"
          className="brand-button"
          onClick={() => onSelectTab('landing')}
          aria-label="DEEP PROFILE — на главную"
        >
          <BrandMark size={24} />
          <span className="brand-wordmark">DEEP PROFILE</span>
        </button>

        {activeTab === 'landing' && (
          <nav className="header-nav" aria-label="Разделы системы">
            <button type="button" className="nav-link" onClick={() => onSelectTab('dashboard')}>
              DEEP SOLO
            </button>
            <button type="button" className="nav-link" onClick={() => onSelectTab('mind')}>
              MIND & LIFE
            </button>
            {profile.mode === 'personal' ? (
              <button type="button" className="nav-link" onClick={() => onSelectTab('relationships')}>
                Отношения & BRIDGE
              </button>
            ) : (
              <button type="button" className="nav-link" onClick={() => onSelectTab('care')}>
                CARE MODE
              </button>
            )}
            <button type="button" className="nav-link" onClick={() => onSelectTab('assistant')}>
              ИИ-помощник
            </button>
          </nav>
        )}

        <div className="header-actions">
          <span
            className="profile-badge-pill"
            data-mode={profile.mode}
            title={`Активный профиль: ${profile.displayName}`}
          >
            {profile.mode === 'care' ? 'CARE MODE' : 'PERSONAL MODE'}
          </span>

          {authStatus?.hasAccount && authStatus.authenticated && (
            <button
              type="button"
              className="icon-pill-btn"
              onClick={onLockSession}
              aria-label="Заблокировать доступ"
            >
              <span>Выйти</span>
            </button>
          )}

          <button
            type="button"
            className="icon-pill-btn"
            onClick={onOpenAiSettings}
            aria-label="Серверные настройки ИИ"
          >
            <SlidersIcon />
            <span>{aiConfigured ? 'ИИ готов' : 'Настроить ИИ'}</span>
          </button>

          <button
            type="button"
            className="theme-toggle-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
          >
            <span className="theme-icon-to-dark">
              <MoonIcon />
            </span>
            <span className="theme-icon-to-light">
              <SunIcon />
            </span>
          </button>
        </div>
      </div>

      {showWorkspaceBar && (
        <>
          <nav className="workspace-nav-bar workspace-spaces-bar" aria-label="Пространства экосистемы DEEP PROFILE">
            <div className="workspace-nav-inner">
              <button
                type="button"
                className="workspace-space-pill"
                aria-current={activeSpace === 'solo' ? 'true' : undefined}
                onClick={() => onSelectTab(activeSpace === 'solo' ? activeTab : 'dashboard')}
              >
                DEEP SOLO
              </button>
              <button
                type="button"
                className="workspace-space-pill"
                aria-current={activeSpace === 'mind_life' ? 'true' : undefined}
                onClick={() => onSelectTab(activeSpace === 'mind_life' ? activeTab : 'mind')}
              >
                MIND · VOICE · LIFE · SKILLS · WEAR
              </button>
              {profile.mode === 'personal' ? (
                <button
                  type="button"
                  className="workspace-space-pill"
                  aria-current={activeSpace === 'relationships' ? 'true' : undefined}
                  onClick={() => onSelectTab('relationships')}
                >
                  ОТНОШЕНИЯ & BRIDGE
                </button>
              ) : (
                <button
                  type="button"
                  className="workspace-space-pill"
                  aria-current={activeSpace === 'care' ? 'true' : undefined}
                  onClick={() => onSelectTab('care')}
                >
                  DEEP CARE Dashboard
                </button>
              )}
              <button
                type="button"
                className="workspace-space-pill"
                aria-current={activeSpace === 'settings' ? 'true' : undefined}
                onClick={() => onSelectTab(activeSpace === 'settings' ? activeTab : 'memory')}
              >
                НАСТРОЙКИ И TELEGRAM
              </button>
            </div>
          </nav>

          {subTabs.length > 0 && (
            <nav className="workspace-nav-bar" aria-label="Навигация внутри выбранного пространства">
              <div className="workspace-nav-inner">
                {subTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="workspace-tab-btn"
                    aria-current={activeTab === t.id ? 'page' : undefined}
                    onClick={() => onSelectTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </nav>
          )}
        </>
      )}
    </header>
  );
};
