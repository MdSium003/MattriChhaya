import { useSyncExternalStore } from 'react'

/* ------------------------------------------------------------------ *
 *  Messages between mothers and the clinic. A handful of earlier
 *  conversations ship with the page; anything sent from either side is
 *  kept in this browser and shows up in the other side's tabs at once.
 * ------------------------------------------------------------------ */

export type Text = string | { bn: string; en: string }
export type Msg = {
  id: string
  thread: string
  from: 'mother' | 'clinic'
  kind: 'text' | 'voice'
  text?: Text
  secs?: number
  audio?: string
  // the words of a voice note, from speech recognition, when the browser has it
  transcript?: string
  speechModel?: string
  speechReview?: boolean
  modelSigns?: { code: string; evidence: string }[]
  at: string
  demoEvent?: number
  path?: 1 | 2
}
export type Thread = {
  id: string
  name_bn: string
  name_en: string
  week: number
  village_bn: string
  village_en: string
  phone: string
}

// the mother who signs in on the patient side
export const ME = 'p-001'

export const THREADS: Thread[] = [
  { id: 'p-001', name_bn: 'শাহানা বেগম', name_en: 'Shahana Begum', week: 32, village_bn: 'কালিয়াকৈর', village_en: 'Kaliakair', phone: '01712408315' },
  { id: 't-rumana', name_bn: 'রুমানা আক্তার', name_en: 'Rumana Akter', week: 29, village_bn: 'শ্রীপুর', village_en: 'Sreepur', phone: '01819552740' },
  { id: 't-nasrin', name_bn: 'নাসরিন সুলতানা', name_en: 'Nasrin Sultana', week: 36, village_bn: 'টঙ্গী', village_en: 'Tongi', phone: '01556120983' },
  { id: 't-taslima', name_bn: 'তাসলিমা খাতুন', name_en: 'Taslima Khatun', week: 21, village_bn: 'কাপাসিয়া', village_en: 'Kapasia', phone: '01923774106' },
  { id: 't-moriom', name_bn: 'মরিয়ম খাতুন', name_en: 'Moriom Khatun', week: 24, village_bn: 'কালীগঞ্জ', village_en: 'Kaliganj', phone: '01710836452' },
]

const MIN = 60_000
type Seed = Omit<Msg, 'at' | 'id'> & { ago: number }
const SEED: Seed[] = [
  // Shahana, the week her blood pressure climbed
  { thread: 'p-001', from: 'clinic', kind: 'text', ago: 3 * 24 * 60, text: { bn: 'শাহানা আপা, গত সপ্তাহের চেকআপে রক্তচাপ একটু বেশি ছিল। মাথাব্যথা বা চোখে ঝাপসা দেখলে সাথে সাথে জানাবেন।', en: 'Shahana apa, your blood pressure was a little high at last week’s check-up. Tell us right away if you get a headache or blurred vision.' } },
  { thread: 'p-001', from: 'mother', kind: 'text', ago: 3 * 24 * 60 - 40, text: { bn: 'জি, ঠিক আছে। এখন ভালো আছি।', en: 'Yes, all right. I’m fine now.' } },
  { thread: 'p-001', from: 'mother', kind: 'voice', ago: 150, secs: 24 },
  { thread: 'p-001', from: 'mother', kind: 'text', ago: 146, text: { bn: 'সকাল থেকে মাথা খুব ব্যথা করছে, চোখে একটু ঝাপসা লাগছে।', en: 'My head has been hurting badly since morning and my eyes feel a bit blurry.' } },
  { thread: 'p-001', from: 'clinic', kind: 'text', ago: 120, text: { bn: 'আপা, আজই ক্লিনিকে চলে আসুন। ডা. ফারহানা আপনার জন্য অপেক্ষা করছেন। আসার পথে পরিবারের কাউকে সাথে রাখুন।', en: 'Apa, please come to the clinic today. Dr. Farhana is waiting for you. Bring someone from your family with you.' } },

  { thread: 't-rumana', from: 'mother', kind: 'voice', ago: 300, secs: 41 },
  { thread: 't-rumana', from: 'mother', kind: 'text', ago: 296, text: { bn: 'অল্প রক্ত যাচ্ছে, কী করব?', en: 'There is a little bleeding, what should I do?' } },

  { thread: 't-nasrin', from: 'mother', kind: 'text', ago: 22 * 60, text: { bn: 'আজ বাচ্চা আগের মতো নড়ছে না মনে হচ্ছে।', en: 'The baby doesn’t seem to be moving as much as before today.' } },
  { thread: 't-nasrin', from: 'clinic', kind: 'text', ago: 21 * 60, text: { bn: 'বাম পাশ ফিরে শুয়ে দুই ঘণ্টা গুনে দেখুন। ১০ বারের কম নড়লে এখনই আসুন।', en: 'Lie on your left side and count for two hours. If it’s fewer than 10 movements, come in now.' } },
  { thread: 't-nasrin', from: 'mother', kind: 'text', ago: 19 * 60, text: { bn: '১২ বার নড়েছে। ধন্যবাদ আপা।', en: 'It moved 12 times. Thank you apa.' } },

  { thread: 't-taslima', from: 'mother', kind: 'text', ago: 2 * 24 * 60, text: { bn: 'এই মাসের চেকআপে আসতে পারব না, শ্বশুরবাড়ি গেছি। পরের সপ্তাহে আসলে হবে?', en: 'I can’t come for this month’s check-up, I’m at my in-laws’. Is next week all right?' } },

  { thread: 't-moriom', from: 'mother', kind: 'voice', ago: 26 * 60, secs: 18 },
  { thread: 't-moriom', from: 'clinic', kind: 'text', ago: 25 * 60, text: { bn: 'পা উঁচু করে বিশ্রাম নিন। কাল সকালে এসে রক্তচাপ মাপিয়ে যাবেন।', en: 'Rest with your feet up. Come tomorrow morning to have your blood pressure checked.' } },
]

const KEY = 'mattrichaya-messages'
const READ_KEY = 'mattrichaya-messages-read'
const listeners = new Set<() => void>()
const born = Date.now()
const seeded: Msg[] = SEED.map(({ ago, ...m }, i) => ({ ...m, id: 's' + i, at: new Date(born - ago * MIN).toISOString() }))

const load = <T,>(k: string, d: T): T => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? '') as T
  } catch {
    return d
  }
}

type State = { all: Msg[]; read: Record<string, string> }
let state: State = { all: [], read: {} }
const refresh = () => {
  const added = load<Msg[]>(KEY, [])
  state = {
    all: [...seeded, ...added].sort((a, b) => a.at.localeCompare(b.at)),
    // the clinic has already answered Nasrin and Moriom; the others are waiting
    read: load<Record<string, string>>(READ_KEY, { 't-nasrin': new Date(born).toISOString(), 't-moriom': new Date(born).toISOString() }),
  }
  listeners.forEach((l) => l())
}
if (typeof window !== 'undefined') {
  refresh()
  window.addEventListener('storage', (e) => {
    if (e.key === KEY || e.key === READ_KEY) refresh()
  })
}

export function send(m: Omit<Msg, 'id' | 'at'>) {
  const added = load<Msg[]>(KEY, [])
  const demoEvent = added.reduce((max, message) => Math.max(max, message.demoEvent ?? 0), Date.now() - 1) + 1
  added.push({ ...m, id: crypto.randomUUID(), demoEvent, at: new Date().toISOString() })
  try {
    localStorage.setItem(KEY, JSON.stringify(added))
  } catch {
    // Preserve an intelligible transcript when there is no room for the recording.
    if (!m.audio || !m.transcript) throw new Error('Unable to save message')
    added[added.length - 1].audio = undefined
    localStorage.setItem(KEY, JSON.stringify(added))
  }
  refresh()
}

export function markRead(thread: string) {
  const read = { ...state.read, [thread]: new Date().toISOString() }
  localStorage.setItem(READ_KEY, JSON.stringify(read))
  refresh()
}

export function useMessages() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

export const unread = (s: State, thread: string) =>
  s.all.filter((m) => m.thread === thread && m.from === 'mother' && m.at > (s.read[thread] ?? '')).length

export const textOf = (t: Text | undefined, lang: 'bn' | 'en') => (t === undefined ? '' : typeof t === 'string' ? t : t[lang])

// what she actually said, in her words: the Bangla text, or a voice note's transcript
export const saidOf = (m: Msg) => (m.kind === 'voice' ? (m.speechReview ? '' : m.transcript ?? '') : textOf(m.text, 'bn'))
