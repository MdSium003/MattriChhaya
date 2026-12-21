import { QUESTIONS, type CallScript } from './gateway.ts'

/* The weekly call, done by SMS from a phone that cannot run an IVR:
   the questions as one numbered list, and her numbered reply read back
   as the keypad answers a real call would have collected. */

// short names for the questionnaire, in the call's order
const SHORT: Record<string, string> = {
  bleeding: 'রক্তপাত', fits: 'খিঁচুনি/অজ্ঞান', headache: 'খুব মাথাব্যথা', blurred_vision: 'চোখে ঝাপসা',
  epigastric_pain: 'বুকের নিচে ব্যথা', swelling: 'হঠাৎ ফোলা', water_breaking: 'পানি ভাঙা', less_movement: 'বাচ্চা কম নড়ে',
  fever: 'জ্বর', breathless: 'শ্বাসকষ্ট', vomiting: 'অনেক বমি', belly_pain: 'পেটে ব্যথা',
}
const BN = '০১২৩৪৫৬৭৮৯'
const bnDigits = (n: number) => String(n).replace(/\d/g, (d) => BN[+d])

export function questionnaire(script: CallScript) {
  const list = QUESTIONS.map((q, i) => `${bnDigits(i + 1)} ${SHORT[q.code]}`).join(', ')
  return `${script.greeting} এখন কোনটি হচ্ছে? নম্বর লিখে উত্তর দিন, যেমন "১ ৩"। ${list}। সব ঠিক থাকলে ০ লিখুন।`
}

// a reply made only of numbers is an answer to the questionnaire
export function readAnswers(text: string): Record<string, 1 | 2> | null {
  const t = text.replace(/[০-৯]/g, (d) => String(BN.indexOf(d))).trim()
  if (!/^[\d\s,.;\-/]+$/.test(t)) return null
  const picked = new Set(t.split(/[^\d]+/).filter(Boolean).map(Number))
  if ([...picked].some((n) => n < 0 || n > QUESTIONS.length)) return null
  return Object.fromEntries(QUESTIONS.map((q, i) => [q.code, picked.has(i + 1) ? 1 : 2])) as Record<string, 1 | 2>
}
