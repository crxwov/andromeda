import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  searchHelpTopics,
  type GuideState,
  type GuideTargetTab,
} from '../../utils/andromedaGuide';
import { GuideProgressMap } from './GuideProgressMap';

interface HelpCenterProps {
  open: boolean;
  initialTopicId?: string | null;
  guideState: GuideState;
  onClose: () => void;
  onNavigateTab: (tab: GuideTargetTab) => void;
  onStartTour: () => void;
  onOpenCrisisHelp: () => void;
}

export const HelpCenter: React.FC<HelpCenterProps> = ({
  open,
  initialTopicId,
  guideState,
  onClose,
  onNavigateTab,
  onStartTour,
  onOpenCrisisHelp,
}) => {
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(initialTopicId || 'overview');

  useEffect(() => {
    if (open && initialTopicId) {
      setExpandedId(initialTopicId);
    }
  }, [open, initialTopicId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const topics = useMemo(() => searchHelpTopics(query), [query]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="guide-help-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Центр помощи ANDROMEDA"
      onClick={onClose}
    >
      <div className="guide-help-panel" onClick={(e) => e.stopPropagation()}>
        <div className="guide-help-head">
          <div>
            <span className="guide-kicker">ANDROMEDA GUIDE</span>
            <h2 className="guide-help-title">Центр помощи</h2>
          </div>
          <button type="button" className="guide-icon-close" onClick={onClose} aria-label="Закрыть центр помощи">
            ×
          </button>
        </div>

        <input
          type="search"
          className="guide-help-search"
          placeholder="Поиск по справке..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Поиск по справке"
        />

        {!query.trim() && (
          <GuideProgressMap
            state={guideState}
            onNavigate={(tab) => {
              onClose();
              onNavigateTab(tab);
            }}
          />
        )}

        <div className="guide-help-list">
          {topics.length === 0 ? (
            <p className="guide-empty__body" style={{ padding: '0.5rem 0' }}>
              По запросу «{query}» ничего не нашлось. Попробуй слова «сфера», «запись», «AI», «DUO» или «календарь».
            </p>
          ) : (
            topics.map((topic) => {
              const expanded = expandedId === topic.id;
              return (
                <article key={topic.id} className="guide-topic-card">
                  <button
                    type="button"
                    className="guide-topic-trigger"
                    aria-expanded={expanded}
                    onClick={() => setExpandedId(expanded ? null : topic.id)}
                  >
                    <span>{topic.title}</span>
                    <span style={{ opacity: 0.55, fontSize: '0.9rem' }} aria-hidden="true">
                      {expanded ? '−' : '+'}
                    </span>
                  </button>
                  {expanded && (
                    <div className="guide-topic-body">
                      <p style={{ margin: 0 }}>{topic.summary}</p>
                      <ul className="guide-topic-details">
                        {topic.details.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', paddingTop: '0.2rem' }}>
                        {topic.startsTour ? (
                          <button
                            type="button"
                            className="guide-btn-primary"
                            onClick={() => {
                              onClose();
                              onStartTour();
                            }}
                          >
                            {topic.targetLabel || 'Запустить тур'}
                          </button>
                        ) : (
                          topic.targetTab && (
                            <button
                              type="button"
                              className="guide-btn-secondary"
                              onClick={() => {
                                onClose();
                                onNavigateTab(topic.targetTab!);
                              }}
                            >
                              {topic.targetLabel || 'Открыть раздел'}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>

        <div className="guide-crisis-footer">
          <span className="guide-map-hint">Нужна срочная поддержка человека?</span>
          <button
            type="button"
            className="guide-btn-secondary"
            style={{ minHeight: 40, padding: '0.4rem 0.95rem', fontSize: '0.82rem' }}
            onClick={() => {
              onClose();
              onOpenCrisisHelp();
            }}
          >
            Экстренная помощь
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
