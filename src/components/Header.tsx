import React, { useEffect, useRef, useState } from 'react';
import type { AuthStatus, UserProfile } from '../../shared/types';
import {
  BellIcon,
  BrandMark,
  LockIcon,
  MoonIcon,
  SettingsIcon,
  SlidersIcon,
  SunIcon,
} from './Icons';
import type { ResolvedTheme } from '../utils/theme';

export type WorkspaceTab =
  | 'landing'
  | 'dashboard'
  | 'assessment'
  | 'studio'
  | 'mind'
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

type SpaceId = 'home' | 'solo' | 'duo' | 'care';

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

const SOLO_CORE_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'dashboard', label: 'обзор' },
  { id: 'tracker', label: 'трекер' },
  { id: 'assistant', label: 'помощник' },
  { id: 'assessment', label: 'исследование' },
];

const SOLO_MORE_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'habits', label: 'привычки' },
  { id: 'goals', label: 'цели' },
  { id: 'calendar', label: 'календарь' },
  { id: 'mind', label: 'мышление' },
  { id: 'analytics', label: 'аналитика' },
  { id: 'reports', label: 'отчёты' },
  { id: 'life', label: 'жизнь' },
  { id: 'skills', label: 'навыки' },
  { id: 'wear', label: 'сон и тело' },
  { id: 'studio', label: 'студия' },
];

function resolveSpace(tab: WorkspaceTab): SpaceId {
  if (tab === 'landing') return 'home';
  if (tab === 'relationships') return 'duo';
  if (tab === 'care') return 'care';
  return 'solo';
}

export function canShowCareSpace(profile: UserProfile, authStatus: AuthStatus | null): boolean {
  if (profile.mode === 'care') return true;
  const role = authStatus?.accountRole;
  return role === 'specialist' || role === 'care_admin';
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
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  const showCare = canShowCareSpace(profile, authStatus);
  const isLanding = activeTab === 'landing';
  const showWorkspaceBar = !isLanding && activeTab !== 'crisis';
  const activeSpace = resolveSpace(activeTab);
  const showSoloSubnav =
    showWorkspaceBar &&
    activeSpace === 'solo' &&
    activeTab !== 'memory' &&
    activeTab !== 'reminders' &&
    activeTab !== 'analyzing';

  const activeMoreTab = SOLO_MORE_TABS.find((t) => t.id === activeTab);

  useEffect(() => {
    setMoreOpen(false);
  }, [activeTab]);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);

  return (
    <header className={`site-header site-header--dock${showSoloSubnav ? ' site-header--with-subnav' : ''}`}>
      <div className="header-inner">
        <button
          type="button"
          className="brand-button"
          onClick={() => onSelectTab('landing')}
          aria-label="андромеда — на главную"
        >
          <BrandMark size={16} />
          <span className="brand-wordmark">андромеда</span>
        </button>

        {activeTab !== 'crisis' && (
          <nav className="header-spaces" aria-label="пространства">
            <button
              type="button"
              className="space-nav-btn"
              aria-current={activeSpace === 'home' ? 'true' : undefined}
              onClick={() => onSelectTab('landing')}
            >
              главная
            </button>
            <button
              type="button"
              className="space-nav-btn"
              aria-current={
                showWorkspaceBar && activeSpace === 'solo' && activeTab !== 'memory' && activeTab !== 'reminders'
                  ? 'true'
                  : undefined
              }
              onClick={() => onSelectTab('dashboard')}
            >
              пространство
            </button>
            <button
              type="button"
              className="space-nav-btn"
              aria-current={activeSpace === 'duo' ? 'true' : undefined}
              onClick={() => onSelectTab('relationships')}
            >
              отношения
            </button>
            {showCare && (
              <button
                type="button"
                className="space-nav-btn"
                aria-current={activeSpace === 'care' ? 'true' : undefined}
                onClick={() => onSelectTab('care')}
              >
                специалисты
              </button>
            )}
          </nav>
        )}

        <div className="header-actions">
          {!isLanding && (
            <>
              <button
                type="button"
                className="header-status-btn"
                onClick={onOpenAiSettings}
                aria-label={aiConfigured ? 'настройки ии (подключён)' : 'настроить ии'}
                title={aiConfigured ? 'ии подключён' : 'подключить ии'}
              >
                <span className="status-dot" data-active={aiConfigured ? 'true' : 'false'} aria-hidden="true" />
                <SlidersIcon />
                <span className="header-status-label">ии</span>
              </button>

              <button
                type="button"
                className="header-icon-btn"
                aria-current={activeTab === 'reminders' ? 'page' : undefined}
                onClick={() => onSelectTab('reminders')}
                aria-label="напоминания и telegram"
                title="напоминания и telegram"
              >
                <BellIcon />
              </button>
            </>
          )}

          <button
            type="button"
            className="header-icon-btn"
            aria-current={activeTab === 'memory' ? 'page' : undefined}
            onClick={() => onSelectTab('memory')}
            aria-label="настройки, согласия и данные"
            title="настройки, согласия и данные"
          >
            <SettingsIcon />
          </button>

          {authStatus?.hasAccount && authStatus.authenticated && (
            <button
              type="button"
              className="header-icon-btn"
              onClick={onLockSession}
              aria-label="выйти и заблокировать"
              title="выйти и заблокировать"
            >
              <LockIcon />
            </button>
          )}

          <button
            type="button"
            className="theme-toggle-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'включить светлую тему' : 'включить тёмную тему'}
            title={theme === 'dark' ? 'светлая тема' : 'тёмная тема'}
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

      {showSoloSubnav && (
        <nav className="dock-subnav" aria-label="разделы пространства">
          <div className="dock-subnav-inner">
            {SOLO_CORE_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className="dock-subnav-btn"
                aria-current={activeTab === t.id ? 'page' : undefined}
                onClick={() => onSelectTab(t.id)}
              >
                {t.label}
              </button>
            ))}

            <div className="dock-more-wrap" ref={moreRef}>
              <button
                type="button"
                className="dock-subnav-btn dock-more-trigger"
                aria-expanded={moreOpen}
                aria-haspopup="menu"
                aria-current={activeMoreTab ? 'page' : undefined}
                onClick={() => setMoreOpen((v) => !v)}
              >
                <span>{activeMoreTab ? activeMoreTab.label : 'ещё'}</span>
                <span className="dock-caret" data-open={moreOpen ? 'true' : 'false'} aria-hidden="true">▾</span>
              </button>

              {moreOpen && (
                <div className="dock-more-menu" role="menu" aria-label="дополнительные разделы">
                  {SOLO_MORE_TABS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="menuitem"
                      className="dock-more-item"
                      aria-current={activeTab === t.id ? 'page' : undefined}
                      onClick={() => {
                        setMoreOpen(false);
                        onSelectTab(t.id);
                      }}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </nav>
      )}
    </header>
  );
};
