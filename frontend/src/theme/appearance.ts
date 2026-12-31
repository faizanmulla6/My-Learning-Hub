import { useSyncExternalStore } from 'react'
import { isThemeId, type ThemeChoice, type ThemeId } from './themes.ts'

export const DOCKS = ['left', 'right', 'top', 'bottom'] as const
export type Dock = (typeof DOCKS)[number]
export type NavSize = 'full' | 'compact'

export interface Appearance {
  theme: ThemeChoice
  /** Used when the theme follows the system. */
  light: ThemeId
  dark: ThemeId
  dock: Dock
  size: NavSize
  /** Destination ids kept on the taskbar. */
  pinned: string
}

export const DEFAULT_APPEARANCE: Appearance = {
  theme: 'system',
  light: 'classic',
  dark: 'dark',
  dock: 'left',
  size: 'full',
  pinned: 'dashboard,courses,library,flashcards',
}

/** index.html and modern.html read this key before the first paint. Keep the two in step. */
const KEY = 'mlh_appearance'
const LEGACY_THEME_KEY = 'mlh_ui_theme'
/** Set while a change has not reached the server yet. */
const UNSYNCED_KEY = 'mlh_appearance_unsynced'

export function cleanAppearance(raw: unknown): Appearance {
  const given = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Appearance, unknown>>
  const base = DEFAULT_APPEARANCE
  return {
    theme: given.theme === 'system' || isThemeId(given.theme) ? given.theme : base.theme,
    light: isThemeId(given.light) ? given.light : base.light,
    dark: isThemeId(given.dark) ? given.dark : base.dark,
    dock: DOCKS.includes(given.dock as Dock) ? (given.dock as Dock) : base.dock,
    size: given.size === 'compact' ? 'compact' : 'full',
    pinned: typeof given.pinned === 'string' ? given.pinned : base.pinned,
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null // Private windows may block storage. The choice then lasts until reload.
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // See read().
  }
}

function load(): Appearance {
  try {
    const saved = read(KEY)
    if (saved) return cleanAppearance(JSON.parse(saved))
  } catch {
    // A damaged value falls through to the defaults.
  }
  const legacy = read(LEGACY_THEME_KEY)
  return cleanAppearance(isThemeId(legacy) ? { theme: legacy } : {})
}

let current: Appearance = { ...DEFAULT_APPEARANCE }
let push: ((appearance: Appearance) => Promise<unknown>) | null = null
const listeners = new Set<() => void>()
const prefersDark = () => window.matchMedia('(prefers-color-scheme: dark)')

export function resolveTheme(appearance: Appearance, systemIsDark: boolean): ThemeId {
  if (appearance.theme !== 'system') return appearance.theme
  return systemIsDark ? appearance.dark : appearance.light
}

/** Puts the saved choice on the page. Each interface can draw a different set of themes. */
export type DrawTheme = (appearance: Appearance, systemIsDark: boolean) => void

const drawAnyTheme: DrawTheme = (appearance, systemIsDark) => {
  document.documentElement.dataset.uiTheme = resolveTheme(appearance, systemIsDark)
}
let draw = drawAnyTheme

function paint() {
  draw(current, prefersDark().matches)
}

function adopt(next: Appearance) {
  current = next
  write(KEY, JSON.stringify(next))
  paint()
  listeners.forEach((listener) => listener())
}

async function sync() {
  if (!push) return
  const sent = current
  try {
    await push(sent)
    if (sent === current) write(UNSYNCED_KEY, null)
  } catch {
    // Kept on this device and sent the next time the app opens.
  }
}

/** An interface that cannot draw a saved theme shows another one, but must never save that substitute. */
export function initAppearance(drawTheme: DrawTheme = drawAnyTheme) {
  draw = drawTheme
  adopt(load())
  prefersDark().addEventListener('change', paint)
}

/** Called once the server has answered: the newest of the two copies wins. */
export function connectAppearance(fromServer: unknown, save: (appearance: Appearance) => Promise<unknown>) {
  push = save
  const has = fromServer && typeof fromServer === 'object' && Object.keys(fromServer).length > 0
  if (has && !read(UNSYNCED_KEY)) adopt(cleanAppearance(fromServer))
  else void sync()
}

export function setAppearance(patch: Partial<Appearance>) {
  adopt(cleanAppearance({ ...current, ...patch }))
  write(UNSYNCED_KEY, '1')
  void sync()
}

export function getAppearance(): Appearance {
  return current
}

export function useAppearance(): Appearance {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, getAppearance)
}
