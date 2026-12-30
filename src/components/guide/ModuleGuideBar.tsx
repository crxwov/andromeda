import React from 'react';
import { getScenarioForTab, type GuidanceLevel, type GuidanceScenarioId } from '../../data/guidanceRegistry';
import { getScenarioPercent, shouldAutoExpandGuidance, type ScenarioProgress } from '../../utils/andromedaGuide';

interface ModuleGuideBarProps {
  activeTab: string;
  guidanceLevel: GuidanceLevel;
  hintsEnabled: boolean;
  scenarioProgress?: Partial<Record<GuidanceScenarioId, ScenarioProgress>>;
  onOpenScenario: (scenarioId: GuidanceScenarioId, version: number) => void;
  onOpenHelp: () => void;
}

export const ModuleGuideBar: React.FC<ModuleGuideBarProps> = ({
  activeTab,
  guidanceLevel,
  hintsEnabled,
  scenarioProgress,
  onOpenScenario,
  onOpenHelp,
}) => {
  const scenario = getScenarioForTab(activeTab);
  if (!scenario) return null;

  const prog = scenarioProgress?.[scenario.id];
  const sameVer = prog && prog.version === scenario.version;
  const status = sameVer ? prog.status : 'NOT_STARTED';
  const pct = getScenarioPercent(sameVer ? prog : undefined, scenario.steps.length);
  const expanded = hintsEnabled && shouldAutoExpandGuidance(guidanceLevel, status);

  if (!hintsEnabled || guidanceLevel === 'ADVANCED') {
    return (
      <div className="g6-bar g6-bar--minimal" data-tab={activeTab}>
        <button
          type="button"
          className="g6-chip-btn"
          onClick={() => onOpenScenario(scenario.id, scenario.version)}
        >
          ? Гид: {scenario.title.split(':')[0]}
        </button>
      </div>
    );
  }

  return (
    <section
      className={`g6-bar ${expanded ? 'g6-bar--expanded' : 'g6-bar--compact'}`}
      aria-label={`Сопровождение раздела: ${scenario.title}`}
      data-tab={activeTab}
    >
      <div className="g6-bar-copy">
        <span className="guide-kicker">
          {status === 'IN_PROGRESS'
            ? `Незавершённый гид · ${pct}%`
            : status === 'COMPLETED'
              ? 'Раздел освоен'
              : 'Как пользоваться разделом'}
        </span>
        <span className="g6-bar-title">{scenario.title}</span>
        {expanded && <p className="g6-bar-desc">{scenario.summary}</p>}
      </div>
      <div className="g6-bar-actions">
        <button
          type="button"
          className="guide-btn-secondary"
          style={{ minHeight: 38, padding: '0.35rem 0.9rem', fontSize: '0.8rem' }}
          onClick={() => onOpenScenario(scenario.id, scenario.version)}
        >
          {status === 'IN_PROGRESS'
            ? 'Продолжить'
            : status === 'COMPLETED'
              ? 'Открыть снова'
              : 'Пошаговый разбор'}
        </button>
        <button type="button" className="guide-link-btn" onClick={onOpenHelp}>
          Справка
        </button>
      </div>
    </section>
  );
};
