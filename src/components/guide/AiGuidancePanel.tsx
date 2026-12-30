import React, { useState } from 'react';
import { ApiClientError, apiRequest } from '../../utils/api';

interface AiGuidancePanelProps {
  currentModule: string;
  questionId?: string;
  scenarioStep?: string;
  questionTitle: string;
  questionPrompt?: string;
  staticHint?: string;
  staticExamples?: string[];
  aiConfigured?: boolean;
  consentGranted?: boolean;
  onRequestConsent?: () => void;
}

interface AiExplainResponse {
  explanation: string;
  examples: string[];
  tip?: string;
  isAiHypothesis: true;
  disclaimer: string;
}

const PRESETS: readonly { label: string; explainType: string }[] = [
  { label: 'Объясни проще', explainType: 'simpler' },
  { label: 'Приведи пример', explainType: 'example' },
  { label: 'Помоги сформулировать мысль', explainType: 'formulate' },
  { label: 'Чем отличаются варианты?', explainType: 'difference' },
];

export const AiGuidancePanel: React.FC<AiGuidancePanelProps> = ({
  currentModule,
  questionId,
  scenarioStep,
  questionTitle,
  questionPrompt = '',
  staticHint,
  staticExamples = [],
  aiConfigured = false,
  consentGranted = false,
  onRequestConsent,
}) => {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AiExplainResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsConsent, setNeedsConsent] = useState(false);

  const ask = async (intent: string, explainType = 'custom') => {
    const clean = intent.trim();
    if (!clean || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setNeedsConsent(false);
    try {
      const res = await apiRequest<AiExplainResponse>('/api/guide/ai-explain', {
        method: 'POST',
        body: JSON.stringify({
          currentModule,
          questionId,
          scenarioStep,
          explainType,
          questionTitle,
          questionPrompt,
          userIntent: clean,
        }),
      });
      setResult(res);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'CONSENT_REQUIRED') {
        setNeedsConsent(true);
        setErrorMsg('Для запроса к AI нужно согласие на обработку текста этого вопроса.');
      } else if (err instanceof ApiClientError && err.code === 'AI_NOT_CONFIGURED') {
        setErrorMsg('AI-провайдер на сервере не настроен. Ответ AI не имитируется — смотри статическую подсказку ниже.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Не удалось связаться с AI. Попробуй встроенную справку.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="g6-ai-box" aria-label="AI-помощник по вопросу">
      <div className="g6-ai-head">
        <span className="guide-kicker">AI-помощник по формулировке</span>
        {!aiConfigured && (
          <span className="g6-badge-muted">AI не настроен</span>
        )}
      </div>

      {!aiConfigured ? (
        <div className="g6-ai-fallback">
          <p className="guide-pref-desc">
            Внешний AI-провайдер не подключён. ANDROMEDA не имитирует AI — опирайся на проверенное пояснение и примеры.
          </p>
          {staticHint && <p className="g6-ai-static">Подсказка: {staticHint}</p>}
          {staticExamples.length > 0 && (
            <ul className="g6-example-list">
              {staticExamples.slice(0, 2).map((ex) => (
                <li key={ex}>{ex}</li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <>
          <div className="g6-preset-row">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="g6-chip-btn"
                disabled={busy}
                onClick={() => void ask(p.label, p.explainType)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <form
            className="g6-ai-form"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(query || 'Объясни проще');
            }}
          >
            <input
              type="text"
              className="guide-help-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Спроси: «Не понимаю, что здесь написать...»"
              aria-label="Уточняющий вопрос AI"
            />
            <button type="submit" className="guide-btn-secondary g6-ai-submit" disabled={busy}>
              {busy ? 'Думаю...' : 'Спросить'}
            </button>
          </form>
          {!consentGranted && !needsConsent && (
            <p className="guide-pref-desc">
              В AI передаётся только текст этого вопроса — личный дневник и DUO не отправляются автоматически.
            </p>
          )}
          {(needsConsent || !consentGranted) && onRequestConsent && (
            <button type="button" className="guide-link-btn" onClick={onRequestConsent}>
              Настроить согласие на AI
            </button>
          )}
          {errorMsg && (
            <div className="g6-ai-fallback" role="status">
              <p className="guide-pref-desc">{errorMsg}</p>
              {staticHint && <p className="g6-ai-static">Подсказка: {staticHint}</p>}
            </div>
          )}
          {result && (
            <div className="g6-ai-reply" aria-live="polite">
              <span className="guide-kicker">Гипотеза AI — не факт и не диагноз</span>
              <p className="g6-ai-text">{result.explanation}</p>
              {result.examples.length > 0 && (
                <ul className="g6-example-list">
                  {result.examples.map((ex) => (
                    <li key={ex}>{ex}</li>
                  ))}
                </ul>
              )}
              {result.tip && <p className="g6-ai-static">{result.tip}</p>}
              <p className="guide-pref-desc">{result.disclaimer}</p>
            </div>
          )}
        </>
      )}
    </section>
  );
};
