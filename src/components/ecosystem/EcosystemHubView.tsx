import React, { useState } from 'react';
import { AgentPlatformPanel } from './AgentPlatformPanel';
import { CreativeResearchPanel } from './CreativeResearchPanel';
import { DevelopmentPanel } from './DevelopmentPanel';
import { DigitalTwinPanel } from './DigitalTwinPanel';
import { FuturesTimePanel } from './FuturesTimePanel';

type EcoSection = 'twin' | 'futures' | 'development' | 'creative' | 'platform';

const SECTIONS: Array<{ id: EcoSection; label: string }> = [
  { id: 'twin', label: 'Digital Twin' },
  { id: 'futures', label: 'Время и Сценарии' },
  { id: 'development', label: 'Мечты и Self Lab' },
  { id: 'creative', label: 'Студия и Исследования' },
  { id: 'platform', label: 'Агент и Память 2.0' },
];

export const EcosystemHubView: React.FC = () => {
  const [section, setSection] = useState<EcoSection>('twin');

  return (
    <main className="page-container stack" aria-label="DEEP PROFILE 2.0 Экосистема">
      <header>
        <span className="card-kicker">DEEP PROFILE 2.0 · PERSONAL INTELLIGENCE ECOSYSTEM</span>
        <h1>Экосистема личного интеллекта</h1>
        <p className="muted-text">
          Модель PERSON × SITUATION × STATE × TIME. Без диагнозов, без рейтингов успешности, с полным контролем согласий.
        </p>
      </header>
      <nav style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} aria-label="Разделы экосистемы">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            className={section === s.id ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setSection(s.id)}
          >
            {s.label}
          </button>
        ))}
      </nav>
      {section === 'twin' && <DigitalTwinPanel />}
      {section === 'futures' && <FuturesTimePanel />}
      {section === 'development' && <DevelopmentPanel />}
      {section === 'creative' && <CreativeResearchPanel />}
      {section === 'platform' && <AgentPlatformPanel />}
    </main>
  );
};
