import React from 'react';

export type CosmicMotif = 'orbit' | 'constellation' | 'meridian' | 'eclipse' | 'none';

interface CosmicCardProps extends React.HTMLAttributes<HTMLDivElement> {
  motif?: CosmicMotif;
  coord?: string;
  interactive?: boolean;
  tilt?: boolean;
  as?: 'article' | 'div' | 'aside' | 'section';
}

const MotifGraphic: React.FC<{ motif: CosmicMotif }> = ({ motif }) => {
  if (motif === 'none') return null;

  if (motif === 'orbit') {
    return (
      <svg className="cosmic-motif" viewBox="0 0 180 180" fill="none" aria-hidden="true">
        <circle cx="132" cy="48" r="54" stroke="currentColor" strokeWidth="0.7" opacity="0.22" />
        <ellipse cx="132" cy="48" rx="84" ry="28" transform="rotate(-24 132 48)" stroke="currentColor" strokeWidth="0.7" opacity="0.28" />
        <circle cx="132" cy="48" r="3" fill="currentColor" opacity="0.55" />
        <circle cx="72" cy="76" r="2" fill="var(--nebula)" opacity="0.85" />
      </svg>
    );
  }

  if (motif === 'constellation') {
    return (
      <svg className="cosmic-motif" viewBox="0 0 180 180" fill="none" aria-hidden="true">
        <path d="M52 38L96 54L134 32L152 78L114 96L96 54" stroke="currentColor" strokeWidth="0.7" opacity="0.24" />
        <circle cx="52" cy="38" r="2" fill="currentColor" opacity="0.55" />
        <circle cx="96" cy="54" r="2.8" fill="var(--nebula)" opacity="0.85" />
        <circle cx="134" cy="32" r="1.8" fill="currentColor" opacity="0.5" />
        <circle cx="152" cy="78" r="2.2" fill="currentColor" opacity="0.6" />
        <circle cx="114" cy="96" r="1.6" fill="currentColor" opacity="0.45" />
      </svg>
    );
  }

  if (motif === 'meridian') {
    return (
      <svg className="cosmic-motif" viewBox="0 0 180 180" fill="none" aria-hidden="true">
        <circle cx="130" cy="50" r="48" stroke="currentColor" strokeWidth="0.7" opacity="0.2" />
        <ellipse cx="130" cy="50" rx="22" ry="48" stroke="currentColor" strokeWidth="0.7" opacity="0.18" />
        <line x1="82" y1="50" x2="178" y2="50" stroke="currentColor" strokeWidth="0.7" opacity="0.2" />
        <line x1="130" y1="2" x2="130" y2="98" stroke="currentColor" strokeWidth="0.7" opacity="0.2" />
      </svg>
    );
  }

  return (
    <svg className="cosmic-motif" viewBox="0 0 180 180" fill="none" aria-hidden="true">
      <circle cx="132" cy="48" r="34" stroke="var(--nebula)" strokeWidth="1" opacity="0.34" />
      <circle cx="136" cy="46" r="32" fill="var(--bg-canvas)" opacity="0.85" />
      <circle cx="132" cy="48" r="56" stroke="currentColor" strokeWidth="0.6" strokeDasharray="3 5" opacity="0.22" />
    </svg>
  );
};

export const CosmicCard: React.FC<CosmicCardProps> = ({
  motif = 'orbit',
  coord,
  interactive = false,
  tilt = true,
  as = 'article',
  className = '',
  children,
  onPointerMove,
  onPointerLeave,
  ...rest
}) => {
  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    el.style.setProperty('--mx', `${x}px`);
    el.style.setProperty('--my', `${y}px`);

    if (tilt && e.pointerType === 'mouse' && rect.width > 0 && rect.height > 0) {
      const nx = (x / rect.width - 0.5) * 2;
      const ny = (y / rect.height - 0.5) * 2;
      el.style.setProperty('--ry', `${(nx * 3.6).toFixed(2)}deg`);
      el.style.setProperty('--rx', `${(-ny * 3.2).toFixed(2)}deg`);
    }
    onPointerMove?.(e);
  };

  const handleLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    onPointerLeave?.(e);
  };

  const Comp = as;

  return (
    <Comp
      className={`cosmic-card spotlight-card${interactive ? ' cosmic-card--interactive' : ''} ${className}`}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      {...rest}
    >
      <div className="cosmic-card-grid" aria-hidden="true" />
      <MotifGraphic motif={motif} />
      {coord && (
        <span className="cosmic-card-coord" aria-hidden="true">
          {coord}
        </span>
      )}
      <div className="cosmic-card-inner">{children}</div>
    </Comp>
  );
};
