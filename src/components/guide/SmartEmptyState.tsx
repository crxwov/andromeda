import React from 'react';

interface SmartEmptyStateProps {
  kicker?: string;
  title: string;
  body: string;
  purpose?: string;
  whoSees?: string;
  whatNext?: string;
  example?: string;
  primaryLabel?: string;
  onPrimaryAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}

export const SmartEmptyState: React.FC<SmartEmptyStateProps> = ({
  kicker,
  title,
  body,
  purpose,
  whoSees,
  whatNext,
  example,
  primaryLabel,
  onPrimaryAction,
  secondaryLabel = 'Подробнее',
  onSecondaryAction,
}) => {
  return (
    <section className="guide-empty" aria-label={title}>
      {kicker && <span className="guide-kicker">{kicker}</span>}
      <h3 className="guide-empty__title">{title}</h3>
      <p className="guide-empty__body">{body}</p>
      {purpose && <p className="guide-empty__body">{purpose}</p>}
      {example && <p className="guide-empty__example">{example}</p>}
      {(whoSees || whatNext) && (
        <div className="g6-empty-meta">
          {whatNext && <span><strong>Дальше:</strong> {whatNext}</span>}
          {whoSees && <span><strong>Кто видит:</strong> {whoSees}</span>}
        </div>
      )}
      {(primaryLabel && onPrimaryAction) || onSecondaryAction ? (
        <div className="guide-empty__actions">
          {primaryLabel && onPrimaryAction && (
            <button type="button" className="guide-btn-primary" onClick={onPrimaryAction}>
              {primaryLabel}
            </button>
          )}
          {onSecondaryAction && (
            <button type="button" className="guide-link-btn" onClick={onSecondaryAction}>
              {secondaryLabel}
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
};
