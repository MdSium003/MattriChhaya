import { useEffect, useRef, useState } from 'react'

/* Voice notes: recording with the microphone, and the played-back note.
   Used on the mother's page and in the clinic's inbox. */

const BN = '০১২৩৪৫৬৭৮৯'
export const clock = (secs: number, lang: 'bn' | 'en') => {
  const s = `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`
  return lang === 'bn' ? s.replace(/\d/g, (d) => BN[+d]) : s
}

// a note's waveform is fixed by its id, so it looks the same everywhere
export function shape(id: string, n = 36) {
  let h = 2166136261
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return Array.from({ length: n }, (_, i) => {
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995)
    const r = ((h >>> 0) % 1000) / 1000
    const env = Math.sin((Math.PI * (i + 1)) / (n + 1))
    return 0.2 + 0.8 * env * (0.45 + 0.55 * r)
  })
}

export function VoiceNote({ id, secs, audio, lang, label }: { id: string; secs: number; audio?: string; lang: 'bn' | 'en'; label: string }) {
  const [p, setP] = useState(0)
  const [on, setOn] = useState(false)
  const el = useRef<HTMLAudioElement | null>(null)
  const raf = useRef(0)
  const bars = shape(id)

  useEffect(() => () => {
    cancelAnimationFrame(raf.current)
    el.current?.pause()
  }, [])

  const toggle = () => {
    if (on) {
      el.current?.pause()
      cancelAnimationFrame(raf.current)
      setOn(false)
      return
    }
    setOn(true)
    if (audio) {
      el.current ??= new Audio(audio)
      const a = el.current
      if (p >= 1) a.currentTime = 0
      a.play().catch(() => setOn(false))
      a.onended = () => {
        setOn(false)
        setP(1)
      }
      const tick = () => {
        setP(a.duration ? a.currentTime / a.duration : 0)
        if (!a.paused) raf.current = requestAnimationFrame(tick)
      }
      tick()
    } else {
      // a note recorded on another phone: show it playing through
      const from = performance.now() - (p >= 1 ? 0 : p) * secs * 1000
      const tick = (now: number) => {
        const v = Math.min(1, (now - from) / (secs * 1000))
        setP(v)
        if (v < 1) raf.current = requestAnimationFrame(tick)
        else setOn(false)
      }
      raf.current = requestAnimationFrame(tick)
    }
  }

  return (
    <div className="vn">
      <button type="button" className="vn-play" onClick={toggle} aria-label={label}>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          {on ? <path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor" /> : <path d="M8 5.5v13l11-6.5z" fill="currentColor" />}
        </svg>
      </button>
      <span className="vn-wave" aria-hidden="true">
        {bars.map((b, i) => (
          <i key={i} style={{ height: `${b * 100}%` }} className={i / bars.length < p ? 'on' : undefined} />
        ))}
      </span>
      <span className="vn-time">{clock(on || p > 0 ? secs * p : secs, lang)}</span>
    </div>
  )
}

export type Take = { secs: number; audio?: string }

/* Records from the microphone and shows live levels once access is granted. */
export function useRecorder(max = 60) {
  const [rec, setRec] = useState(false)
  const [secs, setSecs] = useState(0)
  const [levels, setLevels] = useState<number[]>(() => Array(28).fill(0.1))
  const parts = useRef<Blob[]>([])
  const mr = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const ctx = useRef<AudioContext | null>(null)
  const raf = useRef(0)
  const t0 = useRef(0)
  const done = useRef<((t: Take | null) => void) | null>(null)
  const keep = useRef(true)
  const attempt = useRef(0)

  const cleanup = () => {
    attempt.current++
    cancelAnimationFrame(raf.current)
    stream.current?.getTracks().forEach((t) => t.stop())
    ctx.current?.close().catch(() => {})
    stream.current = null
    ctx.current = null
    mr.current = null
    setRec(false)
  }
  useEffect(() => cleanup, [])

  const start = async () => {
    parts.current = []
    keep.current = true
    setSecs(0)
    const current = ++attempt.current
    let analyser: AnalyserNode | null = null
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (attempt.current !== current) {
        s.getTracks().forEach((track) => track.stop())
        return false
      }
      stream.current = s
      const m = new MediaRecorder(s)
      m.ondataavailable = (e) => e.data.size && parts.current.push(e.data)
      m.onstop = () => {
        const secs = Math.min(max, (performance.now() - t0.current) / 1000)
        if (!keep.current) return done.current?.(null)
        const blob = new Blob(parts.current, { type: m.mimeType })
        const r = new FileReader()
        r.onload = () => done.current?.({ secs, audio: String(r.result) })
        r.onerror = () => done.current?.(null)
        r.readAsDataURL(blob)
      }
      m.start()
      mr.current = m
      const c = new AudioContext()
      ctx.current = c
      analyser = c.createAnalyser()
      analyser.fftSize = 256
      c.createMediaStreamSource(s).connect(analyser)
    } catch {
      cleanup()
      return false
    }
    t0.current = performance.now()
    setRec(true)
    const buf = new Uint8Array(128)
    let last = 0
    const tick = (now: number) => {
      const s = (now - t0.current) / 1000
      setSecs(s)
      if (now - last > 90) {
        last = now
        let v: number
        if (analyser) {
          analyser.getByteTimeDomainData(buf)
          let peak = 0
          for (const x of buf) peak = Math.max(peak, Math.abs(x - 128))
          v = Math.min(1, peak / 50)
        } else {
          v = 0.25 + 0.6 * Math.abs(Math.sin(s * 5.3) * Math.sin(s * 1.7))
        }
        setLevels((l) => [...l.slice(1), Math.max(0.08, v)])
      }
      if (s >= max) {
        if (mr.current?.state === 'recording') mr.current.pause()
        return setSecs(max)
      }
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return true
  }

  const finish = (save: boolean) =>
    new Promise<Take | null>((resolve) => {
      keep.current = save
      if (mr.current && mr.current.state !== 'inactive') {
        done.current = (t) => {
          cleanup()
          resolve(t)
        }
        mr.current.stop()
      } else {
        cleanup()
        resolve(null)
      }
    })

  const stop = () => finish(true)
  const cancel = () => finish(false)

  return { rec, secs, levels, start, stop, cancel }
}
