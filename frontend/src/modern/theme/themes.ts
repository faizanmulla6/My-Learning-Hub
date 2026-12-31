/** Colours live in styles/themes.css. Ids are saved on people's devices, so never rename one. */
export const THEMES = [
  { id: 'classic', name: 'Lapis', mode: 'light', about: 'Cool white paper and lapis blue' },
  { id: 'light', name: 'Parchment', mode: 'light', about: 'Ivory page, deep green, old gold' },
  { id: 'fajr', name: 'Fajr', mode: 'light', about: 'Dawn violet with a rose horizon' },
  { id: 'zellij', name: 'Zellij', mode: 'light', about: 'Glazed teal and saffron tiles' },
  { id: 'majlis', name: 'Majlis', mode: 'light', about: 'Clay and pomegranate, softer corners' },
  { id: 'proof', name: 'Proof', mode: 'light', about: 'High contrast, square corners, no decoration' },
  { id: 'dark', name: 'Grove', mode: 'dark', about: 'Quiet grey green for long evenings' },
  { id: 'emerald', name: 'Sanctuary', mode: 'dark', about: 'Deep emerald and antique gold' },
  { id: 'isha', name: 'Isha', mode: 'dark', about: 'Warm near black and lamplight' },
  { id: 'astrolabe', name: 'Astrolabe', mode: 'dark', about: 'Midnight navy and exact brass lines' },
] as const

export type ThemeId = (typeof THEMES)[number]['id']
export type ThemeChoice = ThemeId | 'system'

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value)
}

export function themeName(id: ThemeId): string {
  return THEMES.find((theme) => theme.id === id)?.name ?? id
}
