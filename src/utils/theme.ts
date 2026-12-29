const THEME_STORAGE_KEY = 'deep-profile:color-scheme';

export type ResolvedTheme = 'dark';

export function getStoredThemeOverride(): ResolvedTheme | null {
  return 'dark';
}

export function getRenderedTheme(): ResolvedTheme {
  return 'dark';
}

export function applyThemeMeta(_override: ResolvedTheme | null): void {
  if (typeof document === 'undefined') return;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', 'dark');
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
  } catch {
    // Ignore storage error
  }
}

export function toggleColorScheme(): ResolvedTheme {
  applyThemeMeta('dark');
  return 'dark';
}

export function subscribeThemeChanges(onChange: (theme: ResolvedTheme) => void): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY) {
      applyThemeMeta('dark');
      onChange('dark');
    }
  };
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener('storage', handleStorage);
  };
}
