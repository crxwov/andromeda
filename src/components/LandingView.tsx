import React from 'react';
import type { StateCheckin } from '../../shared/types';
import { useScrollReveal, useScrollY } from '../utils/motion';
import { AndromedaShader } from './AndromedaShader';
import { ConstellationMap } from './ConstellationMap';
import type { WorkspaceTab } from './Header';
import { ArrowRightIcon } from './Icons';
import { OrbitWavesShader } from './OrbitWavesShader';

interface LandingViewProps {
  answeredCount: number;
  totalQuestions: number;
  checkins: StateCheckin[];
  activeGoalsCount: number;
  hasConversations: boolean;
  onStartResearch: () => void;
  onResumeResearch: () => void;
  onOpenAssistant: () => void;
  onOpenDashboard: () => void;
  onNavigateTab: (tab: WorkspaceTab) => void;
}

export const LandingView: React.FC<LandingViewProps> = ({
  answeredCount,
  totalQuestions,
  checkins,
  activeGoalsCount,
  hasConversations,
  onStartResearch,
  onResumeResearch,
  onOpenAssistant,
  onOpenDashboard,
  onNavigateTab,
}) => {
  useScrollReveal();
  const scrollY = useScrollY();

  const hasProgress = answeredCount > 0;
  const parallaxOffset = Math.min(scrollY * 0.2, 110);
  const heroOpacity = Math.max(0.12, 1 - scrollY / 680);
  const todayYear = new Date().getFullYear();

  return (
    <main className="andromeda-landing">
      {/* 1. Pure Unobstructed Full-Bleed M31 Andromeda Galaxy Hero */}
      <section className="andromeda-hero andromeda-hero--minimal" aria-labelledby="hero-heading">
        <div
          className="andromeda-hero-shader-wrap"
          style={{ transform: `translate3d(0, ${parallaxOffset}px, 0)` }}
        >
          <AndromedaShader />
        </div>

        <div className="hero-minimal-layout" style={{ opacity: heroOpacity }}>
          <div className="hero-minimal-copy">
            <h1 id="hero-heading" className="hero-display-title">
              андромеда
            </h1>
            <p className="hero-lead">
              личная обсерватория состояния, привычек и диалога
            </p>
            <div className="hero-actions">
              <button
                type="button"
                className="btn-orbital-primary"
                onClick={hasConversations ? onOpenAssistant : onOpenDashboard}
              >
                <span>{hasConversations ? 'продолжить' : 'войти'}</span>
                <ArrowRightIcon />
              </button>
              <button
                type="button"
                className="btn-orbital-ghost"
                onClick={hasProgress ? onResumeResearch : onStartResearch}
              >
                {hasProgress ? `исследование ${answeredCount}/${totalQuestions}` : 'исследование'}
              </button>
            </div>
          </div>

          <div className="hero-minimal-meta" aria-hidden="true">
            <span>m31 · ra 00h 42m 44s</span>
            <span>+41° 16′ 09″ · aes-256</span>
          </div>
        </div>

        <div className="hero-scroll-hint" aria-hidden="true">
          <span className="scroll-line" />
        </div>
      </section>

      {/* 2. Interactive Constellation Star Map */}
      <ConstellationMap
        checkinsCount={checkins.length}
        answeredCount={answeredCount}
        totalQuestions={totalQuestions}
        activeGoalsCount={activeGoalsCount}
        onNavigateTab={onNavigateTab}
      />

      {/* 3. Live WebGL2 Binary Orbit — Duo Bridge */}
      <section className="andromeda-duo-stage" aria-labelledby="duo-heading">
        <div className="duo-shader-backdrop">
          <OrbitWavesShader />
        </div>

        <div className="duo-overlay-content" data-reveal="">
          <span className="cosmos-eyebrow-mono">duo · две орбиты</span>
          <h2 id="duo-heading" className="duo-display-title">
            <span className="dim">рядом с </span>
            <span className="bright">другим человеком</span>
          </h2>
          <p className="duo-lead">
            пять уровней раскрытия, бережная подготовка сообщений и одноразовые 48-часовые приглашения — без процентов совместимости
          </p>
          <button
            type="button"
            className="btn-orbital-primary"
            onClick={() => onNavigateTab('relationships')}
          >
            <span>открыть отношения</span>
            <ArrowRightIcon />
          </button>
        </div>
      </section>

      {/* 4. Minimal Footer */}
      <footer className="andromeda-footer andromeda-footer--minimal">
        <div className="footer-links-row">
          <button type="button" onClick={() => onNavigateTab('dashboard')}>обзор</button>
          <button type="button" onClick={() => onNavigateTab('tracker')}>трекер</button>
          <button type="button" onClick={() => onNavigateTab('assistant')}>помощник</button>
          <button type="button" onClick={() => onNavigateTab('habits')}>привычки</button>
          <button type="button" onClick={() => onNavigateTab('relationships')}>отношения</button>
          <button type="button" onClick={() => onNavigateTab('memory')}>приватность</button>
        </div>

        <div className="footer-bottom">
          <span className="footer-brand">андромеда · {todayYear}</span>
          <span>не заменяет очную консультацию врача-психиатра, психотерапевта или психолога</span>
        </div>
      </footer>
    </main>
  );
};
