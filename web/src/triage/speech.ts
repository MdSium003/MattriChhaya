/* ------------------------------------------------------------------ *
 *  Bangla speech to text for voice notes, with the browser's own speech
 *  recognition (Chrome and Edge send the audio to their speech service;
 *  Safari and Firefox mostly have none). It runs alongside the recorder:
 *  the mother still sends her voice, and the clinic also gets the words,
 *  which the danger-sign reader can then check. Where recognition is not
 *  available it quietly returns nothing and the voice note goes as before.
 * ------------------------------------------------------------------ */

type Result = { isFinal: boolean; 0: { transcript: string } }
type RecognitionEvent = { resultIndex: number; results: ArrayLike<Result> }
type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: RecognitionEvent) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type RecognitionCtor = new () => Recognition

const Ctor: RecognitionCtor | undefined =
  typeof window === 'undefined'
    ? undefined
    : ((window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition)

export const canTranscribe = !!Ctor

export type Transcriber = { stop: () => Promise<string>; cancel: () => void }

export function startTranscriber(lang = 'bn-BD'): Transcriber | null {
  if (!Ctor) return null
  const r = new Ctor()
  r.lang = lang
  r.continuous = true
  r.interimResults = false
  const parts: string[] = []
  let ended = false
  let onEnd: (() => void) | null = null
  r.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) parts.push(e.results[i][0].transcript.trim())
  }
  r.onerror = () => {}
  r.onend = () => {
    ended = true
    onEnd?.()
  }
  try {
    r.start()
  } catch {
    return null
  }
  return {
    // the last words arrive a moment after stop(), so wait for the end (at most 2.5 s)
    stop: () =>
      new Promise<string>((resolve) => {
        const finish = () => resolve(parts.join(' ').trim())
        if (ended) return finish()
        const timer = setTimeout(finish, 2500)
        onEnd = () => {
          clearTimeout(timer)
          finish()
        }
        try {
          r.stop()
        } catch {
          finish()
        }
      }),
    cancel: () => {
      try {
        r.abort()
      } catch {
        // already stopped
      }
    },
  }
}
