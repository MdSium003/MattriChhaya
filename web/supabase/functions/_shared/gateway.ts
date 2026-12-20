/* ------------------------------------------------------------------ *
 *  The contract between MattriChhaya and an SMS/voice provider.
 *
 *  Whatever the provider sends, its adapter turns it into these events
 *  and POSTs them to the gateway-webhook function. Nothing here depends
 *  on Deno or on a provider, so the app's tests can check it too.
 * ------------------------------------------------------------------ */

export type GatewayEvent =
  // what happened to a message or call the dispatcher handed over
  | { type: 'delivery'; outbox_id?: number; provider_ref?: string; status: 'sent' | 'delivered' | 'failed'; error?: string; at?: string }
  // she gave a missed call to the clinic's number
  | { type: 'missed_call'; from: string; at?: string }
  // the IVR's answers, question code → pressed 1 (yes) or 2 (no)
  | { type: 'keypad'; outbox_id: number; answers: Record<string, 1 | 2> }
  // the call rang out, or she hung up before the first question
  | { type: 'no_answer'; outbox_id: number }
  // a text to the clinic's number, from her or from her family
  | { type: 'sms_in'; from: string; text: string; at?: string }
  // a voice message she left on the call, as a URL the function can fetch
  | { type: 'recording'; from: string; audio_url: string; secs?: number; outbox_id?: number }

// the twelve questions of the weekly call, asked in this order
export const QUESTIONS: { code: string; bn: string }[] = [
  { code: 'bleeding', bn: 'রক্তপাত হচ্ছে?' },
  { code: 'fits', bn: 'খিঁচুনি হয়েছে, বা অজ্ঞান হয়েছিলেন?' },
  { code: 'headache', bn: 'খুব মাথাব্যথা করছে?' },
  { code: 'blurred_vision', bn: 'চোখে ঝাপসা দেখছেন?' },
  { code: 'epigastric_pain', bn: 'বুকের নিচে, পেটের উপরের দিকে ব্যথা?' },
  { code: 'swelling', bn: 'মুখ, হাত বা পা হঠাৎ ফুলেছে?' },
  { code: 'water_breaking', bn: 'পানি ভেঙেছে?' },
  { code: 'less_movement', bn: 'বাচ্চা আগের চেয়ে কম নড়ছে?' },
  { code: 'fever', bn: 'জ্বর আছে?' },
  { code: 'breathless', bn: 'শ্বাস নিতে কষ্ট হচ্ছে?' },
  { code: 'vomiting', bn: 'খুব বেশি বমি হচ্ছে?' },
  { code: 'belly_pain', bn: 'পেটে ব্যথা?' },
]
export const RECORD_PROMPT = 'বিপ শব্দের পরে অন্য কোনো লক্ষণ থাকলে বলুন।'
export const KEYS = 'হ্যাঁ হলে ১, না হলে ২ চাপুন।'

export type CallScript = {
  outbox_id: number
  greeting: string
  questions: { code: string; prompt: string }[]
  // after the questions: "say anything else after the tone"
  record_after: boolean
  record_prompt: string
}

export function callScript(outboxId: number, clinicName: string, motherName: string): CallScript {
  return {
    outbox_id: outboxId,
    greeting: `আসসালামু আলাইকুম ${motherName}। ${clinicName} থেকে আপনার সাপ্তাহিক খোঁজ নিচ্ছি।`,
    questions: QUESTIONS.map((q) => ({ code: q.code, prompt: `${q.bn} ${KEYS}` })),
    record_after: true,
    record_prompt: RECORD_PROMPT,
  }
}

// the signs she said yes to; an unknown question code is ignored
export const answersToSymptoms = (answers: Record<string, 1 | 2>) =>
  QUESTIONS.filter((q) => answers[q.code] === 1).map((q) => q.code)

// a Bangladeshi mobile number as the app stores it: 01XXXXXXXXX
export function bdPhone(raw: string): string | null {
  const digits = raw.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/\D/g, '').replace(/^88/, '')
  return /^01[3-9]\d{8}$/.test(digits) ? digits : null
}

// the forms a stored number may take
export const phoneVariants = (p: string) => [p, '88' + p, '+88' + p]

export function equalSecret(a: string, b: string) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

export function isGatewayEvent(input: unknown): input is GatewayEvent {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  const e = input as Record<string, unknown>
  const text = (value: unknown, size: number) => typeof value === 'string' && value.trim().length > 0 && value.length <= size
  const id = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0
  const at = e.at === undefined || (typeof e.at === 'string' && Number.isFinite(Date.parse(e.at)))
  if (!at) return false
  switch (e.type) {
    case 'delivery':
      return (id(e.outbox_id) || text(e.provider_ref, 200))
        && ['sent', 'delivered', 'failed'].some((status) => e.status === status)
        && (e.error === undefined || text(e.error, 500))
    case 'missed_call': return text(e.from, 40)
    case 'no_answer': return id(e.outbox_id)
    case 'sms_in': return text(e.from, 40) && text(e.text, 2000)
    case 'recording':
      return text(e.from, 40) && text(e.audio_url, 4000)
        && (e.outbox_id === undefined || id(e.outbox_id))
        && (e.secs === undefined || (typeof e.secs === 'number' && Number.isInteger(e.secs) && e.secs >= 0 && e.secs <= 30))
    case 'keypad':
      return id(e.outbox_id) && !!e.answers && typeof e.answers === 'object' && !Array.isArray(e.answers)
        && Object.entries(e.answers).length <= QUESTIONS.length
        && Object.entries(e.answers).every(([code, value]) =>
          QUESTIONS.some((q) => q.code === code) && (value === 1 || value === 2))
    default: return false
  }
}
