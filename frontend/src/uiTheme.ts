import type { DrawTheme } from './theme/appearance.ts';

export type UiThemeId = 'classic' | 'emerald' | 'dark' | 'light';

export interface UiThemeOption {
  id: UiThemeId;
  name: string;
  subtitle: string;
  swatches: [string, string, string];
}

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

/**
 * The theme Classic shows for a saved choice. Modern shares that choice and has themes, and a
 * "match system" option, that Classic does not. Those show as Cobalt here and stay saved as they are.
 */
export function classicTheme(saved: string): UiThemeId {
  return UI_THEME_OPTIONS.find((option) => option.id === saved)?.id ?? 'classic';
}

/** Cobalt is the page without the attribute: themes/fahm.css restyles any page that has one. */
export const drawClassicTheme: DrawTheme = ({ theme }) => {
  const shown = classicTheme(theme);
  if (shown === 'classic') document.documentElement.removeAttribute('data-ui-theme');
  else document.documentElement.dataset.uiTheme = shown;
};
