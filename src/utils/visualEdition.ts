import { useEffect, useState } from 'react';

export type VisualEdition = 'mono' | 'luxe';

const STORAGE_KEY = 'dp:visual-edition';
const CHANGE_EVENT = 'dp:edition-change';

export function getVisualEdition(): VisualEdition {
  if (typeof window === 'undefined') return 'mono';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'mono' || saved === 'luxe') return saved;
    if (saved === 'classic') return 'mono';
  } catch {}
  return 'mono';
}

export function applyVisualEdition(edition: VisualEdition): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.edition = edition;
  }
}

export function setVisualEdition(edition: VisualEdition): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, edition);
  } catch {}
  applyVisualEdition(edition);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<VisualEdition>(CHANGE_EVENT, { detail: edition }));
  }
}

export function useVisualEdition(): [VisualEdition, (next: VisualEdition) => void] {
  const [edition, setEditionState] = useState<VisualEdition>(() => {
    const initial = getVisualEdition();
    applyVisualEdition(initial);
    return initial;
  });

  useEffect(() => {
    applyVisualEdition(edition);
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<VisualEdition>).detail;
      if (detail === 'mono' || detail === 'luxe') {
        setEditionState(detail);
      } else {
        setEditionState(getVisualEdition());
      }
    };
    window.addEventListener(CHANGE_EVENT, handler);
    return () => window.removeEventListener(CHANGE_EVENT, handler);
  }, [edition]);

  return [edition, setVisualEdition];
}
