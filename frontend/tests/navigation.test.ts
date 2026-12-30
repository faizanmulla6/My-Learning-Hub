import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dockAt } from '../src/navigation/dock.ts'
import { parseRoute, routeHash } from '../src/navigation/route.ts'

test('addresses open the right place', () => {
  assert.deepEqual(parseRoute(''), { view: 'dashboard', detail: '' })
  assert.deepEqual(parseRoute('#/lecture/12'), { view: 'studio', detail: '12' })
  assert.deepEqual(parseRoute('#/settings/assistant'), { view: 'settings', detail: 'assistant' })
  assert.deepEqual(parseRoute('#/courses/Usul%20al-Fiqh'), { view: 'courses', detail: 'Usul al-Fiqh' })
})

test('broken addresses still open something', () => {
  assert.equal(parseRoute('#/nowhere').view, 'dashboard')
  assert.equal(parseRoute('#/studio').view, 'dashboard')
  assert.deepEqual(parseRoute('#/lecture/abc'), { view: 'courses', detail: '' })
  assert.deepEqual(parseRoute('#/courses/%E0%A4%A'), { view: 'courses', detail: '' })
})

test('an address survives a round trip', () => {
  for (const detail of ['Fiqh', 'العقيدة', 'A/B & C']) {
    assert.deepEqual(parseRoute(routeHash('courses', detail)), { view: 'courses', detail })
  }
  assert.equal(routeHash('studio', 7), '#/lecture/7')
})

test('a dragged bar lands on the nearest edge, or nowhere from the middle', () => {
  assert.equal(dockAt(20, 400, 1200, 800), 'left')
  assert.equal(dockAt(1190, 400, 1200, 800), 'right')
  assert.equal(dockAt(600, 10, 1200, 800), 'top')
  assert.equal(dockAt(600, 790, 1200, 800), 'bottom')
  assert.equal(dockAt(600, 400, 1200, 800), null)
})
