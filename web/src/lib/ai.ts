export const localAI = import.meta.env.VITE_LOCAL_AI === '1'

type Speech = { status: 'ok' | 'review'; transcript: string; model: string }
type Vitals = { age: number; systolic: number; diastolic: number }
type Risk = {
  probability: number
  baseline: number
  contributions: Record<keyof Vitals, number>
  model: string
}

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

export function transcribeBangla(audio: Blob, signal: AbortSignal) {
  return post<Speech>('transcribe', audio, audio.type || 'audio/wav', signal)
}

export function explainRisk(vitals: Vitals, signal: AbortSignal) {
  return post<Risk>('risk', JSON.stringify(vitals), 'application/json', signal)
}

export function extractSigns(text: string, signal: AbortSignal) {
  return post<{ status: 'ok' | 'unavailable'; signs: { code: string; evidence: string }[] }>(
    'extract', JSON.stringify({ text }), 'application/json', signal,
  )
}
