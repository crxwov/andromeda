import React from 'react';
import { BrandMark } from '../Icons';
import { OrbitalCoreCanvas } from '../OrbitalCoreCanvas';

interface WelcomeExperienceProps {
  onStartTour: () => void;
  onSkipToWorkspace: () => void;
}

export const WelcomeExperience: React.FC<WelcomeExperienceProps> = ({
  onStartTour,
  onSkipToWorkspace,
}) => {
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
          Пространство, в котором можно исследовать себя, сохранять важное и постепенно собирать собственную картину жизни.
        </p>

        <div className="guide-welcome__actions">
          <button type="button" className="guide-btn-primary" onClick={onStartTour}>
            Начать знакомство
          </button>
          <button type="button" className="guide-btn-secondary" onClick={onSkipToWorkspace}>
            Сначала самостоятельно
          </button>
        </div>

        <p className="guide-welcome__caption">
          Ты сможешь вернуться к обучению в любой момент.
        </p>
      </section>
    </main>
  );
};
