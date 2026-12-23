import React from 'react';
import { ANALYSIS_STAGES, type AnalysisStageId } from '../../shared/types';
import { CheckIcon } from './Icons';

export type StageVisualState = 'pending' | 'running' | 'completed' | 'error';

export interface StageStateMap {
  state: StageVisualState;
  detail?: string;
}

export interface AnalysisErrorState {
  stage: AnalysisStageId;
  code: string;
  message: string;
  hint: string;
}

interface AnalysisViewProps {
  stages: Record<AnalysisStageId, StageStateMap>;
  error: AnalysisErrorState | null;
  onRetry: () => void;
  onOpenAiSettings: () => void;
  onRequestConsent: () => void;
  onBackToAssessment: () => void;
}

export const AnalysisView: React.FC<AnalysisViewProps> = ({
  stages,
  error,
  onRetry,
  onOpenAiSettings,
  onRequestConsent,
  onBackToAssessment,
}) => {
  return (
    <main className="analysis-stage stage-enter animate-enter">
      <div>
        <span className="section-kicker">Серверный анализ профиля</span>
        <h1 className="analysis-title" style={{ marginTop: '0.5rem' }}>
          {error ? 'Формирование 16-раздельного отчёта прервано' : 'Анализ ответов и шкал'}
        </h1>
        <p className="analysis-lead">
          {error
            ? 'Обработка остановлена. Система никогда не подменяет реальный анализ фиктивными результатами.'
            : 'Выполняются реальные серверные этапы обработки данных, стандартизированных шкал и синтеза выводов.'}
        </p>
      </div>

      <ol className="stages-list" aria-live="polite">
        {ANALYSIS_STAGES.map((stage, idx) => {
          const current = stages[stage.id] ?? { state: 'pending' as StageVisualState };
          return (
            <li key={stage.id} className="stage-row" data-state={current.state}>
              <div className="stage-marker" aria-hidden="true">
                {current.state === 'completed' ? (
                  <CheckIcon />
                ) : current.state === 'running' ? (
                  <span className="spinner-ring" />
                ) : current.state === 'error' ? (
                  '!'
                ) : (
                  idx + 1
                )}
              </div>
              <div>
                <div className="stage-label">{stage.label}</div>
                <div className="stage-desc">{current.detail || stage.description}</div>
              </div>
            </li>
          );
        })}
      </ol>

      {error && (
        <div className="error-panel" role="alert">
          <div className="error-title">Ошибка ({error.code})</div>
          <p className="error-message">{error.message}</p>
          <p className="error-hint">{error.hint}</p>
          <div className="error-actions">
            {error.code === 'CONSENT_REQUIRED' ? (
              <button type="button" className="btn-accent" onClick={onRequestConsent}>
                Дать согласие на ИИ-анализ
              </button>
            ) : (
              <button type="button" className="btn-accent" onClick={onOpenAiSettings}>
                Настроить серверный ИИ
              </button>
            )}
            <button type="button" className="btn-secondary" onClick={onRetry}>
              Повторить анализ
            </button>
            <button type="button" className="btn-secondary" onClick={onBackToAssessment}>
              Вернуться к исследованию
            </button>
          </div>
        </div>
      )}
    </main>
  );
};
