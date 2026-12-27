import React, { useEffect, useState } from 'react';
import {
  type DuoInsightCenterData,
  type InsightMetricMeta,
  type SoloInsightCenterData,
} from '../../shared/types';
import { apiRequest } from '../utils/api';

interface InsightCenterViewProps {
  mode: 'solo' | 'duo';
  relationshipId?: string;
  onOpenUniverseNode?: (nodeId: string) => void;
}

const SOURCE_LABELS_RU: Record<string, string> = {
  state_checkins: 'Дневник состояния',
  universe_nodes: 'Заметки и сферы жизни',
  universe_antinomies: 'Внутренние вопросы',
  goals: 'Цели и шаги',
  relationship_messages: 'Общий чат',
  bridge_shares: 'Отправленные послания',
  relationship_shared_items: 'Общие дела и договорённости',
};

function formatHumanText(text: string): string {
  return text
    .replace(/DEEP UNIVERSE/g, 'карте заметок')
    .replace(/DEEP BRIDGE/g, 'разделе посланий')
    .replace(/Shared Space/g, 'общем пространстве')
    .replace(/privateDraftContext/g, 'личные черновики');
}

const MetricCard: React.FC<{ metric: InsightMetricMeta }> = ({ metric }) => (
  <article className="insight-metric-card">
    <span className="card-kicker">{metric.label}</span>
    <div className="insight-metric-value">{metric.value}</div>
    <details className="insight-meta-details">
      <summary>Откуда эти цифры</summary>
      <div style={{ display: 'grid', gap: '0.2rem', marginTop: '0.35rem' }}>
        <span><strong>Что считается:</strong> {metric.definition}</span>
        <span><strong>Источник:</strong> {SOURCE_LABELS_RU[metric.source] ?? metric.source}</span>
        <span><strong>Период:</strong> {metric.period}</span>
        <span><strong>Важно помнить:</strong> {metric.limitations}</span>
        <span><strong>Как проверить:</strong> {formatHumanText(metric.verificationMethod)}</span>
        <span><strong>Можно изменить:</strong> ты всегда можешь поправить или удалить исходные записи.</span>
      </div>
    </details>
  </article>
);

export const InsightCenterView: React.FC<InsightCenterViewProps> = ({
  mode,
  relationshipId,
  onOpenUniverseNode,
}) => {
  const [periodDays, setPeriodDays] = useState(0); // 0 = All days (default)
  const [soloData, setSoloData] = useState<SoloInsightCenterData | null>(null);
  const [duoData, setDuoData] = useState<DuoInsightCenterData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ShellTag = mode === 'duo' ? 'section' : 'main';

  useEffect(() => {
    let active = true;
    setError(null);
    const queryDays = periodDays === 0 ? 3650 : periodDays;
    if (mode === 'solo') {
      const qs = new URLSearchParams({ periodDays: String(queryDays) });
      void apiRequest<SoloInsightCenterData>(`/api/insights/solo?${qs.toString()}`)
        .then((d) => { if (active) setSoloData(d); })
        .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'Не удалось загрузить идеи.'); });
    } else if (relationshipId) {
      void apiRequest<DuoInsightCenterData>(`/api/insights/duo/${relationshipId}?periodDays=${queryDays}`)
        .then((d) => { if (active) setDuoData(d); })
        .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'Не удалось загрузить общие идеи.'); });
    }
    return () => { active = false; };
  }, [mode, periodDays, relationshipId]);

  if (error) {
    return (
      <ShellTag className="page-shell">
        <div className="ai-rationale-box" style={{ borderLeftColor: 'var(--danger)' }}>{error}</div>
      </ShellTag>
    );
  }

  const visiblePatterns = soloData
    ? soloData.patterns.filter((p) => p.id !== 'pat_antinomies_active')
    : [];

  return (
    <ShellTag className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">{mode === 'solo' ? 'Личное пространство' : 'Общее пространство'}</span>
          <h1 className="page-title">{mode === 'solo' ? 'Идеи' : 'Общие идеи'}</h1>
          <p className="page-subtitle">
            {mode === 'solo'
              ? 'Простые наблюдения и идеи по твоим записям — без сухих оценок и лишних фильтров.'
              : 'Только то, чем вы оба решили поделиться — без рейтингов и оценок партнёров.'}
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
          <select className="field-select" style={{ width: 'auto' }} value={periodDays} onChange={(e) => setPeriodDays(Number(e.target.value))} aria-label="Период идей">
            <option value={0}>Все дни</option>
            <option value={7}>7 дней</option>
            <option value={30}>30 дней</option>
            <option value={90}>90 дней</option>
            <option value={365}>За год</option>
          </select>
        </div>
      </div>

      {mode === 'solo' && soloData && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <section className="surface-card surface-card--elevated">
            <span className="card-kicker">01 · Главная картина</span>
            <p className="muted-text" style={{ marginTop: '0.2rem' }}>
              Здесь собраны только твои реальные записи, дела и заметки — без выдуманных баллов.
            </p>
            <div className="constellation-grid" style={{ marginTop: '0.75rem' }}>
              {soloData.overview.metrics.map((m) => <MetricCard key={m.key} metric={m} />)}
            </div>
          </section>

          <section className="surface-card">
            <span className="card-kicker">02 · Что повторяется</span>
            {visiblePatterns.length === 0 ? (
              <p className="muted-text" style={{ marginTop: '0.4rem' }}>
                Пока записей немного — повторяющиеся вещи станут заметны, когда накопится больше дней.
              </p>
            ) : (
              <ul style={{ margin: '0.5rem 0 0', paddingInlineStart: '1.1rem', display: 'grid', gap: '0.45rem', fontSize: '0.86rem' }}>
                {visiblePatterns.map((p) => (
                  <li key={p.id}>
                    <strong>{p.title}:</strong> {p.evidence} <span className="question-hint">({p.note})</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="surface-card">
            <span className="card-kicker">03 · Настроение, сон и ритм</span>
            <div className="grid-2" style={{ marginTop: '0.6rem' }}>
              {soloData.emotionalDynamics.metrics.map((m) => <MetricCard key={m.key} metric={m} />)}
            </div>
            {soloData.emotionalDynamics.series.length > 0 && (
              <div style={{ marginTop: '0.85rem', overflowX: 'auto' }}>
                <svg viewBox="0 0 600 130" style={{ width: '100%', maxWidth: 680, height: 130 }} role="img" aria-label="График настроения и сна">
                  {soloData.emotionalDynamics.series.map((pt, idx, arr) => {
                    const x = arr.length === 1 ? 300 : 24 + (idx / (arr.length - 1)) * 552;
                    const yMood = 112 - ((pt.moodLevel - 1) / 4) * 90;
                    const ySleep = 112 - ((pt.sleepQuality - 1) / 4) * 90;
                    const next = arr[idx + 1];
                    const nx = next ? 24 + ((idx + 1) / (arr.length - 1)) * 552 : x;
                    return (
                      <g key={pt.date}>
                        {next && (
                          <>
                            <line x1={x} y1={yMood} x2={nx} y2={112 - ((next.moodLevel - 1) / 4) * 90} stroke="#6aa9ff" strokeWidth="2.2" />
                            <line x1={x} y1={ySleep} x2={nx} y2={112 - ((next.sleepQuality - 1) / 4) * 90} stroke="#5eead4" strokeWidth="1.6" strokeDasharray="4 4" />
                          </>
                        )}
                        <circle cx={x} cy={yMood} r="3.5" fill="#6aa9ff" />
                        <circle cx={x} cy={ySleep} r="2.8" fill="#5eead4" />
                      </g>
                    );
                  })}
                </svg>
                <div className="question-hint">Синий — настроение (1–5) · Бирюзовый пунктир — как спалось (1–5)</div>
              </div>
            )}
          </section>

          <div className="grid-2">
            <section className="surface-card">
              <span className="card-kicker">04 · Цели и события</span>
              <p className="question-hint" style={{ marginTop: '0.25rem' }}>
                В работе: {soloData.goalsAndChanges.activeCount} · Завершено: {soloData.goalsAndChanges.completedCount}
              </p>
              {soloData.goalsAndChanges.items.length > 0 && (
                <ul style={{ margin: '0.45rem 0 0', paddingInlineStart: '1.1rem', fontSize: '0.84rem', display: 'grid', gap: '0.25rem' }}>
                  {soloData.goalsAndChanges.items.slice(0, 5).map((g) => (
                    <li key={g.id}>
                      {g.title}
                      {g.totalSteps > 0 ? ` (${g.completedSteps} из ${g.totalSteps})` : ''}
                    </li>
                  ))}
                </ul>
              )}
              {soloData.lifeTimeline.length === 0 ? (
                <p className="muted-text" style={{ marginTop: '0.5rem' }}>Событий в ленте пока нет.</p>
              ) : (
                <ul style={{ margin: '0.55rem 0 0', paddingInlineStart: '1.1rem', fontSize: '0.84rem', display: 'grid', gap: '0.3rem' }}>
                  {soloData.lifeTimeline.slice(0, 8).map((ev) => (
                    <li key={ev.id}>{ev.date} · {ev.title}</li>
                  ))}
                </ul>
              )}
            </section>

            <section className="surface-card">
              <span className="card-kicker">05 · Что помогает и даёт силы</span>
              {soloData.resourcesAndRecovery.resourceStars.length === 0 && soloData.resourcesAndRecovery.helpfulActions.length === 0 ? (
                <p className="muted-text" style={{ marginTop: '0.4rem' }}>
                  Отмечай в записях, что тебя поддерживает — здесь соберутся твои опоры.
                </p>
              ) : (
                <>
                  {soloData.resourcesAndRecovery.resourceStars.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.55rem' }}>
                      {soloData.resourcesAndRecovery.resourceStars.map((rs) => (
                        <button key={rs.id} type="button" className="universe-pill" onClick={() => onOpenUniverseNode?.(rs.id)}>
                          {rs.title}
                        </button>
                      ))}
                    </div>
                  )}
                  {soloData.resourcesAndRecovery.helpfulActions.length > 0 && (
                    <p className="question-hint" style={{ marginTop: '0.55rem' }}>
                      Что помогало: {soloData.resourcesAndRecovery.helpfulActions.slice(0, 5).join(', ')}
                    </p>
                  )}
                </>
              )}
            </section>
          </div>
        </div>
      )}

      {mode === 'duo' && duoData && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <section className="surface-card surface-card--elevated">
            <span className="card-kicker">01 · Главная картина</span>
            <p className="muted-text" style={{ marginTop: '0.25rem' }}>
              Здесь только то, что вы оба решили открыть друг другу — без оценок отношений и рейтингов.
            </p>
            <div className="constellation-grid" style={{ marginTop: '0.7rem' }}>
              {duoData.overview.metrics.map((m) => <MetricCard key={m.key} metric={m} />)}
            </div>
          </section>

          <div className="constellation-grid">
            <article className="surface-card">
              <span className="card-kicker">02 · Близость и тепло</span>
              <p className="muted-text">Общих историй и моментов: <strong>{duoData.emotionalCloseness.sharedEntriesCount}</strong>. {duoData.emotionalCloseness.notes[0]}</p>
            </article>
            <article className="surface-card">
              <span className="card-kicker">03 · Общение</span>
              <p className="muted-text">Сообщений в общем чате: <strong>{duoData.communication.messageCount}</strong>. Переданных посланий: <strong>{duoData.communication.bridgeSentCount}</strong>.</p>
            </article>
            <article className="surface-card">
              <span className="card-kicker">04 · Доверие</span>
              <p className="muted-text">{duoData.trust.sharedNotice}</p>
            </article>
            <article className="surface-card">
              <span className="card-kicker">05 · Личные границы</span>
              <p className="muted-text">{duoData.boundaries.note} (открытых сравнений: {duoData.boundaries.sharedAssessmentsCount}).</p>
            </article>
            <article className="surface-card">
              <span className="card-kicker">06 · Взаимность</span>
              <p className="muted-text">{duoData.reciprocity.note}</p>
            </article>
            <article className="surface-card">
              <span className="card-kicker">07 · Забота и общие дела</span>
              <p className="muted-text">Совместных дел и планов: <strong>{duoData.care.sharedSpaceItemsCount}</strong>.</p>
            </article>
            <article className="surface-card">
              <span className="card-kicker">08 · Сложные разговоры</span>
              <p className="muted-text">{duoData.conflictDynamics.note} Общих тем: {duoData.conflictDynamics.visibleCasesCount}, завершено: {duoData.conflictDynamics.closedCount}.</p>
            </article>
            <article className="surface-card">
              <span className="card-kicker">09 · Договорённости</span>
              <p className="muted-text">Согласованных пунктов: <strong>{duoData.agreements.items.length}</strong>.</p>
            </article>
            <article className="surface-card">
              <span className="card-kicker">10 · Общие планы на будущее</span>
              <p className="muted-text">
                {duoData.sharedFuture.unlockedByMutualConsent
                  ? 'Вы оба открыли доступ к сравнению общих планов на будущее.'
                  : 'Сравнение планов на будущее откроется, когда оба участника дадут согласие.'}
              </p>
            </article>
            <article className="surface-card">
              <span className="card-kicker">11 · Лента общих событий</span>
              <p className="muted-text">Событий в общей ленте: <strong>{duoData.timeline.length}</strong>.</p>
              {duoData.timeline.length > 0 && (
                <ul style={{ margin: '0.45rem 0 0', paddingInlineStart: '1.1rem', fontSize: '0.82rem', display: 'grid', gap: '0.25rem' }}>
                  {duoData.timeline.slice(0, 5).map((ev) => (
                    <li key={ev.id}>{ev.date} · {ev.title}</li>
                  ))}
                </ul>
              )}
            </article>
            <article className="surface-card">
              <span className="card-kicker">12 · Как всё меняется</span>
              <p className="muted-text">{duoData.development.note}</p>
            </article>
          </div>
        </div>
      )}
    </ShellTag>
  );
};
