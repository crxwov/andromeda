import React, { useState } from 'react';

interface InlineFieldHintProps {
  text: string;
  example?: string;
  detail?: string;
  consequence?: string;
  privacy?: string;
  tone?: 'neutral' | 'caution';
}

export const InlineFieldHint: React.FC<InlineFieldHintProps> = ({
  text,
  example,
  detail,
  consequence,
  privacy,
  tone = 'neutral',
}) => {
  const [open, setOpen] = useState(false);
  const hasMore = Boolean(detail || consequence || privacy);

  return (
    <div className={`g6-field-hint ${tone === 'caution' ? 'g6-field-hint--caution' : ''}`}>
      <div className="g6-field-hint__row">
        <span className="g6-field-hint__text">
          {text}
          {example ? ` Пример: ${example}` : ''}
        </span>
        {hasMore && (
          <button
            type="button"
            className="g6-field-hint__toggle"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? 'Скрыть' : 'Подробнее'}
          </button>
        )}
      </div>
      {open && (
        <div className="g6-field-hint__more">
          {detail && <p>{detail}</p>}
          {consequence && <p><strong>Последствие:</strong> {consequence}</p>}
          {privacy && <p><strong>Приватность:</strong> {privacy}</p>}
        </div>
      )}
    </div>
  );
};
