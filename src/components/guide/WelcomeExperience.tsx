import React, { useState } from 'react';
import { BrandMark } from '../Icons';
import { OrbitalCoreCanvas } from '../OrbitalCoreCanvas';

export type StartDirectionTab = 'universe' | 'tracker' | 'assessment' | 'assistant' | 'dashboard';

interface WelcomeExperienceProps {
  onStartTour: () => void;
  onSkipToWorkspace: (preferredTab?: StartDirectionTab) => void;
}

const DIRECTIONS: readonly { id: StartDirectionTab; label: string; hint: string }[] = [
  { id: 'universe', label: 'Личная вселенная', hint: 'Создать первую сферу и запись' },
  { id: 'tracker', label: 'Записать состояние', hint: 'Короткая отметка дня за 15 секунд' },
  { id: 'assessment', label: 'Психологические опросники', hint: 'Самоисследование с пояснениями' },
  { id: 'assistant', label: 'AI-помощник', hint: 'Спокойный разбор мыслей' },
  { id: 'dashboard', label: 'Обзор разделов', hint: 'Посмотреть, что внутри' },
];

export const WelcomeExperience: React.FC<WelcomeExperienceProps> = ({
  onStartTour,
  onSkipToWorkspace,
}) => {
  const [selected, setSelected] = useState<StartDirectionTab>('universe');

  return (
    <main className="guide-welcome" aria-labelledby="guide-welcome-title">
      <div className="guide-welcome__canvas" aria-hidden="true">
        <OrbitalCoreCanvas mode="orb" className="obs-canvas-fill" activity={0.4} />
      </div>
      <div className="guide-welcome__vignette" aria-hidden="true" />

      <section className="guide-welcome__content">
        <div className="guide-welcome__brand">
          <BrandMark size={18} />
          <span>ANDROMEDA</span>
        </div>

        <h1 id="guide-welcome-title" className="guide-welcome__title">
          Добро пожаловать в ANDROMEDA
        </h1>

        <p className="guide-welcome__subtitle">
          Личное пространство для исследования себя, сохранения воспоминаний, понимания собственных состояний, развития и, при желании, совместного взаимодействия с близким человеком.
        </p>

        <div className="p7-dir-wrap" role="radiogroup" aria-label="С чего начать">
          <span className="guide-kicker">С чего хочешь начать? (необязательно — можно переключиться позже)</span>
          <div className="p7-dir-grid">
            {DIRECTIONS.map((d) => {
              const active = d.id === selected;
              return (
                <button
                  key={d.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`p7-dir-btn ${active ? 'p7-dir-btn--active' : ''}`}
                  onClick={() => setSelected(d.id)}
                >
                  <span className="p7-dir-label">{d.label}</span>
                  <span className="p7-dir-hint">{d.hint}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="guide-welcome__actions">
          <button
            type="button"
            className="guide-btn-primary"
            onClick={() => {
              if (selected === 'universe') onStartTour();
              else onSkipToWorkspace(selected);
            }}
          >
            {selected === 'universe' ? 'Начать знакомство' : 'Перейти в раздел'}
          </button>
          <button
            type="button"
            className="guide-btn-secondary"
            onClick={() => onSkipToWorkspace(selected)}
          >
            Сразу без тура
          </button>
        </div>

        <p className="guide-welcome__caption">
          SOLO полностью приватен; DUO создаётся только по обоюдному согласию. Не является медицинской диагностикой или заменой специалиста.
        </p>
      </section>
    </main>
  );
};
