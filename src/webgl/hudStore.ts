import { DEFAULT_HUD_CONFIG, type StudioHudConfig } from './types';

type Listener = (config: StudioHudConfig) => void;

let state: StudioHudConfig = { ...DEFAULT_HUD_CONFIG };
const listeners = new Set<Listener>();
const regrowListeners = new Set<() => void>();
const resetViewListeners = new Set<() => void>();

export function getHudConfig(): StudioHudConfig {
  return state;
}

export function updateHudConfig(patch: Partial<StudioHudConfig>): void {
  state = { ...state, ...patch };
  for (const fn of listeners) fn(state);
}

export function subscribeHudConfig(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function triggerHudRegrow(): void {
  for (const fn of regrowListeners) fn();
}

export function subscribeHudRegrow(fn: () => void): () => void {
  regrowListeners.add(fn);
  return () => {
    regrowListeners.delete(fn);
  };
}

export function triggerHudResetView(): void {
  for (const fn of resetViewListeners) fn();
}

export function subscribeHudResetView(fn: () => void): () => void {
  resetViewListeners.add(fn);
  return () => {
    resetViewListeners.delete(fn);
  };
}
