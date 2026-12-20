import { SYMPTOMS, triage } from '../clinic/model.ts'

/* ------------------------------------------------------------------ *
 *  Reads a mother's message in Bangla (or Banglish, or English) and
 *  finds the danger signs in it, then runs the clinic's triage rules.
 *
 *  Mothers write the way they speak: "সকাল থেকে মাথা খুব ব্যথা করছে",
 *  "rokto jacche", "বাচ্চা নড়ছে না", often with spelling slips. So:
 *    1. the text is normalised (Unicode forms, digits, spacing),
 *    2. it is split into clauses, so "জ্বর ছিল, এখন নেই" is two thoughts,
 *    3. each clause is matched against phrases for the twelve danger
 *       signs, allowing one or two letters to differ in longer words,
 *    4. a sign followed by "নেই", "না", "নাই" or "no" in its clause is
 *       dropped as negated, unless "না" is part of the sign itself
 *       ("নড়ছে না" means the baby is moving less),
 *    5. a blood pressure like "১৫২/১০১" is read out,
 *    6. the signs, the pressure and her week go through triage() in
 *       clinic/model.ts, the same rules the weekly call uses.
 *
 *  Every sign keeps the words that triggered it, so the doctor can see
 *  why a message was flagged. It never decides care; it sorts the inbox.
 * ------------------------------------------------------------------ */

export type Sign = { code: string; evidence: string; strong: boolean }
export type Reading = {
  signs: Sign[]
  bp: { systolic: number; diastolic: number } | null
  result: ReturnType<typeof triage>
}

type Phrase = { words: string[]; selfNegated?: boolean }
const BN_DIGITS = '০১২৩৪৫৬৭৮৯'
// each phrase is a list of words that must appear in order, close together,
// spelled the same way the incoming text is normalised
const P = (s: string, selfNegated = false): Phrase => ({ words: normalise(s).split(' '), selfNegated })

const LEXICON: Record<string, Phrase[]> = {
  headache: [P('মাথাব্যথা'), P('মাথা ব্যথা'), P('মাথা ব্যাথা'), P('মাথা ধরে'), P('মাথা ধরেছে'), P('মাথা ফেটে'), P('matha betha'), P('matha batha'), P('matha bytha'), P('headache'), P('head hurts'), P('head pain')],
  blurred_vision: [P('ঝাপসা'), P('চোখে কম'), P('চোখে অন্ধকার'), P('চোখে ঝিলমিল'), P('চোখে তারা'), P('jhapsa'), P('japsa'), P('blurred'), P('blurry'), P('blur')],
  swelling: [P('ফোলা'), P('ফুলে'), P('ফুলেছে'), P('ফুলে গেছে'), P('পায়ে পানি'), P('fola'), P('fule'), P('swelling'), P('swollen')],
  epigastric_pain: [P('বুকের নিচে ব্যথা'), P('পাঁজরের নিচে ব্যথা'), P('পেটের উপরে ব্যথা'), P('পেটের উপরের দিকে ব্যথা'), P('under ribs'), P('upper belly pain')],
  fits: [P('খিঁচুনি'), P('খিচুনি'), P('খিঁচুনী'), P('খিচুনী'), P('অজ্ঞান'), P('হুঁশ নেই', true), P('khichuni'), P('fits'), P('seizure'), P('convulsion'), P('fainted')],
  bleeding: [P('রক্ত যাচ্ছে'), P('রক্ত যায়'), P('রক্ত গেছে'), P('রক্ত পড়ছে'), P('রক্ত পড়'), P('রক্ত আসছে'), P('রক্ত বের'), P('রক্তপাত'), P('রক্ত ভাঙছে'), P('rokto jacche'), P('rokto jay'), P('rokto porche'), P('rokto ber'), P('bleeding'), P('blood coming')],
  water_breaking: [P('পানি ভেঙেছে'), P('পানি ভাঙছে'), P('পানি ভেঙে'), P('পানি ভাঙা'), P('পানি বের'), P('পানি পড়ছে'), P('পানি যাচ্ছে'), P('pani bhangche'), P('pani venge'), P('water broke'), P('waters broke'), P('water breaking')],
  less_movement: [P('নড়ছে না', true), P('নড়ে না', true), P('নড়াচড়া কম'), P('কম নড়ছে'), P('কম নড়'), P('নড়াচড়া করছে না', true), P('নাড়াচাড়া কম'), P('norche na', true), P('nore na', true), P('not moving', true), P('moving less'), P('less movement')],
  fever: [P('জ্বর'), P('গা গরম'), P('jwor'), P('jor ashche'), P('jor hoyeche'), P('fever')],
  breathless: [P('শ্বাসকষ্ট'), P('শ্বাস নিতে কষ্ট'), P('নিঃশ্বাস নিতে কষ্ট'), P('দম বন্ধ'), P('দম নিতে কষ্ট'), P('hapani'), P('shash kosto'), P('breathless'), P('short of breath'), P('cant breathe')],
  vomiting: [P('বমি'), P('বমী'), P('bomi'), P('vomit'), P('vomiting'), P('throwing up')],
  belly_pain: [P('পেটে ব্যথা'), P('পেট ব্যথা'), P('তলপেটে ব্যথা'), P('তলপেট ব্যথা'), P('পেট কামড়'), P('পেটে ব্যাথা'), P('pete betha'), P('pet betha'), P('stomach pain'), P('belly pain'), P('tummy pain')],
}

const STRONG_RAW = ['খুব', 'অনেক', 'তীব্র', 'প্রচণ্ড', 'প্রচন্ড', 'ভীষণ', 'বেশি', 'khub', 'onek', 'very', 'severe', 'bad', 'badly', 'a lot']
const NEGATORS_RAW = ['না', 'নেই', 'নাই', 'নি', 'নাহ', 'na', 'nai', 'nei', 'no', 'not', 'never', "don't", 'dont', "isn't", 'isnt']
const STRONG = STRONG_RAW.map((w) => normalise(w))
const NEGATORS = new Set(NEGATORS_RAW.map((w) => normalise(w)))
// clause breaks: punctuation and the words that turn a thought around
const BREAK = /[।.!?;,\n]+|\s(?:কিন্তু|তবে|আর এখন|এখন|but|now)\s/
const HYPOTHETICAL = /(?:^|\s)(?:যদি|if)(?:\s|$)|(?:রক্তপাত|খিঁচুনি)\s+(?:হলে|হওয়ার সম্ভাবনা)/
const RESOLVED = /(?:^|\s)(?:সেরে গেছে|ঠিক হ\u09dfে গেছে|বন্ধ হ\u09dfে গেছে|has stopped|went away|has resolved)(?:\s|$)/
const OTHER_PERSON = /(?:^|\s)(?:আমার মা|আমার বোন|my sister|my mother|my friend)(?:\s|$)/

export function normalise(text: string) {
  return (
    text
      .normalize('NFC')
      // the precomposed and decomposed forms of য়, ড়, ঢ় look the same but compare differently
      .replace(/\u09AF\u09BC/g, '\u09DF')
      .replace(/\u09A1\u09BC/g, '\u09DC')
      .replace(/\u09A2\u09BC/g, '\u09DD')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)))
      .replace(/[’`]/g, "'")
      .toLowerCase()
  )
}

const outsideCurrentReport = (clause: string) =>
  HYPOTHETICAL.test(clause) || RESOLVED.test(clause) || OTHER_PERSON.test(clause)

const words = (s: string) => s.split(/[\s\-–—:()"“”]+/).filter(Boolean)

// letters as the eye sees them: a consonant with its vowel sign is one unit
const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('bn', { granularity: 'grapheme' }) : null
const graphemes = (w: string) => (seg ? [...seg.segment(w)].map((x) => x.segment) : [...w])

function distance(a: string[], b: string[]) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = cur
    }
  }
  return row[b.length]
}

// a word matches a lexicon word if it starts with it (verb endings vary),
// or, for longer words, is within one or two letters of it
function wordMatches(word: string, target: string) {
  if (word === target || word.startsWith(target)) return true
  const a = graphemes(word)
  const b = graphemes(target)
  if (b.length < 4) return false
  const allowed = b.length >= 7 ? 2 : 1
  return distance(a.slice(0, b.length + 1), b) <= allowed || distance(a, b) <= allowed
}

// finds the phrase's words in order, with at most one word between each
function findPhrase(ws: string[], phrase: Phrase): [number, number] | null {
  for (let start = 0; start < ws.length; start++) {
    if (!wordMatches(ws[start], phrase.words[0])) continue
    let at = start
    let ok = true
    for (let k = 1; k < phrase.words.length; k++) {
      const next = [at + 1, at + 2].find((i) => i < ws.length && wordMatches(ws[i], phrase.words[k]))
      if (next === undefined) {
        ok = false
        break
      }
      at = next
    }
    if (ok) return [start, at]
  }
  return null
}

function negated(ws: string[], end: number, start: number) {
  // Bangla puts the negation after the verb: "জ্বর নেই", "রক্ত যাচ্ছে না"
  for (let i = end + 1; i <= Math.min(ws.length - 1, end + 3); i++) if (NEGATORS.has(ws[i])) return true
  // English puts it before: "no bleeding", "not dizzy"
  for (let i = Math.max(0, start - 2); i < start; i++) if (NEGATORS.has(ws[i])) return true
  return false
}

export function readBp(text: string) {
  const m = normalise(text).match(/(?<![\d/\\])(\d{2,3})\s*[/\\]\s*(\d{2,3})(?![\d/\\])/)
  if (!m) return null
  const systolic = +m[1]
  const diastolic = +m[2]
  if (systolic < 70 || systolic > 260 || diastolic < 40 || diastolic > 180 || diastolic >= systolic) return null
  return { systolic, diastolic }
}

export function findSigns(text: string): Sign[] {
  const found = new Map<string, Sign>()
  for (const clause of normalise(text).split(BREAK)) {
    if (outsideCurrentReport(clause)) continue
    const ws = words(clause)
    if (!ws.length) continue
    const strong = ws.some((w) => STRONG.some((s) => w === s || w.startsWith(s)))
    for (const [code, phrases] of Object.entries(LEXICON)) {
      for (const phrase of phrases) {
        const hit = findPhrase(ws, phrase)
        if (!hit) continue
        const [start, end] = hit
        if (!phrase.selfNegated && negated(ws, end, start)) continue
        const prev = found.get(code)
        found.set(code, { code, evidence: ws.slice(start, end + 1).join(' '), strong: strong || !!prev?.strong })
        break
      }
    }
  }
  return [...found.values()]
}

// Keep model proposals for review only when the quoted words occur in a
// current, affirmative clause. Reduced movement uses negative phrasing.
export function groundModelSigns(text: string, candidates: { code: string; evidence: string }[]) {
  const clauses = normalise(text).split(BREAK)
  return candidates.filter(({ code, evidence }) => {
    if (!SYMPTOMS.includes(code) || !evidence.trim() || !text.includes(evidence)) return false
    const evidenceWords = words(normalise(evidence).replace(/[।.!?;,]+/g, ''))
    if (!evidenceWords.length) return false
    return clauses.some((clause) => {
      if (outsideCurrentReport(clause)) return false
      const tokens = words(clause)
      const start = tokens.findIndex((_, i) => evidenceWords.every((word, j) => tokens[i + j] === word))
      if (start < 0) return false
      if (code === 'less_movement') return findSigns(clause).some((sign) => sign.code === code)
      return !evidenceWords.some((word) => NEGATORS.has(word))
        && !negated(tokens, start + evidenceWords.length - 1, start)
    })
  })
}

export function readMessage(text: string, week: number): Reading {
  const signs = findSigns(text)
  const bp = readBp(text)
  return { signs, bp, result: signs.length || bp ? triage(signs.map((s) => s.code), bp, week) : null }
}
