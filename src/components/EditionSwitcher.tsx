import React, { useEffect, useState } from 'react';
import { useVisualEdition, type VisualEdition } from '../utils/visualEdition';
import { updateHudConfig } from '../webgl/hudStore';
import type { HudThemeId } from '../webgl/types';

const EDITION_TO_HUD_THEME: Record<VisualEdition, HudThemeId> = {
  mono: 'obsidian',
  luxe: 'ember',
};

const OPTIONS: Array<{ id: VisualEdition; label: string; hint: string }> = [
  { id: 'mono', label: 'Моно', hint: 'Чистый чёрный обсидиан и ледяные белые линии' },
  { id: 'luxe', label: 'Люкс', hint: 'Объёмное стекло, блики и тёплый золотой акцент' },
];

export interface EditionSwitcherProps {
  className?: string;
  inline?: boolean;
}

export const EditionSwitcher: React.FC<EditionSwitcherProps> = ({ className, inline = false }) => {
  const [edition, setEdition] = useVisualEdition();
  const [scrolledPastHero, setScrolledPastHero] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolledPastHero(window.scrollY > 360);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const rootClassName = ['edition-switcher', inline ? 'edition-switcher--inline' : '', className]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={rootClassName}
      role="group"
      aria-label="Переключатель визуального стиля"
      style={
        scrolledPastHero
          ? { opacity: 0, pointerEvents: 'none', transform: 'translateY(-6px)' }
          : inline
            ? { position: 'static' }
            : undefined
      }
    >
      {OPTIONS.map((opt) => (
        <button
          key={opt.id}
          type="button"
          className="edition-switcher-btn"
          aria-pressed={edition === opt.id}
          title={opt.hint}
          onClick={() => {
            setEdition(opt.id);
            updateHudConfig({
              theme: EDITION_TO_HUD_THEME[opt.id],
              customAccent: opt.id === 'luxe' ? '#e2b47c' : null,
            });
          }}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
};

export default EditionSwitcher;
