import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { classicSection, SECTION_ADDRESS } from '../src/settings/classic-sections.ts'

test('every Classic tab opens from its own address', () => {
  for (const [tab, address] of Object.entries(SECTION_ADDRESS)) assert.equal(classicSection(address), tab)
})

test('links made for Modern open the matching tab in Classic', () => {
  const index = readFileSync(new URL('../src/settings/settings-index.ts', import.meta.url), 'utf8')
  const modern = [...index.matchAll(/\{ id: '(\w+)'/g)].map((match) => match[1])
  assert.ok(modern.includes('appearance') && modern.includes('sources'))
  // Only the assistant page belongs on the first tab. Any other name there has fallen through.
  assert.deepEqual(modern.filter((id) => classicSection(id) === 'providers'), ['assistant'])
})

test('an unknown name opens the first tab', () => {
  assert.equal(classicSection('nothing'), 'providers')
  assert.equal(classicSection(), 'providers')
})
