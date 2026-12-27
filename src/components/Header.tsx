import React, { useEffect, useRef, useState } from 'react';
import type { AuthStatus, UserProfile } from '../../shared/types';
import { BrandMark } from './Icons';
import type { ResolvedTheme } from '../utils/theme';
import { getHudConfig, subscribeHudConfig, updateHudConfig } from '../webgl/hudStore';
import { resolveThemePalette } from '../webgl/types';

const HEADER_ACCENT_SWATCHES = ['#ffffff', '#7ce0ff', '#6ef2d6', '#c084fc', '#e2b47c', '#fb7185'];

export type WorkspaceTab =
  | 'landing'
  | 'universe'
  | 'ecosystem'
  | 'insights'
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

type SpaceGroupId = 'solo' | 'duo' | 'care';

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
  onOpenGuide?: () => void;
  onSignOutToWelcome?: () => void;
}

const SOLO_PRIMARY_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'universe', label: 'Вселенная' },
  { id: 'assistant', label: 'Диалог' },
  { id: 'insights', label: 'Идеи' },
  { id: 'habits', label: 'Привычки' },
  { id: 'dashboard', label: 'Профиль' },
];

const SOLO_MORE_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'calendar', label: 'Календарь' },
  { id: 'goals', label: 'Цели' },
  { id: 'assessment', label: 'Исследование' },
  { id: 'analytics', label: 'Аналитика' },
];

function resolveSpaceGroup(tab: WorkspaceTab, profileMode: UserProfile['mode']): SpaceGroupId {
  if (tab === 'relationships') return 'duo';
  if (tab === 'care') return 'care';
  if ((tab === 'reminders' || tab === 'memory') && profileMode === 'care') return 'care';
  return 'solo';
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  theme: _theme,
  profile,
  aiConfigured: _aiConfigured,
  authStatus,
  onSelectTab,
  onToggleTheme: _onToggleTheme,
  onOpenAiSettings: _onOpenAiSettings,
  onLockSession,
  onOpenGuide: _onOpenGuide,
  onSignOutToWelcome,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  const [activeAccent, setActiveAccent] = useState<string>(() => resolveThemePalette(getHudConfig()).cssAccent);
  const colorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const unsub = subscribeHudConfig((cfg) => {
      const pal = resolveThemePalette(cfg);
      setActiveAccent(pal.cssAccent);
      const root = document.documentElement.style;
      root.setProperty('--studio-accent', pal.cssAccent);
      root.setProperty('--studio-accent-soft', pal.cssAccentSoft);
      root.setProperty('--accent', pal.cssAccent);
      root.setProperty('--accent-soft', pal.cssAccentSoft);
      root.setProperty('--obs-amber', pal.cssAccent);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!colorOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (colorRef.current && !colorRef.current.contains(e.target as Node)) {
        setColorOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [colorOpen]);

  const applyAccent = (hex: string) => {
    setActiveAccent(hex);
    try { localStorage.setItem('dp:universe-accent', hex); } catch {}
    updateHudConfig({ customAccent: hex === '#ffffff' ? null : hex });
  };
  const moreWrapRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (moreWrapRef.current && !moreWrapRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreOpen]);
  const showWorkspaceBar = activeTab !== 'landing' && activeTab !== 'crisis';
  const activeSpace = resolveSpaceGroup(activeTab, profile.mode);
  const canSeeCare =
    profile.mode === 'care' ||
    authStatus?.accountRole === 'specialist' ||
    authStatus?.accountRole === 'care_admin';
  const showSoloSubNav =
    activeSpace === 'solo' && activeTab !== 'reminders' && activeTab !== 'memory';
  const activeInMore = SOLO_MORE_TABS.some((t) => t.id === activeTab);

  return (
    <header className="site-header">
      <div className="header-inner">
        <button
          type="button"
          className="brand-button"
          onClick={() => onSelectTab('landing')}
          aria-label="ANDROMEDA — на главную"
        >
          <BrandMark size={24} />
          <span className="brand-wordmark">ANDROMEDA</span>
        </button>

        {activeTab === 'landing' && (
          <nav className="header-nav" aria-label="Разделы системы">
            <button type="button" className="nav-link" onClick={() => onSelectTab('universe')}>
              Для себя
            </button>
            {profile.mode === 'personal' && (
              <button type="button" className="nav-link" onClick={() => onSelectTab('relationships')}>
                Для двоих
              </button>
            )}
            {canSeeCare && (
              <button type="button" className="nav-link" onClick={() => onSelectTab('care')}>
                Со специалистом
              </button>
            )}
          </nav>
        )}

        <div className="header-actions">
          <span
            className="profile-badge-pill"
            data-mode={profile.mode}
            title={`Активный профиль: ${profile.displayName}`}
          >
            {profile.mode === 'care' ? 'Специалист' : 'Личный'}
          </span>

          <button
            type="button"
            className="icon-pill-btn"
            aria-current={activeTab === 'reminders' ? 'page' : undefined}
            onClick={() => onSelectTab('reminders')}
            aria-label="Напоминания и Telegram"
          >
            <span>Напоминания</span>
          </button>

          <button
            type="button"
            className="icon-pill-btn"
            aria-current={activeTab === 'memory' ? 'page' : undefined}
            onClick={() => onSelectTab('memory')}
            aria-label="Настройки, приватность и данные"
          >
            <span>Настройки</span>
          </button>

          {authStatus?.hasAccount && authStatus.authenticated ? (
            <button
              type="button"
              className="icon-pill-btn"
              onClick={onLockSession}
              aria-label="Заблокировать доступ"
            >
              <span>Выйти</span>
            </button>
          ) : (
            onSignOutToWelcome && (
              <button
                type="button"
                className="icon-pill-btn"
                onClick={onSignOutToWelcome}
                aria-label="Вернуться на приветственный сайт"
              >
                <span>Выйти</span>
              </button>
            )
          )}

          <div className="obs-accent-picker" ref={colorRef}>
            <button
              type="button"
              className="icon-pill-btn"
              aria-expanded={colorOpen}
              aria-label="Цвет акцента сайта и 3D"
              onClick={() => setColorOpen((v) => !v)}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  background: activeAccent,
                  boxShadow: `0 0 10px ${activeAccent}`,
                  display: 'inline-block',
                }}
              />
              <span>Цвет</span>
            </button>
            {colorOpen && (
              <div className="obs-accent-popover" role="group" aria-label="Выбор цвета света">
                {HEADER_ACCENT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className="obs-accent-swatch"
                    aria-label={`Цвет ${hex}`}
                    aria-pressed={activeAccent.toLowerCase() === hex.toLowerCase()}
                    style={{
                      background: hex,
                      boxShadow: activeAccent.toLowerCase() === hex.toLowerCase() ? `0 0 0 2px #030303, 0 0 0 3px ${hex}` : undefined,
                    }}
                    onClick={() => applyAccent(hex)}
                  />
                ))}
                <label className="obs-swatch-rainbow" title="Свой RGB цвет">
                  <input
                    type="color"
                    aria-label="Свой RGB цвет"
                    value={/^#[0-9a-fA-F]{6}$/.test(activeAccent) ? activeAccent : '#ffffff'}
                    onChange={(e) => applyAccent(e.target.value)}
                    style={{ opacity: 0, width: '100%', height: '100%', cursor: 'pointer', position: 'absolute', inset: 0 }}
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      </div>

      {showWorkspaceBar && (
        <>
          <nav className="workspace-nav-bar workspace-spaces-bar" aria-label="Разделы ANDROMEDA">
            <div className="workspace-nav-inner">
              <button
                type="button"
                className="workspace-space-pill"
                aria-current={activeSpace === 'solo' ? 'true' : undefined}
                onClick={() => onSelectTab('universe')}
              >
                Для себя
              </button>
              {profile.mode === 'personal' && (
                <button
                  type="button"
                  className="workspace-space-pill"
                  aria-current={activeSpace === 'duo' ? 'true' : undefined}
                  onClick={() => onSelectTab('relationships')}
                >
                  Для двоих
                </button>
              )}
              {canSeeCare && (
                <button
                  type="button"
                  className="workspace-space-pill"
                  aria-current={activeSpace === 'care' ? 'true' : undefined}
                  onClick={() => onSelectTab('care')}
                >
                  Со специалистом
                </button>
              )}
            </div>
          </nav>

          {showSoloSubNav && (
            <nav
              ref={moreWrapRef}
              className="workspace-nav-bar"
              aria-label="Навигация внутри выбранного пространства"
              style={{ position: 'relative' }}
            >
              <div className="workspace-nav-inner">
                {SOLO_PRIMARY_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="workspace-tab-btn"
                    aria-current={activeTab === t.id ? 'page' : undefined}
                    onClick={() => {
                      setMoreOpen(false);
                      onSelectTab(t.id);
                    }}
                  >
                    {t.label}
                  </button>
                ))}
                <button
                  type="button"
                  className="workspace-tab-btn"
                  aria-expanded={moreOpen}
                  aria-haspopup="menu"
                  aria-current={activeInMore ? 'page' : undefined}
                  onClick={() => setMoreOpen((v) => !v)}
                >
                  {activeInMore
                    ? SOLO_MORE_TABS.find((t) => t.id === activeTab)?.label || 'Ещё'
                    : 'Ещё ▾'}
                </button>
              </div>

              {moreOpen && (
                <div
                  role="menu"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    zIndex: 180,
                    width: '216px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                    padding: '6px',
                    borderRadius: '14px',
                    background: 'rgba(8, 8, 11, 0.96)',
                    backdropFilter: 'blur(20px)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    boxShadow: '0 22px 54px rgba(0, 0, 0, 0.78)',
                  }}
                >
                  {SOLO_MORE_TABS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="menuitem"
                      className="workspace-tab-btn"
                      aria-current={activeTab === t.id ? 'page' : undefined}
                      style={{
                        textAlign: 'left',
                        justifyContent: 'flex-start',
                        borderRadius: '9px',
                        padding: '0.5rem 0.7rem',
                        background: activeTab === t.id ? 'var(--accent-soft)' : 'transparent',
                      }}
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
            </nav>
          )}
        </>
      )}
    </header>
  );
};
