import { useSyncExternalStore } from 'react'

export const VIEWS = [
  'dashboard',
  'courses',
  'books',
  'hifz',
  'converter',
  'sources',
  'study_plan',
  'import',
  'library',
  'flashcards',
  'settings',
  'studio',
] as const
export type AppView = (typeof VIEWS)[number]

export interface Route {
  view: AppView
  /** Lecture id, subject or settings section, depending on the view. */
  detail: string
}

/** #/lecture/12, #/settings/assistant, #/courses/Fiqh */
export function parseRoute(hash: string): Route {
  const [first = '', ...rest] = hash.replace(/^#\/?/, '').split('/')
  let detail = ''
  try {
    detail = decodeURIComponent(rest.join('/'))
  } catch {
    // A broken address opens the view itself.
  }
  if (first === 'lecture') return /^\d+$/.test(detail) ? { view: 'studio', detail } : { view: 'courses', detail: '' }
  if (first === 'studio' || !VIEWS.includes(first as AppView)) return { view: 'dashboard', detail: '' }
  return { view: first as AppView, detail }
}

export function routeHash(view: AppView, detail: string | number = ''): string {
  const name = view === 'studio' ? 'lecture' : view
  return `#/${name}${detail === '' ? '' : `/${encodeURIComponent(detail)}`}`
}

export function go(view: AppView, detail: string | number = '') {
  const hash = routeHash(view, detail)
  if (window.location.hash !== hash) window.location.hash = hash
}

let lastHash: string | null = null
let last: Route = { view: 'dashboard', detail: '' }

function read(): Route {
  const { hash } = window.location
  if (hash !== lastHash) {
    lastHash = hash
    last = parseRoute(hash)
  }
  return last
}

export function useRoute(): Route {
  return useSyncExternalStore((listener) => {
    window.addEventListener('hashchange', listener)
    return () => window.removeEventListener('hashchange', listener)
  }, read)
}
