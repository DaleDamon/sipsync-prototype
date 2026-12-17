// Dark-mode theme preference handling.
//
// The preference is 'system' | 'light' | 'dark', persisted in
// localStorage under 'sipsyncTheme' ('system' = key absent). The
// resolved theme is exposed as data-theme on <html>, where the token
// layer in index.css keys off it. An inline bootstrap script in
// public/index.html applies the same logic before first paint so a
// dark-mode phone never flashes the light theme; this module keeps
// it in sync once React is running.
export const THEME_STORAGE_KEY = 'sipsyncTheme';

export function getThemePreference() {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function storeThemePreference(pref) {
  try {
    if (pref === 'light' || pref === 'dark') {
      localStorage.setItem(THEME_STORAGE_KEY, pref);
    } else {
      localStorage.removeItem(THEME_STORAGE_KEY);
    }
  } catch {
    /* storage unavailable: preference lasts for this session only */
  }
}

export function systemPrefersDark() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

export function resolveTheme(pref) {
  return pref === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : pref;
}

const THEME_COLORS = { dark: '#140d10', light: '#5C0000' };

// Applies the resolved theme to <html data-theme> and the theme-color
// meta. forceLight keeps the Admin Portal on the light theme.
export function applyTheme(pref, forceLight = false) {
  const resolved = forceLight ? 'light' : resolveTheme(pref);
  document.documentElement.setAttribute('data-theme', resolved);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLORS[resolved]);
  return resolved;
}
