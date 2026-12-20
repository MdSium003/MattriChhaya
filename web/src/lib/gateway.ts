import { SYMPTOMS, type Patient } from '../clinic/model'

/* ------------------------------------------------------------------ *
 *  The SMS and voice gateway.
 *
 *  Until a licensed provider is connected (clinic_settings.gateway_mode
 *  = 'live'), this stand-in plays the provider's part: it "places" the
 *  weekly IVR call and reports what the keypad answers would have been.
 *  Every message and call is still written to the outbox, marked
 *  'simulated', so the clinic can see exactly what would have gone out.
 *
 *  A real provider replaces `placeWeeklyCall` with a request to its API
 *  and a webhook that writes the same check-in.
 * ------------------------------------------------------------------ */

export type CallResult = { outcome: 'answered' | 'no_answer'; symptoms: string[] }

const QUIET = SYMPTOMS.filter((s) => s !== 'fits' && s !== 'bleeding')

export async function placeWeeklyCall(p: Patient): Promise<CallResult> {
  await new Promise((r) => setTimeout(r, 120 + Math.random() * 180))
  // she answers about as often as her record says she does
  if (Math.random() < Math.min(0.85, p.dropout_risk)) return { outcome: 'no_answer', symptoms: [] }
  const r = Math.random()
  const symptoms = r < 0.03 ? ['headache', 'blurred_vision'] : r < 0.12 ? [QUIET[Math.floor(Math.random() * QUIET.length)]] : []
  return { outcome: 'answered', symptoms }
}

export const callScript = (week: number) =>
  `সাপ্তাহিক কল · সপ্তাহ ${week}: ১২টি বিপদ সংকেতের প্রশ্ন, উত্তর কি-প্যাডে`
