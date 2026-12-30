import React from 'react';
import { GUIDANCE_LEVEL_OPTIONS, type GuidanceLevel } from '../../data/guidanceRegistry';

interface GuidanceLevelPickerProps {
  value: GuidanceLevel;
  onChange: (level: GuidanceLevel) => void;
  compact?: boolean;
}

export const GuidanceLevelPicker: React.FC<GuidanceLevelPickerProps> = ({
  value,
  onChange,
  compact = false,
}) => {
  const activeMeta = GUIDANCE_LEVEL_OPTIONS.find((o) => o.id === value) || GUIDANCE_LEVEL_OPTIONS[1];
  return (
    <div className="g6-level-wrap">
      <div className="g6-level-head">
        <span className="guide-pref-title">Уровень сопровождения</span>
        {!compact && <span className="guide-pref-desc">{activeMeta.desc}</span>}
      </div>
      <div className="g6-level-group" role="radiogroup" aria-label="Уровень сопровождения">
        {GUIDANCE_LEVEL_OPTIONS.map((opt) => {
          const selected = opt.id === value;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`g6-level-btn ${selected ? 'g6-level-btn--active' : ''}`}
              onClick={() => onChange(opt.id)}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
      {compact && <span className="guide-pref-desc">{activeMeta.desc}</span>}
    </div>
  );
};
