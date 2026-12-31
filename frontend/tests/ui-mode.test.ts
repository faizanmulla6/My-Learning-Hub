import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getUiMode, switchUiMode } from '../src/uiMode.ts'

function open(pathname: string, setItem: (key: string, value: string) => void = () => {}) {
  const went: string[] = []
  Object.assign(globalThis, {
    window: { location: { pathname, hash: '#/books', replace: (url: string) => went.push(url) } },
    localStorage: { setItem, getItem: () => 'classic' },
  })
  return went
}

test('the interface is read from the page, whatever is stored', () => {
  open('/modern.html')
  assert.equal(getUiMode(), 'modern')
  open('/')
  assert.equal(getUiMode(), 'classic')
})

test('switching remembers the choice, keeps the place and leaves no extra history entry', () => {
  const stored: string[] = []
  const went = open('/', (key, value) => stored.push(`${key}=${value}`))
  switchUiMode('modern')
  assert.deepEqual([stored, went], [['mlh_ui_mode=modern'], ['/modern.html#/books']])
})

test('switching still works when storage is blocked', () => {
  const went = open('/modern.html', () => {
    throw new Error('blocked')
  })
  switchUiMode('classic')
  assert.deepEqual(went, ['/#/books'])
})
