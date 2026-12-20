import { findSigns } from '../triage/bangla'

/* ------------------------------------------------------------------ *
 *  The AI service: Bangla speech to text, danger-sign candidates and
 *  an explained risk score.
 *
 *  With VITE_LOCAL_AI=1 these calls go to the local inference service
 *  in ai/ (Whisper-BN, Qwen locked to 12 codes, XGBoost with TreeSHAP).
 *  Without it they go to a stand-in that answers in the same shapes,
 *  after a realistic pause, so every screen works before that server is
 *  running. The stand-in names itself in `model`, and the screens show
 *  that name, so its output is never mistaken for a trained model's.
 * ------------------------------------------------------------------ */

export const localAI = import.meta.env.VITE_LOCAL_AI === '1'

type Speech = { status: 'ok' | 'review'; transcript: string; model: string }
type Vitals = { age: number; systolic: number; diastolic: number }
export type Risk = {
  probability: number
  baseline: number
  contributions: Record<keyof Vitals, number>
  model: string
}
type Signs = { status: 'ok' | 'unavailable'; signs: { code: string; evidence: string }[] }

async function post<T>(path: string, body: Blob | string, type: string, signal: AbortSignal): Promise<T> {
  const response = await fetch('/api/ai/' + path, {
    method: 'POST',
    headers: { 'Content-Type': type, 'X-Mattri-Demo': '1' },
    body,
    signal,
  })
  if (!response.ok) throw new Error('Local inference unavailable')
  return response.json() as Promise<T>
}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason) }, { once: true })
  })

/* ---------- the stand-in server ---------- */

const mock = {
  // it cannot listen; it passes on what the browser's own recogniser heard
  async transcribe(heard: string | undefined, signal: AbortSignal): Promise<Speech> {
    await pause(900, signal)
    const text = heard?.trim() ?? ''
    return { status: text ? 'ok' : 'review', transcript: text, model: 'mock-asr (browser speech)' }
  },
  // the phrase reader, standing in for the language model's candidates
  async extract(text: string, signal: AbortSignal): Promise<Signs> {
    await pause(400, signal)
    return { status: 'ok', signs: findSigns(text).map(({ code, evidence }) => ({ code, evidence })) }
  },
  // a fixed logistic curve shaped like the trained model, with additive parts
  async risk(v: Vitals, signal: AbortSignal): Promise<Risk> {
    await pause(500, signal)
    const contributions = {
      age: v.age >= 35 ? 0.35 + (v.age - 35) * 0.04 : v.age < 18 ? 0.2 : -0.15,
      systolic: (v.systolic - 120) * 0.045,
      diastolic: (v.diastolic - 80) * 0.05,
    }
    const baseline = -1.4
    const margin = baseline + contributions.age + contributions.systolic + contributions.diastolic
    return { probability: 1 / (1 + Math.exp(-margin)), baseline, contributions, model: 'mock-risk' }
  },
}

export function transcribeBangla(audio: Blob, signal: AbortSignal, heard?: string) {
  return localAI ? post<Speech>('transcribe', audio, audio.type || 'audio/wav', signal) : mock.transcribe(heard, signal)
}

export function explainRisk(vitals: Vitals, signal: AbortSignal) {
  return localAI ? post<Risk>('risk', JSON.stringify(vitals), 'application/json', signal) : mock.risk(vitals, signal)
}

export function extractSigns(text: string, signal: AbortSignal) {
  return localAI ? post<Signs>('extract', JSON.stringify({ text }), 'application/json', signal) : mock.extract(text, signal)
}

export const isMockModel = (model: string) => model.startsWith('mock')
