import React, { useState } from 'react';
import type { AnalyticalReport } from '../../shared/types';
import { ArrowRightIcon, CalendarIcon, DownloadIcon, ListIcon, PlusIcon, TrashIcon } from './Icons';
import { ProfileCharts } from './ProfileCharts';

interface ReportViewProps {
  reports: AnalyticalReport[];
  onStartNewAnalysis: () => void;
  onExportPdf: () => void;
  onOpenAllAnswers: () => void;
  onOpenDeleteConfirm: () => void;
  onOpenAssistant: () => void;
  onAddPlanStepToCalendar: (step: { title: string; rationale: string }) => void;
}

export const ReportView: React.FC<ReportViewProps> = ({
  reports,
  onStartNewAnalysis,
  onExportPdf,
  onOpenAllAnswers,
  onOpenDeleteConfirm,
  onOpenAssistant,
  onAddPlanStepToCalendar,
}) => {
  const [selectedId, setSelectedId] = useState<string>(() => reports[0]?.id || '');
  const [expandAll, setExpandAll] = useState(false);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});

  const activeReport = reports.find((r) => r.id === selectedId) || reports[0];

  if (!activeReport) {
    return (
      <main className="page-shell stage-enter animate-enter">
        <div className="surface-card" style={{ maxWidth: '640px' }}>
          <span className="card-kicker">Отчёты</span>
          <h1 className="page-title">Аналитический отчёт ещё не сформирован</h1>
          <p className="muted-text">
            Пройдите основные разделы психологического исследования и запустите анализ на сервере, чтобы получить 16-раздельный персональный документ.
          </p>
          <div className="hero-cta-row">
            <button type="button" className="btn-primary" onClick={onStartNewAnalysis}>
              <span>Сформировать отчёт</span>
              <ArrowRightIcon />
            </button>
          </div>
        </div>
      </main>
    );
  }

  const toggleAllAccordions = () => {
    const next = !expandAll;
    setExpandAll(next);
    document
      .querySelectorAll<HTMLDetailsElement>('.report-accordion details.accordion-item')
      .forEach((el) => {
        el.open = next;
      });
  };

  return (
    <main className="report-shell stage-enter animate-enter">
      <header className="report-header">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
          <div className="report-meta-row">
            <span className="report-meta-item">DEEP PROFILE · 16-раздельный отчёт</span>
            <span className="report-meta-item">{activeReport.periodLabel}</span>
            <span className="report-meta-item">{activeReport.answerCount} ответов</span>
            <span className="report-meta-item">{activeReport.providerLabel}</span>
          </div>

          {reports.length > 1 && (
            <select
              className="field-select"
              style={{ width: 'auto', minWidth: '220px' }}
              value={activeReport.id}
              onChange={(e) => setSelectedId(e.target.value)}
              aria-label="Выбрать версию отчёта"
            >
              {reports.map((r, idx) => (
                <option key={r.id} value={r.id}>
                  #{reports.length - idx} · {r.periodLabel} ({r.answerCount} отв.)
                </option>
              ))}
            </select>
          )}
        </div>

        <h1 className="report-title">{activeReport.headline}</h1>
        <p className="report-lead">{activeReport.leadSummary}</p>

        <div className="report-toolbar">
          <button type="button" className="btn-primary" onClick={onOpenAssistant}>
            <span>Обсудить с ИИ-помощником</span>
            <ArrowRightIcon />
          </button>
          <button type="button" className="btn-secondary" onClick={onStartNewAnalysis}>
            Обновить отчёт
          </button>
          <button type="button" className="btn-secondary" onClick={onExportPdf}>
            <DownloadIcon />
            <span>Экспорт в PDF</span>
          </button>
          <button type="button" className="btn-secondary" onClick={onOpenAllAnswers}>
            <ListIcon />
            <span>Все ответы</span>
          </button>
          <button type="button" className="btn-danger-ghost" onClick={onOpenDeleteConfirm}>
            <TrashIcon />
            <span>Удалить данные</span>
          </button>
        </div>
      </header>

      <section className="report-section" aria-labelledby="sec-screeners">
        <div className="report-section-header">
          <span className="section-kicker">Стандартизированные шкалы</span>
          <h2 id="sec-screeners" className="report-section-title">
            Результаты скрининговых опросников
          </h2>
          <p className="report-section-subtitle">
            Опросники служат ориентирами наблюдения и не являются медицинским диагнозом.
          </p>
        </div>

        <div className="grid-2">
          {activeReport.screenerResults.map((scr) => (
            <article key={scr.id} className="surface-card surface-card--elevated">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                <span className="card-kicker">{scr.id}</span>
                <span className="direction-index">
                  {scr.rawScore} / {scr.maxScore} ({scr.answeredCount} из {scr.totalItems})
                </span>
              </div>
              <h3 className="card-heading">{scr.title}</h3>
              <div style={{ fontWeight: 500, color: 'var(--accent)', fontSize: '0.9375rem' }}>
                {scr.bandLabel}
              </div>
              <p className="muted-text">{scr.interpretationNote}</p>
              <span className="question-hint">{scr.disclaimer}</span>
            </article>
          ))}
        </div>
      </section>

      <section className="report-section" aria-labelledby="sec-charts">
        <div className="report-section-header">
          <span className="section-kicker">Структурный профиль</span>
          <h2 id="sec-charts" className="report-section-title">
            Распределение по 13 направлениям
          </h2>
        </div>
        <ProfileCharts points={activeReport.domainChart} />
      </section>

      {activeReport.verbatimQuotes.length > 0 && (
        <section className="report-section" aria-labelledby="sec-quotes">
          <div className="report-section-header">
            <span className="section-kicker">Прямые формулировки</span>
            <h2 id="sec-quotes" className="report-section-title">
              Выделенные цитаты из ваших ответов
            </h2>
          </div>

          <div className="quotes-grid">
            {activeReport.verbatimQuotes.map((q) => (
              <figure key={q.id} className="quote-card">
                <blockquote className="quote-text">{q.quote}</blockquote>
                <figcaption>
                  <div className="quote-meta">{q.sourceLabel}</div>
                  <p className="quote-commentary" style={{ marginTop: '0.45rem' }}>{q.commentary}</p>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="report-section" aria-labelledby="sec-16">
        <div
          className="report-section-header"
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem' }}
        >
          <div>
            <span className="section-kicker">Полный разбор</span>
            <h2 id="sec-16" className="report-section-title" style={{ marginTop: '0.35rem' }}>
              16 разделов аналитического отчёта
            </h2>
          </div>
          <button type="button" className="btn-secondary" aria-expanded={expandAll} onClick={toggleAllAccordions}>
            {expandAll ? 'Свернуть все' : 'Раскрыть все 16 разделов'}
          </button>
        </div>

        <div className="accordion report-accordion">
          {activeReport.sections.map((sec, idx) => (
            <details key={sec.id} className="accordion-item" open={idx < 3}>
              <summary className="accordion-summary">
                <span className="accordion-summary-main">
                  <span className="accordion-title-text">
                    {sec.number}. {sec.title}
                  </span>
                </span>
              </summary>

              <div className="accordion-body">
                <p className="accordion-text" style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
                  {sec.summary}
                </p>

                <div className="epistemic-grid">
                  <div className="epistemic-box">
                    <h4>Что сообщил пользователь</h4>
                    <ul>
                      {(sec.userReportedFacts.length ? sec.userReportedFacts : ['Явные факты по разделу не детализированы']).map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="epistemic-box">
                    <h4>Возможные интерпретации</h4>
                    <ul>
                      {(sec.possibleInterpretations.length ? sec.possibleInterpretations : ['Требует дальнейшего наблюдения']).map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="epistemic-box">
                    <h4>Невозможно установить</h4>
                    <ul>
                      {(sec.unknownOrUnclear.length ? sec.unknownOrUnclear : ['Причинно-следственная связь не определена окончательно']).map((u, i) => (
                        <li key={i}>{u}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="epistemic-box">
                    <h4>Вопросы для специалиста</h4>
                    <ul>
                      {(sec.specialistQuestions.length ? sec.specialistQuestions : ['Обсудить динамику проявлений при очной консультации']).map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </details>
          ))}
        </div>
      </section>

      {activeReport.weeklyActionPlan.length > 0 && (
        <section className="report-section" aria-labelledby="sec-plan">
          <div className="report-section-header">
            <span className="section-kicker">Практические шаги</span>
            <h2 id="sec-plan" className="report-section-title">
              План действий на ближайшую неделю
            </h2>
          </div>

          <div className="grid-2">
            {activeReport.weeklyActionPlan.map((step) => (
              <article key={step.id} className="surface-card">
                <span className="card-kicker">{step.suggestedSchedule}</span>
                <h3 className="card-heading">{step.title}</h3>
                <p className="muted-text">{step.rationale}</p>
                <div>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={Boolean(addedIds[step.id])}
                    onClick={() => {
                      onAddPlanStepToCalendar({ title: step.title, rationale: step.rationale });
                      setAddedIds((prev) => ({ ...prev, [step.id]: true }));
                    }}
                  >
                    {addedIds[step.id] ? (
                      <>
                        <CalendarIcon />
                        <span>Добавлено в календарь</span>
                      </>
                    ) : (
                      <>
                        <PlusIcon />
                        <span>Добавить в календарь</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="report-section">
        <p className="muted-text">{activeReport.safetyNote}</p>
      </section>
    </main>
  );
};
