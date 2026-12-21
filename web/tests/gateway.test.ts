import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answersToSymptoms, bdPhone, callScript, equalSecret, QUESTIONS } from '../supabase/functions/_shared/gateway.ts'
import signs from '../src/triage/signs.json' with { type: 'json' }

test('the weekly call asks about every one of the twelve signs, once', () => {
  assert.deepEqual([...QUESTIONS.map((q) => q.code)].sort(), [...signs].sort())
})

test('keypad answers become symptoms: 1 is yes, anything else is not', () => {
  assert.deepEqual(answersToSymptoms({ bleeding: 1, fever: 2, headache: 1, made_up: 1 } as Record<string, 1 | 2>), ['bleeding', 'headache'])
  assert.deepEqual(answersToSymptoms({}), [])
})

test('phone numbers from a provider are read as the app stores them', () => {
  assert.equal(bdPhone('+8801712345678'), '01712345678')
  assert.equal(bdPhone('8801712345678'), '01712345678')
  assert.equal(bdPhone('০১৭১২৩৪৫৬৭৮'), '01712345678')
  assert.equal(bdPhone('01212345678'), null)
  assert.equal(bdPhone('12345'), null)
})

test('the call script carries the outbox id back to the webhook', () => {
  const s = callScript(42, 'ক্লিনিক', 'শাহানা')
  assert.equal(s.outbox_id, 42)
  assert.equal(s.questions.length, 12)
})

test('secrets are compared whole', () => {
  assert.ok(equalSecret('abc', 'abc'))
  assert.ok(!equalSecret('abc', 'abd'))
  assert.ok(!equalSecret('abc', 'abcd'))
})

test('validates provider callbacks before passing them to the workspace', async () => {
  const { isGatewayEvent } = await import('../supabase/functions/_shared/gateway.ts')
  assert.equal(isGatewayEvent({ type: 'keypad', outbox_id: 42, answers: { bleeding: 1 } }), true)
  assert.equal(isGatewayEvent({ type: 'keypad', outbox_id: 42, answers: { bleeding: '1' } }), false)
  assert.equal(isGatewayEvent({ type: 'delivery', status: 'delivered' }), false)
  assert.equal(isGatewayEvent({ type: 'delivery', status: 'delivered', provider_ref: 'test-42' }), true)
})

test('sends SMS and IVR scripts through a bridge with stable idempotency', async () => {
  const { createProvider } = await import('../supabase/functions/_shared/provider.ts')
  const calls: (RequestInit | undefined)[] = []
  const stub = (async (_url, init) => { calls.push(init); return Response.json({ ref: 'provider-42' }) }) as typeof fetch
  const provider = createProvider('https://bridge.example.test/api', 'test-key', stub)
  assert.deepEqual(await provider.sendSms('০১৭১২৩৪৫৬৭৮', 'Hello', 42), { ref: 'provider-42' })
  await provider.startCall('01712345678', callScript(43, 'Demo clinic', 'Demo mother'))
  assert.equal(new Headers(calls[0]?.headers).get('Idempotency-Key'), 'mattrichhaya-outbox-42')
  assert.equal(JSON.parse(String(calls[0]?.body)).to, '+8801712345678')
  assert.equal(JSON.parse(String(calls[1]?.body)).script.questions.length, 12)
  await assert.rejects(provider.sendSms('unknown', 'Hello', 42), /Invalid Bangladeshi recipient/)
})

import { questionnaire, readAnswers } from '../supabase/functions/_shared/phone.ts'

test('the SMS questionnaire lists all twelve signs and how to answer', () => {
  const text = questionnaire(callScript(7, 'ক্লিনিক', 'শাহানা'))
  assert.match(text, /^আসসালামু আলাইকুম শাহানা/)
  assert.ok(text.includes('১ রক্তপাত') && text.includes('১২ পেটে ব্যথা') && text.includes('০ লিখুন'))
})

test('a numbered reply becomes keypad answers; words stay a message', () => {
  const a = readAnswers('১ ৩')!
  assert.equal(a.bleeding, 1)
  assert.equal(a.headache, 1)
  assert.equal(a.fever, 2)
  assert.deepEqual(Object.values(readAnswers('0')!).filter((v) => v === 1), [])
  assert.equal(readAnswers('1,12').belly_pain, 1)
  assert.equal(readAnswers('রক্তপাত হচ্ছে'), null)
  assert.equal(readAnswers('13'), null)
})
