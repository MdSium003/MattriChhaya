import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { extractSigns, localAI, transcribeBangla } from './lib/ai'
import { saidOf, type Draft, type Msg } from './messages'
import { groundModelSigns } from './triage/bangla'
import { startTranscriber, type Transcriber } from './triage/speech'
import { useRecorder, VoiceNote, clock } from './voice'

/* One conversation and its composer, shared by the mother's page and the
   clinic's inbox. Each side sets the cv-* colours for its own theme. */

type Lang = 'bn' | 'en'
const locale = (lang: Lang) => (lang === 'bn' ? 'bn-BD' : 'en-GB')

export type ConvLabels = {
  today: string
  yesterday: string
  play: string
  placeholder: string
  send: string
  record: string
  recording: string
  cancel: string
}

const dayKey = (iso: string) => new Date(iso).toDateString()
function dayLabel(iso: string, lang: Lang, l: ConvLabels) {
  const d = new Date(iso)
  const now = new Date()
  const y = new Date(now)
  y.setDate(now.getDate() - 1)
  if (d.toDateString() === now.toDateString()) return l.today
  if (d.toDateString() === y.toDateString()) return l.yesterday
  return d.toLocaleDateString(locale(lang), { day: 'numeric', month: 'long' })
}
// Bangla says the part of the day, not AM or PM: সকাল ১০টা, রাত ৮:৪০
const BN = '০১২৩৪৫৬৭৮৯'
export function timeOf(at: string | Date, lang: Lang) {
  const d = new Date(at)
  if (lang === 'en') return d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })
  const h = d.getHours()
  const part = h < 4 ? 'রাত' : h < 6 ? 'ভোর' : h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 18 ? 'বিকাল' : h < 20 ? 'সন্ধ্যা' : 'রাত'
  const m = d.getMinutes()
  const t = (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : 'টা')
  return part + ' ' + t.replace(/\d/g, (x) => BN[+x])
}

export function Conversation({
  msgs,
  mine,
  lang,
  labels,
  note,
}: {
  msgs: Msg[]
  mine: Msg['sender']
  lang: Lang
  labels: ConvLabels
  // something to show under a message, such as the clinic's danger-sign check
  note?: (m: Msg) => ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  const count = msgs.length
  // keep the newest message in view, inside the list only
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: first.current ? 'auto' : 'smooth' })
    first.current = false
  }, [count, msgs[0]?.patient_id])

  return (
    <div className="cv-list" ref={box} role="log" aria-live="polite">
      {msgs.map((m, i) => {
        const newDay = i === 0 || dayKey(msgs[i - 1].created_at) !== dayKey(m.created_at)
        const side = m.sender === mine ? 'mine' : 'theirs'
        return (
          <Fragment key={m.id}>
            {newDay && <p className="cv-day">{dayLabel(m.created_at, lang, labels)}</p>}
            <div className={`cv-msg ${side}`}>
              <div className="cv-bubble">
                {m.kind === 'voice' ? (
                  <>
                    <VoiceNote id={m.id} secs={m.secs ?? 10} audio={m.audio ?? undefined} lang={lang} label={labels.play} />
                    {m.transcript && <p className="cv-transcript">“{m.transcript}”</p>}
                    {m.speech_model && <p className="cv-transcript cv-model">{m.speech_model.split('/').at(-1)}</p>}
                    {m.speech_review && <p className="cv-transcript">{lang === 'bn' ? 'মানুষের পর্যালোচনা দরকার' : 'Needs manual review'}</p>}
                  </>
                ) : (
                  <p>{m.body}</p>
                )}
              </div>
              {note?.(m)}
              <time className="cv-time" dateTime={m.created_at}>{timeOf(m.created_at, lang)}</time>
            </div>
          </Fragment>
        )
      })}
    </div>
  )
}

const AUDIO_TYPES: Record<string, string> = {
  ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac',
  wav: 'audio/wav', webm: 'audio/webm', amr: 'audio/amr', '3gp': 'audio/3gpp',
}
const MIC = 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM19 11a7 7 0 0 1-14 0M12 18v3'
const SEND = 'M5 12h13M12 5l7 7-7 7'
const X = 'M6 6l12 12M18 6 6 18'
const Ico = ({ d }: { d: string }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)

export function Composer({
  from,
  lang,
  labels,
  onSend,
}: {
  from: Msg['sender']
  lang: Lang
  labels: ConvLabels
  onSend: (draft: Draft) => Promise<void>
}) {
  const [text, setText] = useState('')
  const r = useRecorder(localAI ? 29 : 60)
  const words = useRef<Transcriber | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => () => words.current?.cancel(), [])

  const saveError = lang === 'bn' ? 'বার্তা পাঠানো যায়নি। আবার চেষ্টা করুন।' : 'The message could not be sent. Try again.'

  const post = async (d: Draft) => {
    try {
      await onSend(d)
    } catch {
      setError(saveError)
      return false
    }
    setError('')
    return true
  }
  // the language model's candidates travel with her message, for the clinic to check
  const modelCandidates = async (d: Draft) => {
    const report = saidOf({ kind: d.kind, body: d.body ?? null, transcript: d.transcript ?? null, speech_review: !!d.speech_review })
    if (from !== 'mother' || !report) return
    try {
      const result = await extractSigns(report, AbortSignal.timeout(17000))
      if (result.status === 'ok') d.model_signs = groundModelSigns(report, result.signs)
    } catch {
      // The phrase reader still checks the report.
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t || busy) return
    const d: Draft = { kind: 'text', body: t }
    setBusy(true)
    await modelCandidates(d)
    if (await post(d)) setText('')
    setBusy(false)
  }
  // a mother's voice note is also written down in Bangla, so the clinic can read it and check it
  const record = async () => {
    setBusy(true)
    setError('')
    const started = await r.start()
    if (started && from === 'mother' && !localAI) words.current = startTranscriber('bn-BD')
    if (!started) setError(lang === 'bn' ? 'মাইক্রোফোন চালু করা যায়নি।' : 'The microphone could not be started.')
    setBusy(false)
  }
  const cancel = () => {
    words.current?.cancel()
    words.current = null
    r.cancel()
  }
  const sendAudio = async (audio: string, secs?: number, heard?: string) => {
    const d: Draft = { kind: 'voice', audio, secs: secs ?? null }
    // a mother's voice note is written down in Bangla, so the clinic can read it and check it
    if (from === 'mother') {
      const signal = AbortSignal.timeout(180000)
      try {
        const blob = await (await fetch(audio, { signal })).blob()
        const speech = await transcribeBangla(blob, signal, heard)
        d.transcript = speech.transcript || null
        d.speech_model = speech.model
        d.speech_review = speech.status === 'review'
      } catch {
        d.speech_review = true
      }
    }
    await modelCandidates(d)
    await post(d)
  }

  const fileInput = useRef<HTMLInputElement>(null)
  const upload = (picked?: File) => {
    let file = picked
    if (!file || busy) return
    const invalid = lang === 'bn' ? '৩ MiB-এর মধ্যে একটি অডিও ফাইল দিন।' : 'Choose an audio file up to 3 MiB.'
    // some phones and file managers report a voice note as application/octet-stream; go by its extension then
    const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
    const type = file.type.startsWith('audio/') ? file.type : AUDIO_TYPES[ext]
    if (!type || file.size > 3 * 1024 * 1024) {
      setError(invalid)
      return
    }
    file = new File([file], file.name, { type })
    setBusy(true)
    setError('')
    const reader = new FileReader()
    reader.onerror = () => { setError(invalid); setBusy(false) }
    reader.onload = async () => {
      await sendAudio(String(reader.result))
      setBusy(false)
    }
    reader.readAsDataURL(file)
  }

  const finish = async () => {
    if (busy) return
    setBusy(true)
    const [take, transcript] = await Promise.all([r.stop(), words.current?.stop() ?? Promise.resolve('')])
    words.current = null
    if (take?.audio && take.secs >= 0.6) {
      await sendAudio(take.audio, Math.round(take.secs), transcript || undefined)
    }
    setBusy(false)
  }

  if (r.rec) {
    return (
      <div className="cv-compose is-rec">
        <button type="button" className="cv-icon" onClick={cancel} aria-label={labels.cancel} title={labels.cancel}>
          <Ico d={X} />
        </button>
        <span className="cv-rec" aria-live="off">
          <span className="cv-rec-dot" aria-hidden="true" />
          <span className="cv-sr">{labels.recording}</span>
          <span className="cv-rec-time">{clock(r.secs, lang)}</span>
          <span className="cv-levels" aria-hidden="true">
            {r.levels.map((v, i) => (
              <i key={i} style={{ transform: `scaleY(${v})` }} />
            ))}
          </span>
        </span>
        <button type="button" className="cv-send" onClick={finish} disabled={busy} aria-label={labels.send} title={labels.send}>
          <Ico d={SEND} />
        </button>
      </div>
    )
  }

  return (
    <>
    {error && <p className="cv-error" role="alert">{error}</p>}
    {busy && from === 'mother' && <p className="cv-status" role="status">{lang === 'bn' ? 'পাঠানো হচ্ছে…' : 'Sending…'}</p>}
    <form className="cv-compose" onSubmit={submit}>
      <button type="button" className="cv-icon" onClick={record} disabled={busy} aria-label={labels.record} title={labels.record}>
        <Ico d={MIC} />
      </button>
      <input maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder={labels.placeholder} aria-label={labels.placeholder} />
      <button type="submit" className="cv-send" disabled={busy || !text.trim()} aria-label={labels.send} title={labels.send}>
        <Ico d={SEND} />
      </button>
    </form>
    {localAI && from === 'mother' && (
      <>
        <input ref={fileInput} type="file" accept="audio/*,.ogg,.opus,.oga,.m4a,.amr,.3gp" hidden onChange={(event) => {
          upload(event.currentTarget.files?.[0])
          event.currentTarget.value = ''
        }} />
        <button type="button" className="pt-link" disabled={busy} onClick={() => fileInput.current?.click()}>
          {lang === 'bn' ? 'নমুনা অডিও আপলোড' : 'Upload demo audio'}
        </button>
      </>
    )}
    </>
  )
}
