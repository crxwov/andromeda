import React, { useState } from 'react';
import type { AssessmentQuestion, DomainId } from '../../../shared/types';
import { resolveQuestionGuidance } from '../../data/questionGuidanceDetails';
import { AiGuidancePanel } from './AiGuidancePanel';

interface QuestionHelpDrawerProps {
  domainId: DomainId;
  question?: AssessmentQuestion;
  questionTitle: string;
  aiConfigured: boolean;
  consentGranted: boolean;
  defaultOpen?: boolean;
  onRequestConsent?: () => void;
  onInsertExample?: (exampleText: string) => void;
}

export const QuestionHelpDrawer: React.FC<QuestionHelpDrawerProps> = ({
  domainId,
  question,
  questionTitle,
  aiConfigured,
  consentGranted,
  defaultOpen = false,
  onRequestConsent,
  onInsertExample,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const [showAi, setShowAi] = useState(false);
  const meta = resolveQuestionGuidance(question, domainId);

  return (
    <div className="g6-qhelp">
      <div className="g6-qhelp-bar">
        <button
          type="button"
          className="guide-link-btn"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Скрыть пояснение' : 'Пояснение и примеры к вопросу'}
        </button>
        {meta.canSkip && (
          <span className="guide-pref-desc">Можно пропустить и вернуться позже</span>
        )}
      </div>

      {open && (
        <section className="g6-qhelp-card" aria-label="Пояснение к вопросу">
          <div className="g6-qhelp-grid">
            <div>
              <span className="guide-kicker">Смысл вопроса</span>
              <p className="g6-step-text">{meta.meaning}</p>
            </div>
            <div>
              <span className="guide-kicker">Зачем спрашиваем</span>
              <p className="g6-step-text">{meta.whyAsked}</p>
            </div>
          </div>

          <div>
            <span className="guide-kicker">Что можно написать</span>
            <p className="g6-step-text">{meta.whatToWrite}</p>
          </div>

          {meta.examples.length > 0 && (
            <div>
              <span className="guide-kicker">Примеры (не единственно верный ответ)</span>
              <div className="g6-example-chips">
                {meta.examples.map((ex) => (
                  <div key={ex} className="g6-example-item">
                    <span>{ex}</span>
                    {onInsertExample && (
                      <button
                        type="button"
                        className="g6-chip-btn"
                        onClick={() => onInsertExample(ex.replace(/^[«"]|[»"]$/g, ''))}
                      >
                        Взять как черновик
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <p className="g6-ai-static">Если сложно ответить: {meta.hint}</p>
          <p className="guide-pref-desc">{meta.nonClinicalNote}</p>

          <div className="g6-qhelp-actions">
            <button
              type="button"
              className="guide-btn-secondary"
              style={{ minHeight: 38, padding: '0.35rem 0.9rem', fontSize: '0.8rem' }}
              aria-expanded={showAi}
              onClick={() => setShowAi((v) => !v)}
            >
              {showAi ? 'Скрыть AI-помощь' : 'Спросить AI проще'}
            </button>
          </div>

          {showAi && (
            <AiGuidancePanel
              currentModule="assessment"
              questionId={question?.id}
              scenarioStep={question?.topicTag || domainId}
              questionTitle={questionTitle}
              questionPrompt={meta.meaning}
              staticHint={meta.hint}
              staticExamples={meta.examples}
              aiConfigured={aiConfigured}
              consentGranted={consentGranted}
              onRequestConsent={onRequestConsent}
            />
          )}
        </section>
      )}
    </div>
  );
};
