const THEME_STORAGE_KEY = 'deep-profile:color-scheme';

export type ResolvedTheme = 'light' | 'dark';

function getSystemScheme(): ResolvedTheme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function getStoredThemeOverride(): ResolvedTheme | null {
  try {
    const val = localStorage.getItem(THEME_STORAGE_KEY);
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

export function getRenderedTheme(): ResolvedTheme {
  return getStoredThemeOverride() ?? getSystemScheme();
}

export function applyThemeMeta(override: ResolvedTheme | null): void {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', override ?? 'light dark');
  }
}

export function toggleColorScheme(): ResolvedTheme {
  const currentRendered = getRenderedTheme();
  const target: ResolvedTheme = currentRendered === 'dark' ? 'light' : 'dark';
  const system = getSystemScheme();

  try {
    if (target === system) {
      localStorage.removeItem(THEME_STORAGE_KEY);
      applyThemeMeta(null);
    } else {
      localStorage.setItem(THEME_STORAGE_KEY, target);
      applyThemeMeta(target);
    }
  } catch {
    applyThemeMeta(target);
  }

  return target;
}

export function subscribeThemeChanges(onChange: (theme: ResolvedTheme) => void): () => void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const handleMedia = () => {
    onChange(getRenderedTheme());
  };
  const handleStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY) {
      applyThemeMeta(getStoredThemeOverride());
      onChange(getRenderedTheme());
    }
  };

  media.addEventListener('change', handleMedia);
  window.addEventListener('storage', handleStorage);
  return () => {
    media.removeEventListener('change', handleMedia);
    window.removeEventListener('storage', handleStorage);
  };
}
