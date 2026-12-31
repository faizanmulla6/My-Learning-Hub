export type ReaderThemeId = 'white' | 'sepia' | 'parchment' | 'sage' | 'night' | 'emerald';

export interface ReaderThemeOption {
  id: ReaderThemeId;
  name: string;
  bg: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
}

export const READER_THEME_KEY = 'mlh_reader_theme';

export const READER_THEMES: ReaderThemeOption[] = [
  {
    id: 'white',
    name: 'Pure White',
    bg: '#f8fafc',
    surface: '#ffffff',
    text: '#1e293b',
    muted: '#64748b',
    border: '#e2e8f0',
    accent: '#0f766e',
  },
  {
    id: 'sepia',
    name: 'Turath Sepia',
    bg: '#efe6d5',
    surface: '#fbf6ec',
    text: '#2c2214',
    muted: '#7a6548',
    border: '#dfd2ba',
    accent: '#8c5a2b',
  },
  {
    id: 'parchment',
    name: 'Warm Parchment',
    bg: '#ebe5d6',
    surface: '#f7f3e8',
    text: '#183c32',
    muted: '#5f7068',
    border: '#d8d0bc',
    accent: '#9e7634',
  },
  {
    id: 'sage',
    name: 'Soft Sage',
    bg: '#e3ece6',
    surface: '#f2f7f3',
    text: '#173327',
    muted: '#516c60',
    border: '#c7d9cd',
    accent: '#236b4b',
  },
  {
    id: 'night',
    name: 'Charcoal Night',
    bg: '#161618',
    surface: '#202024',
    text: '#e8e2d5',
    muted: '#a39c8e',
    border: '#34343a',
    accent: '#d4ab62',
  },
  {
    id: 'emerald',
    name: 'Emerald Night',
    bg: '#06140f',
    surface: '#0a2219',
    text: '#f3ead6',
    muted: '#b5aa94',
    border: 'rgba(232,195,106,0.24)',
    accent: '#e8c36a',
  },
];

export function getStoredReaderTheme(): ReaderThemeId {
  try {
    const raw = window.localStorage.getItem(READER_THEME_KEY);
    if (READER_THEMES.some((t) => t.id === raw)) {
      return raw as ReaderThemeId;
    }
  } catch {
    // ignore storage errors
  }
  return 'sepia';
}

export function setStoredReaderTheme(id: ReaderThemeId): void {
  try {
    window.localStorage.setItem(READER_THEME_KEY, id);
  } catch {
    // ignore storage errors
  }
}

export function getReaderTheme(id?: ReaderThemeId): ReaderThemeOption {
  const target = id || getStoredReaderTheme();
  return READER_THEMES.find((t) => t.id === target) || READER_THEMES[1];
}
