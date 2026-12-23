import React, { useEffect, useState } from 'react';
import type { DomainChartPoint } from '../../shared/types';

interface ProfileChartsProps {
  points: DomainChartPoint[];
}

export const ProfileCharts: React.FC<ProfileChartsProps> = ({ points }) => {
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setRevealed(true));
    return () => cancelAnimationFrame(id);
  }, [points]);

  const size = 320;
  const center = size / 2;
  const maxRadius = 112;
  const count = points.length || 13;

  const getPoint = (index: number, level: number) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    const radius = (maxRadius * level) / 5;
    return {
      x: center + Math.cos(angle) * radius,
      y: center + Math.sin(angle) * radius,
      labelX: center + Math.cos(angle) * (maxRadius + 22),
      labelY: center + Math.sin(angle) * (maxRadius + 22),
      outerX: center + Math.cos(angle) * maxRadius,
      outerY: center + Math.sin(angle) * maxRadius,
    };
  };

  const polygonPoints = points
    .map((pt, i) => {
      const p = getPoint(i, revealed ? pt.level : 0.4);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="diagrams-grid">
      <div className="diagram-card">
        <div>
          <h3 className="diagram-card-title">Карта 13 направлений (A–M)</h3>
          <div className="diagram-legend">
            Фактический профиль ответов по дискретным уровням 1–5 без вымышленных медицинских процентов.
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flex: 1 }}>
          <svg
            viewBox={`0 0 ${size} ${size}`}
            width="100%"
            style={{ maxWidth: '320px', height: 'auto', overflow: 'visible' }}
            role="img"
            aria-label="Радиальная карта 13 направлений психологического исследования"
          >
            {[1, 2, 3, 4, 5].map((ring) => {
              const ringPts = points
                .map((_, i) => {
                  const p = getPoint(i, ring);
                  return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                })
                .join(' ');
              return (
                <polygon
                  key={ring}
                  points={ringPts}
                  fill="none"
                  stroke="var(--border-hairline)"
                  strokeWidth={ring === 5 ? 1.15 : 0.8}
                />
              );
            })}

            {points.map((pt, i) => {
              const p = getPoint(i, pt.level);
              return (
                <g key={pt.domainId}>
                  <line x1={center} y1={center} x2={p.outerX} y2={p.outerY} stroke="var(--border-hairline)" strokeWidth="0.8" />
                  <text
                    x={p.labelX}
                    y={p.labelY}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="var(--text-secondary)"
                    fontSize="11"
                    fontWeight="600"
                  >
                    {pt.code}
                  </text>
                </g>
              );
            })}

            <polygon
              points={polygonPoints}
              fill="var(--accent)"
              fillOpacity="0.16"
              stroke="var(--accent)"
              strokeWidth="1.8"
              strokeLinejoin="round"
              style={{ transition: 'all 480ms cubic-bezier(0.23, 1, 0.32, 1)' }}
            />

            {points.map((pt, i) => {
              const p = getPoint(i, revealed ? pt.level : 0.4);
              return (
                <circle
                  key={pt.domainId}
                  cx={p.x}
                  cy={p.y}
                  r="3.2"
                  fill="var(--bg-card)"
                  stroke="var(--accent)"
                  strokeWidth="1.7"
                >
                  <title>{`${pt.code} · ${pt.shortLabel}: ${pt.levelLabel} (${pt.level}/5)`}</title>
                </circle>
              );
            })}
          </svg>
        </div>
      </div>

      <div className="diagram-card">
        <div>
          <h3 className="diagram-card-title">Выраженность проявлений по направлениям</h3>
          <div className="diagram-legend">
            Указывается фактическое число отвеченных вопросов и уровень выраженности (1–5).
          </div>
        </div>

        <div className="axis-bars-list">
          {points.map((pt, idx) => (
            <div key={pt.domainId} className="axis-bar-row">
              <span className="axis-bar-name" title={`${pt.code}. ${pt.shortLabel}`}>
                {pt.code} · {pt.shortLabel}
              </span>
              <div className="axis-bar-track" aria-hidden="true">
                <div
                  className="axis-bar-fill"
                  style={{
                    transform: `scaleX(${revealed ? pt.level / 5 : 0.08})`,
                    transitionDelay: `${Math.min(idx * 20, 260)}ms`,
                  }}
                />
              </div>
              <span className="axis-bar-level">
                {pt.level}/5 ({pt.answeredCount} отв.)
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
