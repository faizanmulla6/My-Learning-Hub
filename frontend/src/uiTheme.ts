export type UiThemeId = 'classic' | 'emerald' | 'dark' | 'light';

export interface UiThemeOption {
  id: UiThemeId;
  name: string;
  subtitle: string;
  swatches: [string, string, string];
}

export const UI_THEME_STORAGE_KEY = 'mlh_ui_theme';

export const UI_THEME_OPTIONS: UiThemeOption[] = [
  {
    id: 'classic',
    name: 'Classic Cobalt (Default)',
    subtitle: 'Clean white & cobalt blue study studio.',
    swatches: ['#f7f8fa', '#ffffff', '#2563eb'],
  },
  {
    id: 'emerald',
    name: 'Fahm Emerald Sanctuary',
    subtitle: 'Deep emerald, antique gold & subtle Islamic lattice.',
    swatches: ['#06140f', '#0a2219', '#e8c36a'],
  },
  {
    id: 'dark',
    name: 'Fahm Deep Forest',
    subtitle: 'Calm forest slate with muted gold accents.',
    swatches: ['#102b25', '#17372f', '#d1b976'],
  },
  {
    id: 'light',
    name: 'Fahm Warm Parchment',
    subtitle: 'Warm ivory paper, deep green & antique gold.',
    swatches: ['#f7f6f0', '#0c4d41', '#9e7634'],
  },
];

export function getStoredUiTheme(): UiThemeId {
  try {
    const raw = window.localStorage.getItem(UI_THEME_STORAGE_KEY);
    if (raw === 'emerald' || raw === 'dark' || raw === 'light' || raw === 'classic') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'classic';
}

export function applyUiTheme(theme: UiThemeId): void {
  const safe: UiThemeId =
    theme === 'emerald' || theme === 'dark' || theme === 'light' ? theme : 'classic';
  if (safe === 'classic') {
    document.documentElement.removeAttribute('data-ui-theme');
  } else {
    document.documentElement.setAttribute('data-ui-theme', safe);
  }
  try {
    window.localStorage.setItem(UI_THEME_STORAGE_KEY, safe);
  } catch {
    // ignore storage errors
  }
}

export function initUiTheme(): UiThemeId {
  const t = getStoredUiTheme();
  applyUiTheme(t);
  return t;
}
