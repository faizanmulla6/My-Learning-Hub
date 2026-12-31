import { useSyncExternalStore } from 'react'
import { api } from '../api'
import { applyFontPreferences } from '../fontPrefs'
import { type ApiError, asApiError } from '../http'
import type { AppSettings } from '../types'

export type SaveState = 'idle' | 'saving' | 'saved' | 'failed'

interface State {
  settings: AppSettings | null
  save: SaveState
  error: ApiError | null
}

let state: State = { settings: null, save: 'idle', error: null }
/** Changes shown on the page that the server does not have yet. */
let pending: Partial<AppSettings> = {}
let timer: ReturnType<typeof setTimeout> | undefined
let running: Promise<void> | null = null
const listeners = new Set<() => void>()

function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const settings = await api.getSettings()
    set({ settings: { ...settings, ...pending }, error: null })
    applyFontPreferences(settings.font_preferences)
    return settings
  } catch (error) {
    set({ error: asApiError(error) })
    throw error
  }
}

async function flushOnce(): Promise<void> {
  const sending = pending
  pending = {}
  set({ save: 'saving', error: null })
  try {
    const settings = await api.updateSettings(sending)
    set({ settings: { ...settings, ...pending }, save: 'saved' })
  } catch (error) {
    // Keep the change on the page and let the reader try again.
    pending = { ...sending, ...pending }
    set({ save: 'failed', error: asApiError(error) })
    throw error
  }
}

/** Send waiting changes now, one request at a time so an older answer never wins. */
export async function flushSettings(): Promise<void> {
  clearTimeout(timer)
  if (running) await running.catch(() => {})
  if (Object.keys(pending).length === 0) return
  running = flushOnce()
  try {
    await running
  } finally {
    running = null
  }
}

/** Change settings straight away on the page and save shortly after. */
export function changeSettings(patch: Partial<AppSettings>, wait = 0): void {
  if (!state.settings) return
  // Setup steps are saved one at a time and must not wipe each other.
  if (patch.setup_progress) patch = { ...patch, setup_progress: { ...state.settings.setup_progress, ...patch.setup_progress } }
  pending = { ...pending, ...patch }
  set({ settings: { ...state.settings, ...patch }, save: 'saving' })
  clearTimeout(timer)
  timer = setTimeout(() => void flushSettings().catch(() => {}), wait)
}

export function useSettings(): State {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, () => state)
}

window.addEventListener('pagehide', () => {
  if (Object.keys(pending).length === 0) return
  void fetch('/api/settings', {
    method: 'PUT',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(pending),
  }).catch(() => {})
})
