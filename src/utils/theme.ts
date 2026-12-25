const THEME_STORAGE_KEY = 'deep-profile:color-scheme';

export type ResolvedTheme = 'light' | 'dark';

export function getStoredThemeOverride(): ResolvedTheme | null {
  try {
    const val = localStorage.getItem(THEME_STORAGE_KEY);
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

export function getRenderedTheme(): ResolvedTheme {
  return getStoredThemeOverride() ?? 'dark';
}

export function applyThemeMeta(theme: ResolvedTheme): void {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', theme);
  }
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', theme === 'light' ? '#f3f1ec' : '#070709');
  }
}

export function toggleColorScheme(): ResolvedTheme {
  const target: ResolvedTheme = getRenderedTheme() === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem(THEME_STORAGE_KEY, target);
  } catch {
    // Ignore storage failures
  }
  applyThemeMeta(target);
  return target;
}

export function subscribeThemeChanges(onChange: (theme: ResolvedTheme) => void): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY) {
      const next = getRenderedTheme();
      applyThemeMeta(next);
      onChange(next);
    }
  };
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener('storage', handleStorage);
  };
}
