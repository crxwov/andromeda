import React from 'react';
import { ArrowRightIcon, CalendarIcon } from './Icons';

interface LandingViewProps {
  answeredCount: number;
  totalQuestions: number;
  hasReports: boolean;
  hasConversations: boolean;
  onStartResearch: () => void;
  onResumeResearch: () => void;
  onOpenCalendar: () => void;
  onOpenAssistant: () => void;
  onOpenDashboard: () => void;
  onOpenHabits: () => void;
}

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
}) => {
  const hasProgress = answeredCount > 0;

  return (
    <main className="landing-main stage-enter animate-enter">
      <section className="hero-section" aria-labelledby="hero-heading">
        <div className="hero-eyebrow">
          <span className="hero-eyebrow-dot" aria-hidden="true" />
          <span>DEEP PROFILE · PERSONAL AI SUPPORT ECOSYSTEM</span>
        </div>

        <h1 id="hero-heading" className="hero-title">
          Пойми себя. Разберись в происходящем.
          <br />
          Начни менять то, что тебя беспокоит
        </h1>

        <p className="hero-subtitle">
          Единая интеллектуальная платформа психологической поддержки, глубокого самоисследования, анализа привычек и долгосрочного сопровождения.
        </p>

        <div className="hero-format-strip" role="list" aria-label="Основные возможности">
          <div className="format-item" role="listitem">
            <span className="format-num">01</span>
            <span className="format-title">Психологическое исследование и привычки</span>
            <p className="format-desc">
              Более 150 прямых вопросов по блокам A–M и отдельный модуль вредных привычек, никотина, алкоголя, веществ и триггеров.
            </p>
          </div>
          <div className="format-item" role="listitem">
            <span className="format-num">02</span>
            <span className="format-title">ИИ-помощник и персональные планы</span>
            <p className="format-desc">
              Адаптивный диалог с памятью, разграничение фактов и предположений, доказательные техники и личные цели.
            </p>
          </div>
          <div className="format-item" role="listitem">
            <span className="format-num">03</span>
            <span className="format-title">Календарь, трекер, Telegram и Android</span>
            <p className="format-desc">
              Единая синхронизированная система: день/неделя/месяц, 10-пунктный трекер, аналитика динамики, Care Mode и шифрование.
            </p>
          </div>
        </div>

        <div className="hero-cta-row">
          <button
            type="button"
            className="btn-primary"
            onClick={hasProgress ? onResumeResearch : onStartResearch}
          >
            <span>
              {hasProgress
                ? `Вернуться к исследованию (${answeredCount} из ${totalQuestions})`
                : 'Начать исследование'}
            </span>
            <ArrowRightIcon />
          </button>

          <button type="button" className="btn-secondary" onClick={onOpenHabits}>
            <span>Вредные привычки</span>
          </button>

          <button type="button" className="btn-secondary" onClick={onOpenCalendar}>
            <CalendarIcon />
            <span>Открыть календарь</span>
          </button>

          <button type="button" className="btn-secondary" onClick={onOpenAssistant}>
            <span>{hasConversations ? 'Продолжить работу с ИИ' : 'ИИ-помощник'}</span>
          </button>

          {(hasReports || hasProgress) && (
            <button type="button" className="btn-secondary" onClick={onOpenDashboard}>
              Мой профиль
            </button>
          )}
        </div>

        <div className="hero-secondary-links">
          <span>UNDERSTAND YOURSELF. UNDERSTAND YOUR LIFE. UNDERSTAND EACH OTHER.</span>
        </div>
      </section>

      <section className="editorial-section" aria-labelledby="pillars-heading">
        <div className="section-header-grid">
          <span className="section-kicker">Архитектура системы</span>
          <div>
            <h2 id="pillars-heading" className="section-heading">
              Пять возможностей в едином цикле самопознания
            </h2>
            <p className="section-lead">
              DEEP PROFILE не ограничивается разовым тестом: каждая новая запись, цель и недельный обзор уточняют картину вашего состояния и помогают подбирать реалистичные шаги.
            </p>
          </div>
        </div>

        <div className="principles-grid">
          <article className="principle-card">
            <h3 className="principle-title">1. Исследование и скрининги</h3>
            <p className="principle-body">
              Отдельные вопросы без объединения симптомов: депрессия, страхи и тревожность, диссоциация, перепады энергии, восприятие, самооценка, отношения, след травмы и безопасность.
            </p>
          </article>

          <article className="principle-card">
            <h3 className="principle-title">2. Помощник и личные цели</h3>
            <p className="principle-body">
              Анализирует контекст вашего исследования, отличает факты от предположений, помогает формулировать посильные шаги и не обвиняет при пропусках.
            </p>
          </article>

          <article className="principle-card">
            <h3 className="principle-title">3. Безопасность и приватность</h3>
            <p className="principle-body">
              Отдельное согласие на ИИ-анализ, AES-256-GCM шифрование данных, хранение ключей только на сервере, изоляция PERSONAL MODE и CARE MODE, протокол кризисной помощи.
            </p>
          </article>
        </div>
      </section>

      <footer className="site-footer">
        <span>DEEP PROFILE · Персональная система психологического самоисследования</span>
        <span>Не является заменой очной консультации врача-психиатра, психотерапевта или психолога.</span>
      </footer>
    </main>
  );
};
