// Run with: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findSigns, groundModelSigns, readBp, readMessage } from '../src/triage/bangla.ts'

const codes = (t: string) => findSigns(t).map((s) => s.code).sort()

test('finds danger signs in everyday Bangla', () => {
  assert.deepEqual(codes('সকাল থেকে মাথা খুব ব্যথা করছে, চোখে একটু ঝাপসা লাগছে।'), ['blurred_vision', 'headache'])
  assert.deepEqual(codes('অল্প রক্ত যাচ্ছে, কী করব?'), ['bleeding'])
  assert.deepEqual(codes('আজ বাচ্চা আগের মতো নড়ছে না মনে হচ্ছে।'), ['less_movement'])
  assert.deepEqual(codes('পা আর মুখ ফুলে গেছে'), ['swelling'])
  assert.deepEqual(codes('পানি ভেঙেছে মনে হয়'), ['water_breaking'])
})

test('reads Banglish and English', () => {
  assert.deepEqual(codes('matha betha korche, rokto jacche'), ['bleeding', 'headache'])
  assert.deepEqual(codes('Severe headache and blurry vision since morning'), ['blurred_vision', 'headache'])
})

test('forgives small spelling slips', () => {
  assert.deepEqual(codes('মাথাবেথা করছে'), ['headache'])
  assert.deepEqual(codes('খিচুনী হয়েছিল'), ['fits'])
})

test('drops signs she says she does not have', () => {
  assert.deepEqual(codes('জ্বর নেই, বমিও হচ্ছে না'), [])
  assert.deepEqual(codes('রক্ত যাচ্ছে না'), [])
  assert.deepEqual(codes('no bleeding, no fever'), [])
  assert.deepEqual(codes('গতকাল জ্বর ছিল, এখন নেই। কিন্তু পেটে ব্যথা'), ['belly_pain', 'fever'])
})

test('does not mistake blood pressure for bleeding', () => {
  assert.deepEqual(codes('রক্তচাপ মাপিয়েছি'), [])
  assert.deepEqual(codes('my blood pressure is fine'), [])
  assert.deepEqual(codes('জরুরি দরকার'), [])
})

test('ordinary messages raise nothing', () => {
  assert.equal(readMessage('জি, ঠিক আছে। এখন ভালো আছি।', 30).result, null)
  assert.equal(readMessage('এই মাসের চেকআপে আসতে পারব না, শ্বশুরবাড়ি গেছি।', 21).result, null)
})

test('reads blood pressure in Bangla or English digits', () => {
  assert.deepEqual(readBp('প্রেশার ১৫২/১০১'), { systolic: 152, diastolic: 101 })
  assert.deepEqual(readBp('bp 120/80'), { systolic: 120, diastolic: 80 })
  assert.equal(readBp('তারিখ 12/10'), null)
})

test('runs the clinic triage rules on what it found', () => {
  assert.deepEqual(readMessage('মাথা খুব ব্যথা, চোখে ঝাপসা', 32).result, { level: 'red', rule: 'preeclampsia_signs' })
  assert.deepEqual(readMessage('মাথা খুব ব্যথা, চোখে ঝাপসা', 14).result, { level: 'amber', rule: 'symptom_review' })
  assert.deepEqual(readMessage('অল্প রক্ত যাচ্ছে', 29).result, { level: 'red', rule: 'bleeding' })
  assert.deepEqual(readMessage('বাচ্চা নড়ছে না', 36).result, { level: 'amber', rule: 'less_movement' })
  assert.deepEqual(readMessage('বাসায় মেপেছি ১৬৫/১১২', 30).result, { level: 'red', rule: 'severe_bp' })
})

test('flags recognized signs for review even without a red rule', () => {
  for (const text of ['চোখে ঝাপসা', 'পানি ভেঙেছে', 'বুকের নিচে ব্যথা']) {
    assert.equal(readMessage(text, 38).result?.level, 'amber')
  }
})

test('does not read a date or part of a long number as blood pressure', () => {
  assert.equal(readBp('12/12/2026'), null)
  assert.equal(readBp('1160/110'), null)
})

test('extracts each of the twelve fixed symptom codes from Bangla evidence', () => {
  const reports = {
    headache: 'মাথা ব্যথা করছে',
    blurred_vision: 'চোখে ঝাপসা',
    swelling: 'পা ফুলে গেছে',
    epigastric_pain: 'পাঁজরের নিচে ব্যথা',
    fits: 'খিঁচুনি হচ্ছে',
    bleeding: 'রক্তপাত হচ্ছে',
    water_breaking: 'পানি ভেঙেছে',
    less_movement: 'বাচ্চা নড়ছে না',
    fever: 'জ্বর এসেছে',
    breathless: 'শ্বাস নিতে কষ্ট',
    vomiting: 'বমি হচ্ছে',
    belly_pain: 'পেটে ব্যথা',
  }
  for (const [code, text] of Object.entries(reports)) {
    const signs = findSigns(text)
    assert.ok(signs.some((sign) => sign.code === code && sign.evidence), `${code}: ${text}`)
  }
})

test('hypothetical, resolved and third-person reports do not become red alerts', () => {
  for (const text of [
    'যদি রক্তপাত হয় কী করব?',
    'রক্তপাত বন্ধ হয়ে গেছে।',
    'আমার বোনের খবর: আমার বোন রক্তপাত হচ্ছে',
    'if bleeding starts call the doctor',
    'bleeding has stopped',
  ]) {
    assert.equal(readMessage(text, 32).result, null, text)
  }
})


test('rejects unsupported model labels, invented quotes, and negated quotes', () => {
  const text = 'আমার রক্তপাত হচ্ছে না। বাচ্চা নড়ছে না।'
  assert.deepEqual(groundModelSigns(text, [
    { code: 'bleeding', evidence: 'রক্তপাত হচ্ছে' },
    { code: 'bleeding', evidence: 'আমার রক্তপাত হচ্ছে না।' },
    { code: 'fits', evidence: 'খিঁচুনি' },
    { code: 'advice', evidence: 'বাচ্চা নড়ছে না' },
    { code: 'less_movement', evidence: 'বাচ্চা নড়ছে না' },
  ]), [{ code: 'less_movement', evidence: 'বাচ্চা নড়ছে না' }])
})
