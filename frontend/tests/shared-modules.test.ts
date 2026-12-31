import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const src = new URL('../src/', import.meta.url)

test('src/modern holds only what differs from the shared code in src', () => {
  const names = readdirSync(new URL('modern/', src), { recursive: true, encoding: 'utf8' }).filter((name) => /\.\w+$/.test(name))
  assert.ok(names.length > 0)
  const copies = names.filter((name) => {
    const shared = new URL(name.replaceAll('\\', '/'), src)
    return existsSync(shared) && readFileSync(shared).equals(readFileSync(new URL(`modern/${name.replaceAll('\\', '/')}`, src)))
  })
  assert.deepEqual(copies, [], 'Import the file from src instead of copying it')
})
