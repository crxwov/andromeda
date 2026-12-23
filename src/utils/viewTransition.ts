import { flushSync } from 'react-dom';

export type TransitionDirection = 'forward' | 'backward' | 'none';

export function navigateWithTransition(
  updateDOM: () => void,
  direction: TransitionDirection = 'forward'
): void {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const doc = document as Document & {
    startViewTransition?: (options: {
      update: () => void;
      types?: string[];
    }) => unknown;
  };

  if (direction === 'none' || prefersReduced || typeof doc.startViewTransition !== 'function') {
    updateDOM();
    return;
  }

  try {
    doc.startViewTransition({
      update: () => {
        flushSync(updateDOM);
      },
      types: [direction],
    });
  } catch {
    updateDOM();
  }
}
