import React, { useMemo, useState } from 'react';
import { AndromedaShader } from './AndromedaShader';
import { OrbitalCoreCanvas } from './OrbitalCoreCanvas';
import { ObsidianHeroCanvas, type ObsidianHeroSceneIndex } from './ObsidianHeroCanvas';
import { StudioHudInspector } from './StudioHudInspector';
import type { HubNodeMeta } from '../webgl/types';
import { ArrowRightIcon, CalendarIcon } from './Icons';
import { useVisualEdition } from '../utils/visualEdition';

interface LandingViewProps {
  answeredCount: number;
  totalQuestions: number;
  hasReports: boolean;
  hasConversations: boolean;
  onStartResearch: () => void;
  onResumeResearch: () => void;
  onOpenCalendar: () => void;
  onOpenAssistant: (seedPrompt?: string) => void;
  onOpenDashboard: () => void;
  onOpenHabits: () => void;
  onOpenUniverse: () => void;
  onOpenDuo: () => void;
  userName?: string;
  onOpenGuide?: () => void;
  inspectorHintDismissed?: boolean;
  onDismissInspectorHint?: () => void;
}

type HeroAtmosphere = 'rings' | 'web' | 'vortex' | 'tree' | 'nebula' | 'galaxy';

const WEEKDAYS = ['П', 'В', 'С', 'Ч', 'П', 'С', 'В'];

export const LandingView: React.FC<LandingViewProps> = ({
  answeredCount,
  totalQuestions,
  hasReports,
  hasConversations,
  onStartResearch,
  onResumeResearch,
  onOpenCalendar,
  onOpenAssistant,
  onOpenDashboard,
  onOpenHabits,
  onOpenUniverse,
  onOpenDuo,
  onOpenGuide: _onOpenGuide,
  inspectorHintDismissed,
  onDismissInspectorHint,
}) => {
  const hasProgress = answeredCount > 0;
  const [atmosphere, setAtmosphere] = useState<HeroAtmosphere>('rings');
  const [motionPaused, setMotionPaused] = useState(false);
  const [quickPrompt, setQuickPrompt] = useState('');
  const [focusedNode, setFocusedNode] = useState<HubNodeMeta | null>(null);
  const [hudOpen, setHudOpen] = useState(false);
  const [edition] = useVisualEdition();

  const progressRatio = totalQuestions > 0 ? Math.min(1, answeredCount / totalQuestions) : 0;

  const calendarMeta = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const today = now.getDate();
    const monthLabel = now.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
    const firstDay = new Date(year, month, 1).getDay();
    const offset = (firstDay + 6) % 7; // Monday start
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<number | null> = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    return { monthLabel, today, cells: cells.slice(0, 28 + (cells.length > 28 ? 7 : 0)) };
  }, []);

  const meterHeights = useMemo(() => {
    if (progressRatio <= 0) {
      return [0.22, 0.3, 0.26, 0.36, 0.28, 0.32, 0.24, 0.2];
    }
    return [0.28, 0.42, 0.36, 0.62, 0.54, 0.78, 0.48, Math.max(0.24, progressRatio)];
  }, [progressRatio]);
  const activeBarCount = Math.round(progressRatio * 8);

  const handleCommandSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickPrompt.trim();
    setQuickPrompt('');
    onOpenAssistant(text || undefined);
  };

  return (
    <main className="obs-landing">
      {/* 1. OBSIDIAN AI ORB SHELL (Ref1 0.4s / 2.8s - 6.8s) */}
      <section className="obs-shell-hero obs-grid-bg" aria-labelledby="hero-heading">
        <div className="obs-hero-canvas-layer">
          {(atmosphere === 'rings' || atmosphere === 'web' || atmosphere === 'vortex' || atmosphere === 'tree') && (
            <ObsidianHeroCanvas
              activeScene={
                atmosphere === 'rings'
                  ? 0
                  : atmosphere === 'web'
                    ? 1
                    : atmosphere === 'vortex'
                      ? 2
                      : 3
              }
              paused={motionPaused}
              allowWheelPassThrough={true}
              onFocusNode={setFocusedNode}
            />
          )}
          {atmosphere === 'nebula' && (
            <OrbitalCoreCanvas
              mode="nebula"
              paused={motionPaused}
              className={edition === 'luxe' ? undefined : 'obs-mono-canvas'}
            />
          )}
          {atmosphere === 'galaxy' && !motionPaused && (
            <div className={edition === 'luxe' ? undefined : 'obs-mono-canvas'} style={{ position: 'absolute', inset: 0 }}>
              <AndromedaShader />
            </div>
          )}
        </div>

        {(atmosphere === 'rings' || atmosphere === 'web' || atmosphere === 'vortex' || atmosphere === 'tree') && (
          <StudioHudInspector
            activeScene={
              (atmosphere === 'rings'
                ? 0
                : atmosphere === 'web'
                  ? 1
                  : atmosphere === 'vortex'
                    ? 2
                    : 3) as ObsidianHeroSceneIndex
            }
            focusedNode={focusedNode}
            open={hudOpen}
            onOpenChange={setHudOpen}
            inspectorHintDismissed={inspectorHintDismissed}
            onDismissInspectorHint={onDismissInspectorHint}
            onSelectScene={(scene) => {
              const map: HeroAtmosphere[] = ['rings', 'web', 'vortex', 'tree'];
              setAtmosphere(map[scene] ?? 'rings');
            }}
            onResetComplete={() => setFocusedNode(null)}
          />
        )}

        {/* Left glass rail */}
        <aside className="obs-rail obs-anim-up" aria-label="Сводка">
          <div className="obs-widget">
            <div className="obs-widget-head">
              <span>Сейчас</span>
              <span className="obs-dot obs-dot--amber" aria-hidden="true" />
            </div>
            <button type="button" className="obs-widget-row" onClick={onOpenUniverse}>
              <span>Вселенная SOLO</span>
              <span style={{ color: 'var(--obs-amber)', fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}>
                3D / Дерево
              </span>
            </button>
            <button
              type="button"
              className="obs-widget-row"
              onClick={hasProgress ? onResumeResearch : onStartResearch}
            >
              <span>Исследование</span>
              <span style={{ color: 'var(--obs-muted)', fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}>
                {answeredCount}/{totalQuestions}
              </span>
            </button>
            <button type="button" className="obs-widget-row" onClick={() => onOpenAssistant()}>
              <span>Диалог с ИИ</span>
              <span style={{ color: 'var(--obs-cyan)', fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}>
                {hasConversations ? 'Активен' : 'Новый'}
              </span>
            </button>
          </div>

          <div className="obs-widget">
            <div className="obs-widget-head">
              <span>Вопросы исследования</span>
              <span>{answeredCount}/{totalQuestions}</span>
            </div>
            <div className="obs-meter-bars" aria-hidden="true">
              {meterHeights.map((h, i) => (
                <span
                  key={i}
                  className={`obs-meter-bar${i < activeBarCount ? ' obs-meter-bar--active' : ''}`}
                  style={{ height: `${Math.round(h * 100)}%` }}
                />
              ))}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', lineHeight: 1.4 }}>
              Только заполненность анкеты — не оценка состояния
            </div>
            <button type="button" className="obs-widget-row" onClick={onOpenHabits}>
              <span>Привычки и цели</span>
              <span className="obs-dot obs-dot--sage" aria-hidden="true" />
            </button>
          </div>
        </aside>

        {/* Center orbital stage — quick-nav pills cleanly centered at top so 3D Andromeda breathes */}
        <div className="obs-center-stage" style={{ justifyContent: 'space-between', paddingTop: '1.2rem', paddingBottom: '0.5rem' }}>
          <nav className="obs-orbital-arc" aria-label="Быстрый переход по орбите" style={{ marginInline: 'auto', justifyContent: 'center' }}>
            <button type="button" className="obs-orb-pill" onClick={onOpenUniverse}>
              <span className="obs-dot obs-dot--amber" aria-hidden="true" />
              <span>Вселенная</span>
            </button>
            <button type="button" className="obs-orb-pill" onClick={() => onOpenAssistant()}>
              <span className="obs-dot obs-dot--cyan" aria-hidden="true" />
              <span>Диалог</span>
            </button>
            <button
              type="button"
              className="obs-orb-pill"
              onClick={hasProgress ? onResumeResearch : onStartResearch}
            >
              <span className="obs-dot obs-dot--copper" aria-hidden="true" />
              <span>Тест</span>
            </button>
            <button type="button" className="obs-orb-pill" onClick={onOpenHabits}>
              <span className="obs-dot obs-dot--sage" aria-hidden="true" />
              <span>Привычки</span>
            </button>
            <button type="button" className="obs-orb-pill" onClick={onOpenCalendar}>
              <span>Календарь</span>
            </button>
            {(hasReports || hasProgress) && (
              <button type="button" className="obs-orb-pill" onClick={onOpenDashboard}>
                <span>Профиль</span>
              </button>
            )}
          </nav>

          <div className="obs-center-caption obs-anim-up">
            <h1
              id="hero-heading"
              className="obs-eyebrow"
              style={{
                margin: 0,
                color: edition === 'luxe' ? '#e2b47c' : '#ffffff',
                fontSize: 'clamp(0.85rem, 1.3vw, 1.05rem)',
                letterSpacing: '0.28em',
                textShadow:
                  edition === 'luxe'
                    ? '0 0 28px rgba(226, 180, 124, 0.35), 0 2px 14px rgba(0, 0, 0, 0.9)'
                    : '0 0 24px rgba(255, 255, 255, 0.4), 0 2px 14px rgba(0, 0, 0, 0.92)',
              }}
            >
              ANDROMEDA
            </h1>
          </div>
        </div>

        {/* Right glass rail */}
        <aside className="obs-rail obs-anim-up" aria-label="Календарь и вход">
          <div className="obs-widget">
            <div className="obs-widget-head">
              <span>{calendarMeta.monthLabel}</span>
              <button
                type="button"
                onClick={onOpenCalendar}
                style={{
                  background: 'transparent',
                  border: 0,
                  color: 'var(--obs-amber)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                  padding: '2px 0',
                }}
              >
                Открыть
              </button>
            </div>
            <div className="obs-mini-cal" aria-hidden="true">
              {WEEKDAYS.map((d, i) => (
                <span key={`w-${i}`} className="obs-mini-cal-day" style={{ opacity: 0.45 }}>
                  {d}
                </span>
              ))}
              {calendarMeta.cells.map((day, idx) => (
                <span
                  key={`d-${idx}`}
                  className={`obs-mini-cal-day${day === calendarMeta.today ? ' obs-mini-cal-day--today' : ''}`}
                >
                  {day ?? ''}
                </span>
              ))}
            </div>
          </div>

          <div className="obs-widget">
            <div className="obs-widget-head">
              <span>Режим старта</span>
              <span className="obs-dot obs-dot--cyan" aria-hidden="true" />
            </div>
            <button type="button" className="obs-btn-white" style={{ width: '100%', justifyContent: 'center' }} onClick={onOpenUniverse}>
              <span>Войти во вселенную</span>
              <ArrowRightIcon />
            </button>
            <button type="button" className="obs-btn-ghost" style={{ width: '100%', justifyContent: 'center' }} onClick={onOpenCalendar}>
              <CalendarIcon />
              <span>Открыть календарь</span>
            </button>
          </div>
        </aside>

        {/* Bottom floating command dock + live atmosphere switcher */}
        <div className="obs-command-dock">
          <div className="obs-mode-pills" role="group" aria-label="Стиль фона">
            <button
              type="button"
              className="obs-mode-pill"
              aria-pressed={atmosphere === 'rings'}
              onClick={() => setAtmosphere('rings')}
            >
              Кольца
            </button>
            <button
              type="button"
              className="obs-mode-pill"
              aria-pressed={atmosphere === 'web'}
              onClick={() => setAtmosphere('web')}
            >
              Паутина
            </button>
            <button
              type="button"
              className="obs-mode-pill"
              aria-pressed={atmosphere === 'vortex'}
              onClick={() => setAtmosphere('vortex')}
            >
              Вихрь
            </button>
            <button
              type="button"
              className="obs-mode-pill"
              aria-pressed={atmosphere === 'tree'}
              onClick={() => setAtmosphere('tree')}
            >
              Дерево
            </button>
            <button
              type="button"
              className="obs-mode-pill"
              aria-pressed={atmosphere === 'nebula'}
              onClick={() => setAtmosphere('nebula')}
            >
              Галактика
            </button>
          </div>

          <form className="obs-command-form" onSubmit={handleCommandSubmit}>
            <input
              type="text"
              className="obs-command-input"
              value={quickPrompt}
              onChange={(e) => setQuickPrompt(e.target.value)}
              placeholder="Расскажи, что случилось — разберу и предложу, куда сохранить..."
              aria-label="Быстрый вопрос помощнику"
            />
            <button type="submit" className="obs-btn-white" style={{ padding: '0.45rem 0.95rem' }}>
              <span>Спросить</span>
            </button>
          </form>

          <button
            type="button"
            className="obs-btn-ghost"
            onClick={() => setMotionPaused((v) => !v)}
          >
            {motionPaused ? 'Включить фон' : 'Пауза'}
          </button>
        </div>
      </section>

      <div className="obs-shimmer-line" aria-hidden="true" />

      {/* 2. DENSE 3D POINT-CLOUD MOUNTAIN TELEMETRY (Clean header ABOVE peaks) */}
      <section className="obs-grid-bg" aria-label="Модель динамики" style={{ borderBottom: '1px solid var(--obs-border)' }}>
        <div className="obs-telemetry-bar">
          <div>
            <div className="obs-mono-label">Прогресс исследования</div>
            <div className="obs-metric-big">
              {hasProgress ? `${answeredCount} / ${totalQuestions}` : '01 — 18'}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="obs-mono-label">Человек × Ситуация × Состояние × Время</div>
            <div className="obs-metric-big">SOLO · DUO · CARE</div>
          </div>
        </div>

        <div className="obs-telemetry-stage">
          <OrbitalCoreCanvas
            mode="mountain"
            paused={motionPaused}
            className={edition === 'luxe' ? 'obs-canvas-fill' : 'obs-canvas-fill obs-mono-canvas'}
          />
        </div>
      </section>

      {/* 3. MATTE OBSIDIAN SPACE CARDS */}
      <section className="obs-cards-section" aria-labelledby="pillars-heading">
        <h2 id="pillars-heading" className="obs-section-title">
          Куда можно пойти дальше
        </h2>

        <div className="obs-cards-grid">
          <article className="obs-card">
            <span className="obs-card-icon">01</span>
            <h3 className="obs-card-title">Для себя — живое дерево историй</h3>
            <p className="obs-card-body">
              Каждая звезда — не декор, а реальная ситуация, мысль или чувство. Переключай вид между живым деревом и космосом.
            </p>
            <div style={{ marginTop: 'auto', paddingTop: '0.6rem' }}>
              <button type="button" className="obs-btn-ghost" onClick={onOpenUniverse}>
                <span>Открыть дерево</span>
                <ArrowRightIcon />
              </button>
            </div>
          </article>

          <article className="obs-card">
            <span className="obs-card-icon">02</span>
            <h3 className="obs-card-title">Для двоих — две галактики</h3>
            <p className="obs-card-body">
              Две живые галактики и общий мост моментов между ними. Приватное остаётся только у тебя.
            </p>
            <div style={{ marginTop: 'auto', paddingTop: '0.6rem' }}>
              <button type="button" className="obs-btn-ghost" onClick={onOpenDuo}>
                <span>Открыть для двоих</span>
                <ArrowRightIcon />
              </button>
            </div>
          </article>

          <article className="obs-card">
            <span className="obs-card-icon">03</span>
            <h3 className="obs-card-title">Помощь со специалистом</h3>
            <p className="obs-card-body">
              Отдельная закрытая среда для работы с психологом или врачом. Открываешь только то, что хочешь, и отзываешь доступ в один клик.
            </p>
            <div style={{ marginTop: 'auto', paddingTop: '0.6rem' }}>
              <button type="button" className="obs-btn-ghost" onClick={hasReports || hasProgress ? onOpenDashboard : onStartResearch}>
                <span>{hasReports || hasProgress ? 'Открыть профиль' : 'Начать исследование'}</span>
              </button>
            </div>
          </article>
        </div>
      </section>

      {/* 4. PARTICLE HORIZON FOOTER (Photo 5) */}
      <footer className="obs-horizon-footer">
        <OrbitalCoreCanvas
          mode="horizon"
          paused={motionPaused}
          className={edition === 'luxe' ? 'obs-canvas-fill' : 'obs-canvas-fill obs-mono-canvas'}
        />
        <div className="obs-horizon-inner">
          <div className="obs-horizon-cta-row">
            <p className="obs-horizon-headline">
              Пойми себя <strong>и тех, кто рядом</strong> — в своём темпе
            </p>
            <button type="button" className="obs-btn-white" onClick={onOpenUniverse}>
              <span>Начать</span>
              <ArrowRightIcon />
            </button>
          </div>
          <div className="obs-footer-meta">
            <span>ANDROMEDA</span>
            <span>Не заменяет врача или психотерапевта</span>
          </div>
        </div>
      </footer>
    </main>
  );
};
