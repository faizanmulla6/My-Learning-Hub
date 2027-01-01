import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changedFields } from '../src/settings/draft.ts'
import type { AppSettings } from '../src/types.ts'

const loaded = { default_output_language: 'English', mcp_personal_notes: '0', daily_target_cards: 15, appearance: { theme: 'light' } } as unknown as AppSettings

test('an edit sends that field and nothing the page merely loaded', () => {
  assert.deepEqual(changedFields(loaded, { ...loaded, daily_target_cards: 20 }), { daily_target_cards: 20 })
  assert.deepEqual(changedFields(loaded, { ...loaded }), {})
})

test('an edit made while a save is running is still unsaved afterwards', () => {
  const sent = { daily_target_cards: 20, obsidian_vault_path: '/a' }
  const now = { daily_target_cards: 25, obsidian_vault_path: '/a' }
  assert.deepEqual(changedFields(sent, now), { daily_target_cards: 25 })
})
