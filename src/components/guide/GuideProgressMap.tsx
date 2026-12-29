import React from 'react';
import {
  GUIDE_MILESTONES,
  type GuideState,
  type GuideTargetTab,
} from '../../utils/andromedaGuide';

interface GuideProgressMapProps {
  state: GuideState;
  onNavigate: (tab: GuideTargetTab) => void;
}

export const GuideProgressMap: React.FC<GuideProgressMapProps> = ({ state, onNavigate }) => {
  return (
    <section className="guide-map" aria-label="Знакомство с ANDROMEDA">
      <span className="guide-kicker" style={{ marginBottom: '0.15rem' }}>
        Знакомство с ANDROMEDA
      </span>
      {GUIDE_MILESTONES.map((item) => {
        const done = Boolean(state.milestonesCompleted[item.id]);
        return (
          <button
            key={item.id}
            type="button"
            className="guide-map-item"
            onClick={() => onNavigate(item.targetTab)}
          >
            <span
              className={`guide-map-node ${done ? 'guide-map-node--done' : ''}`}
              aria-hidden="true"
            />
            <span style={{ display: 'grid', gap: '0.12rem' }}>
              <span className="guide-map-title">{item.title}</span>
              <span className="guide-map-hint">{item.hint}</span>
            </span>
          </button>
        );
      })}
    </section>
  );
};
