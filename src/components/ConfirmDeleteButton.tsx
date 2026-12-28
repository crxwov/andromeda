import React, { useEffect, useState } from 'react';
import { TrashIcon } from './Icons';

interface ConfirmDeleteButtonProps {
  onConfirm: () => void | Promise<void>;
  ariaLabel?: string;
  className?: string;
  label?: string;
}

/**
 * Monochrome inline delete confirmation (UX-05):
 * First click reveals "Удалить?" + "Да" / "Отмена" (auto-cancels after 6s).
 */
export const ConfirmDeleteButton: React.FC<ConfirmDeleteButtonProps> = ({
  onConfirm,
  ariaLabel = 'Удалить',
  className = 'icon-pill-btn',
  label,
}) => {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 6000);
    return () => window.clearTimeout(t);
  }, [armed]);

  if (!armed) {
    return (
      <button
        type="button"
        className={className}
        aria-label={ariaLabel}
        onClick={(e) => {
          e.stopPropagation();
          setArmed(true);
        }}
      >
        <TrashIcon />
        {label ? <span>{label}</span> : null}
      </button>
    );
  }

  return (
    <span
      className="confirm-delete-inline"
      role="group"
      aria-label="Подтверждение удаления"
      onClick={(e) => e.stopPropagation()}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'nowrap' }}
    >
      <button
        type="button"
        className="icon-pill-btn"
        style={{ minHeight: 36, paddingInline: 10, borderColor: 'rgba(255,255,255,0.55)', color: '#fff', whiteSpace: 'nowrap' }}
        onClick={() => {
          setArmed(false);
          void onConfirm();
        }}
      >
        Да, удалить
      </button>
      <button
        type="button"
        className="icon-pill-btn"
        style={{ minHeight: 36, paddingInline: 10, whiteSpace: 'nowrap' }}
        onClick={() => setArmed(false)}
      >
        Отмена
      </button>
    </span>
  );
};
