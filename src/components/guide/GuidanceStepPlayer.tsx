import React, { useState } from 'react';
import { getGuidanceScenarioById, type GuidanceScenarioId } from '../../data/guidanceRegistry';
import { getScenarioPercent, type ScenarioProgress } from '../../utils/andromedaGuide';
import { AiGuidancePanel } from './AiGuidancePanel';

interface GuidanceStepPlayerProps {
  scenarioId: GuidanceScenarioId | null;
  progress?: ScenarioProgress;
  aiConfigured?: boolean;
  consentGranted?: boolean;
  onRequestConsent?: () => void;
  onAdvance: (scenarioId: GuidanceScenarioId, stepIndex: number, version: number, totalSteps: number) => void;
  onSkipStep: (scenarioId: GuidanceScenarioId, stepIndex: number, version: number, totalSteps: number) => void;
  onSelectStep: (scenarioId: GuidanceScenarioId, stepIndex: number, version: number, totalSteps: number) => void;
  onDismissLater: (scenarioId: GuidanceScenarioId, version: number) => void;
  onReplay: (scenarioId: GuidanceScenarioId, version: number) => void;
  onClose: () => void;
}

export const GuidanceStepPlayer: React.FC<GuidanceStepPlayerProps> = ({
  scenarioId,
  progress,
  aiConfigured = false,
  consentGranted = false,
  onRequestConsent,
  onAdvance,
  onSkipStep,
  onSelectStep,
  onDismissLater,
  onReplay,
  onClose,
}) => {
  const [showAi, setShowAi] = useState(false);
  const [actionLock, setActionLock] = useState(false);

  const scenario = getGuidanceScenarioById(scenarioId);
  if (!scenario) return null;

  const total = scenario.steps.length;
  const sameVersion = progress && progress.version === scenario.version;
  const stepIndex = sameVersion ? Math.max(0, Math.min(total - 1, progress.currentStep)) : 0;
  const step = scenario.steps[stepIndex];
  const isCompleted = Boolean(sameVersion && progress.status === 'COMPLETED');
  const pct = getScenarioPercent(sameVersion ? progress : undefined, total);
  const isLast = stepIndex >= total - 1;

  const runGuarded = (fn: () => void) => {
    if (actionLock) return;
    setActionLock(true);
    try {
      fn();
    } finally {
      window.setTimeout(() => setActionLock(false), 180);
    }
  };

  return (
    <aside
      className="g6-player"
      role="region"
      aria-label={`Пошаговое сопровождение: ${scenario.title}`}
    >
      <div className="g6-player-head">
        <div>
          <span className="guide-kicker">
            Пошаговый гид · {scenario.title}
          </span>
          <h3 className="g6-player-title">
            {isCompleted ? 'Сценарий пройден' : `Шаг ${stepIndex + 1} из ${total}: ${step.title}`}
          </h3>
        </div>
        <button
          type="button"
          className="guide-icon-close"
          aria-label="Свернуть гид и продолжить позже"
          onClick={onClose}
        >
          ×
        </button>
      </div>

      <div className="g6-progress-row" aria-live="polite">
        <div className="g6-progress-track" aria-hidden="true">
          <div className="g6-progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <span className="g6-progress-label">{pct}% · осталось {Math.max(0, total - (isCompleted ? total : stepIndex + 1))}</span>
      </div>

      {isCompleted ? (
        <div className="g6-completed-box">
          <p className="g6-step-text">
            Ты прошёл все этапы «{scenario.title}». Инструкция не будет навязываться повторно — её всегда можно открыть заново.
          </p>
          <p className="guide-pref-desc">{scenario.privacyNote}</p>
          <div className="g6-player-actions">
            <button
              type="button"
              className="guide-btn-primary"
              onClick={onClose}
            >
              Готово
            </button>
            <button
              type="button"
              className="guide-btn-secondary"
              disabled={actionLock}
              onClick={() => runGuarded(() => onReplay(scenario.id, scenario.version))}
            >
              Пройти снова
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="g6-steps-grid">
            <div className="g6-step-cell">
              <span className="guide-kicker">1. Что мы сейчас делаем</span>
              <p className="g6-step-text">{step.whatWeDo}</p>
            </div>
            <div className="g6-step-cell">
              <span className="guide-kicker">2. Что от тебя требуется</span>
              <p className="g6-step-text">{step.whatIsRequired}</p>
            </div>
            <div className="g6-step-cell">
              <span className="guide-kicker">3. Как правильно заполнить</span>
              <p className="g6-step-text">{step.howToFill}</p>
              {step.examples.length > 0 && (
                <ul className="g6-example-list">
                  {step.examples.map((ex) => (
                    <li key={ex}>{ex}</li>
                  ))}
                </ul>
              )}
            </div>
            <div className="g6-step-cell">
              <span className="guide-kicker">4. Что будет дальше</span>
              <p className="g6-step-text">{step.whatNext}</p>
              {step.tip && <p className="g6-ai-static">{step.tip}</p>}
            </div>
          </div>

          <p className="guide-pref-desc">
            5. Проверка: {step.checkLabel}{step.optional ? ' (шаг необязателен)' : ''}. {scenario.privacyNote}
          </p>

          <div className="g6-player-actions">
            <button
              type="button"
              className="guide-btn-primary"
              disabled={actionLock}
              onClick={() => runGuarded(() => onAdvance(scenario.id, stepIndex, scenario.version, total))}
            >
              {isLast ? 'Завершить сценарий' : 'Дальше'}
            </button>
            {stepIndex > 0 && (
              <button
                type="button"
                className="guide-btn-secondary"
                disabled={actionLock}
                onClick={() => runGuarded(() => onSelectStep(scenario.id, stepIndex - 1, scenario.version, total))}
              >
                Назад
              </button>
            )}
            {step.optional && (
              <button
                type="button"
                className="guide-btn-secondary"
                disabled={actionLock}
                onClick={() => runGuarded(() => onSkipStep(scenario.id, stepIndex, scenario.version, total))}
              >
                Пропустить шаг
              </button>
            )}
            <button
              type="button"
              className="guide-link-btn"
              onClick={() => setShowAi((v) => !v)}
            >
              {showAi ? 'Скрыть AI' : 'Непонятно — спросить AI'}
            </button>
            <button
              type="button"
              className="guide-link-btn"
              onClick={() => {
                onDismissLater(scenario.id, scenario.version);
                onClose();
              }}
            >
              Сохранить и закрыть
            </button>
          </div>

          {showAi && (
            <AiGuidancePanel
              currentModule={scenario.moduleTab}
              questionTitle={`${scenario.title}: ${step.title}`}
              questionPrompt={`${step.whatWeDo} ${step.whatIsRequired}`}
              staticHint={step.tip || step.howToFill}
              staticExamples={step.examples}
              aiConfigured={aiConfigured}
              consentGranted={consentGranted}
              onRequestConsent={onRequestConsent}
            />
          )}
        </>
      )}
    </aside>
  );
};
