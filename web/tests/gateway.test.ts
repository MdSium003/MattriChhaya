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
