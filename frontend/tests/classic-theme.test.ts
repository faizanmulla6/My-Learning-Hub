import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { DEFAULT_APPEARANCE } from '../src/theme/appearance.ts'
import { THEMES } from '../src/theme/themes.ts'
import { classicTheme, UI_THEME_OPTIONS } from '../src/uiTheme.ts'

test('Classic shows its own themes and falls back to Cobalt for the rest', () => {
  const own = UI_THEME_OPTIONS.map((option) => option.id as string)
  for (const { id } of THEMES) assert.equal(classicTheme(id), own.includes(id) ? id : 'classic')
  assert.equal(classicTheme('system'), 'classic')
})

test('the shared default still follows the system, whichever interface opens first', () => {
  assert.equal(DEFAULT_APPEARANCE.theme, 'system')
})

/** Runs the inline script of a page the way a browser does before the first paint. */
function firstPaint(page: string, stored: Record<string, string>) {
  const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8')
  const code = html.match(/<script>([\s\S]*?)<\/script>/)![1]
  const dataset: Record<string, string> = {}
  let sentTo = ''
  const documentElement = { dataset, removeAttribute: () => delete dataset.uiTheme }
  new Function('document', 'localStorage', 'matchMedia', 'location', code)(
    { documentElement },
    { getItem: (key: string) => stored[key] ?? null },
    () => ({ matches: false }),
    { hash: '#/books', replace: (url: string) => (sentTo = url) },
  )
  return { theme: dataset.uiTheme, sentTo }
}

test('the first paint of Classic matches what the app draws', () => {
  for (const theme of [...THEMES.map((t) => t.id), 'system']) {
    const drawn = classicTheme(theme)
    const stored = { mlh_appearance: JSON.stringify({ theme }), mlh_ui_theme: 'emerald' }
    assert.equal(firstPaint('index.html', stored).theme, drawn === 'classic' ? undefined : drawn, theme)
  }
  assert.equal(firstPaint('index.html', { mlh_ui_theme: 'emerald' }).theme, 'emerald', 'a theme saved before the redesign')
  assert.equal(firstPaint('index.html', { mlh_appearance: '{broken' }).theme, undefined)
})

test('each page sends people to the interface they chose, and never in a circle', () => {
  assert.equal(firstPaint('index.html', { mlh_ui_mode: 'modern' }).sentTo, '/modern.html#/books')
  assert.equal(firstPaint('modern.html', { mlh_ui_mode: 'classic' }).sentTo, '/#/books')
  for (const page of ['index.html', 'modern.html'])
    for (const mode of [page === 'index.html' ? 'classic' : 'modern', 'banana', undefined])
      assert.equal(firstPaint(page, mode ? { mlh_ui_mode: mode } : {}).sentTo, '')
})
