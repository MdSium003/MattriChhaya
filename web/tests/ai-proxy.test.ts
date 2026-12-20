import { test } from 'node:test'
import assert from 'node:assert/strict'
import { POST as handler } from '../api/ai/[...path].ts'

test('Vercel proxy validates methods, origin and size and sends only server credentials', async () => {
  const original = globalThis.fetch
  const previous = { AI_SERVER_KEY: process.env.AI_SERVER_KEY, AI_SERVER_URL: process.env.AI_SERVER_URL }
  process.env.AI_SERVER_KEY = 'server-only-test-secret'
  process.env.AI_SERVER_URL = 'https://ai.example.test'
  try {
    let called = 0
    globalThis.fetch = (async (url, init) => {
      called++
      assert.equal(String(url), 'https://ai.example.test/api/ai/risk')
      assert.equal(new Headers(init?.headers).get('x-mattri-key'), 'server-only-test-secret')
      assert.equal(new Headers(init?.headers).get('authorization'), null)
      assert.equal(new TextDecoder().decode(init?.body as Uint8Array), '{"age":35}')
      return Response.json({ model: 'test' })
    }) as typeof fetch
    const url = 'https://web.example.test/api/ai/risk'
    assert.equal((await handler(new Request(url))).status, 405)
    assert.equal((await handler(new Request(url, {
      method: 'POST', headers: { Origin: 'https://third-party.example.test' },
    }))).status, 403)
    assert.equal((await handler(new Request(url, {
      method: 'POST', body: 'x'.repeat(17_000),
    }))).status, 413)
    const response = await handler(new Request(url, {
      method: 'POST', body: '{"age":35}', headers: { 'X-Mattri-Key': 'client-value', Authorization: 'fake' },
    }))
    assert.deepEqual(await response.json(), { model: 'test' })
    assert.equal(called, 1)
  } finally {
    globalThis.fetch = original
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})
