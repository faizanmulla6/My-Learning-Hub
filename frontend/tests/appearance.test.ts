import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanAppearance, DEFAULT_APPEARANCE, resolveTheme } from '../src/theme/appearance.ts'

test('unknown or damaged choices fall back one by one', () => {
  assert.deepEqual(cleanAppearance(null), DEFAULT_APPEARANCE)
  assert.deepEqual(cleanAppearance('x'), DEFAULT_APPEARANCE)
  const mixed = cleanAppearance({ theme: 'gone', dock: 'bottom', size: 'huge', light: 3 })
  assert.deepEqual(mixed, { ...DEFAULT_APPEARANCE, dock: 'bottom' })
})

test('every theme id from before the redesign still works', () => {
  for (const id of ['classic', 'light', 'dark', 'emerald']) assert.equal(cleanAppearance({ theme: id }).theme, id)
})

test('following the system uses the chosen pair, a fixed theme ignores it', () => {
  const pair = cleanAppearance({ theme: 'system', light: 'fajr', dark: 'isha' })
  assert.equal(resolveTheme(pair, false), 'fajr')
  assert.equal(resolveTheme(pair, true), 'isha')
  assert.equal(resolveTheme({ ...pair, theme: 'majlis' }, true), 'majlis')
})
