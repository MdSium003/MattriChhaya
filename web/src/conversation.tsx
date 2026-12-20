import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { send, textOf, type Msg } from './messages'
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
  mine: Msg['from']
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
  }, [count, msgs[0]?.thread])

  return (
    <div className="cv-list" ref={box} role="log" aria-live="polite">
      {msgs.map((m, i) => {
        const newDay = i === 0 || dayKey(msgs[i - 1].at) !== dayKey(m.at)
        const side = m.from === mine ? 'mine' : 'theirs'
        return (
          <Fragment key={m.id}>
            {newDay && <p className="cv-day">{dayLabel(m.at, lang, labels)}</p>}
            <div className={`cv-msg ${side}`}>
              <div className="cv-bubble">
                {m.kind === 'voice' ? (
                  <>
                    <VoiceNote id={m.id} secs={m.secs ?? 10} audio={m.audio} lang={lang} label={labels.play} />
                    {m.transcript && <p className="cv-transcript">“{m.transcript}”</p>}
                  </>
                ) : (
                  <p>{textOf(m.text, lang)}</p>
                )}
              </div>
              {note?.(m)}
              <time className="cv-time" dateTime={m.at}>{timeOf(m.at, lang)}</time>
            </div>
          </Fragment>
        )
      })}
    </div>
  )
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
  thread,
  from,
  lang,
  labels,
  onSent,
}: {
  thread: string
  from: Msg['from']
  lang: Lang
  labels: ConvLabels
  onSent?: (m: Omit<Msg, 'id' | 'at'>) => void
}) {
  const [text, setText] = useState('')
  const r = useRecorder(60)
  const words = useRef<Transcriber | null>(null)

  const post = (m: Omit<Msg, 'id' | 'at'>) => {
    send(m)
    onSent?.(m)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    post({ thread, from, kind: 'text', text: t })
    setText('')
  }
  // a mother's voice note is also written down in Bangla, so the clinic can read it and check it
  const record = () => {
    r.start()
    if (from === 'mother') words.current = startTranscriber('bn-BD')
  }
  const cancel = () => {
    words.current?.cancel()
    words.current = null
    r.cancel()
  }
  const finish = async () => {
    const [take, transcript] = await Promise.all([r.stop(), words.current?.stop() ?? Promise.resolve('')])
    words.current = null
    if (take && take.secs >= 0.6)
      post({ thread, from, kind: 'voice', secs: Math.round(take.secs), audio: take.audio, transcript: transcript || undefined })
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
        <button type="button" className="cv-send" onClick={finish} aria-label={labels.send} title={labels.send}>
          <Ico d={SEND} />
        </button>
      </div>
    )
  }

  return (
    <form className="cv-compose" onSubmit={submit}>
      <button type="button" className="cv-icon" onClick={record} aria-label={labels.record} title={labels.record}>
        <Ico d={MIC} />
      </button>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={labels.placeholder} aria-label={labels.placeholder} />
      <button type="submit" className="cv-send" disabled={!text.trim()} aria-label={labels.send} title={labels.send}>
        <Ico d={SEND} />
      </button>
    </form>
  )
}
