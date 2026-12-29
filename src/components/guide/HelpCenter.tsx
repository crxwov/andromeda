import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  onToggleHintsEnabled?: (enabled: boolean) => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const HelpCenter: React.FC<HelpCenterProps> = ({
  open,
  initialTopicId,
  guideState,
  onClose,
  onNavigateTab,
  onStartTour,
  onOpenCrisisHelp,
  onToggleHintsEnabled,
}) => {
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(initialTopicId || 'overview');
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open && initialTopicId) {
      setExpandedId(initialTopicId);
    }
  }, [open, initialTopicId]);

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      const t = window.setTimeout(() => {
        closeBtnRef.current?.focus();
      }, 0);
      return () => window.clearTimeout(t);
    }
    const prev = previousFocusRef.current;
    previousFocusRef.current = null;
    if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
      window.setTimeout(() => prev.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const focusables = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey) {
        if (!active || active === first || !panelRef.current.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !panelRef.current.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const topics = useMemo(() => searchHelpTopics(query), [query]);
  const hintsEnabled = guideState.hintsEnabled !== false;

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="guide-help-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Центр помощи ANDROMEDA"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        className="guide-help-panel"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="guide-help-head">
          <div>
            <span className="guide-kicker">ANDROMEDA GUIDE</span>
            <h2 className="guide-help-title">Центр помощи</h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="guide-icon-close"
            onClick={onClose}
            aria-label="Закрыть центр помощи"
          >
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

        {onToggleHintsEnabled && (
          <div className="guide-pref-row">
            <div className="guide-pref-text">
              <span className="guide-pref-title">Контекстные подсказки</span>
              <span className="guide-pref-desc">Короткие пояснения при первом входе в разделы</span>
            </div>
            <button
              type="button"
              className="guide-btn-secondary"
              style={{ minHeight: 40, padding: '0.35rem 0.9rem', fontSize: '0.8rem', flexShrink: 0 }}
              aria-pressed={hintsEnabled}
              onClick={() => onToggleHintsEnabled(!hintsEnabled)}
            >
              {hintsEnabled ? 'Включены' : 'Выключены'}
            </button>
          </div>
        )}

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
