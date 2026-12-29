import React from 'react';
import { GUIDE_HINTS, type GuideHintId } from '../../utils/andromedaGuide';

interface ContextualHintProps {
  hintId: GuideHintId;
  dismissed: boolean;
  onDismiss: (id: GuideHintId) => void;
  onAction?: () => void;
  actionLabelOverride?: string;
  className?: string;
}

export const ContextualHint: React.FC<ContextualHintProps> = ({
  hintId,
  dismissed,
  onDismiss,
  onAction,
  actionLabelOverride,
  className,
}) => {
  if (dismissed) return null;
  const copy = GUIDE_HINTS[hintId];
  const cta = actionLabelOverride || copy.actionLabel;

  return (
    <aside className={`guide-hint ${className || ''}`} aria-label={copy.title}>
      <div className="guide-hint__body">
        <span className="guide-kicker">{copy.kicker}</span>
        <p className="guide-hint__title">{copy.title}</p>
        <p className="guide-hint__text">{copy.body}</p>
      </div>
      <div className="guide-hint__actions">
        {cta && onAction && (
          <button type="button" className="guide-btn-secondary" style={{ minHeight: 38, padding: '0.4rem 0.9rem', fontSize: '0.82rem' }} onClick={onAction}>
            {cta}
          </button>
        )}
        <button
          type="button"
          className="guide-icon-close"
          aria-label="Скрыть подсказку"
          onClick={() => onDismiss(hintId)}
        >
          ×
        </button>
      </div>
    </aside>
  );
};
