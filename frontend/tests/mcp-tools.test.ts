import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { api } from '../src/api.ts'

const realFetch = globalThis.fetch
afterEach(() => void (globalThis.fetch = realFetch))
const answer = (body: object) => void (globalThis.fetch = async () => Response.json(body))

test('a library that cannot be reached is an error, although the request itself worked', async () => {
  answer({ ok: false, tools: [], errors: ['Qaf.ai: MCP unauthorized (401)'] })
  await assert.rejects(api.listMcpTools({ server_id: 'qaf-ai' }), /unauthorized/)
})

test('tools from the libraries that answered are still returned', async () => {
  answer({ ok: true, tools: [{ name: 'search' }], errors: ['Another: timed out'] })
  assert.equal((await api.listMcpTools()).tools.length, 1)
})
