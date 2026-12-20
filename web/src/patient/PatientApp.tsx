import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router'
import { useLang } from '../i18n'
import { ME, saidOf, THREADS, useMessages, type Msg } from '../messages'
import { readMessage } from '../triage/bangla'
import { Composer, Conversation, timeOf } from '../conversation'
import { patientCopy } from './copy'
import './patient.css'

// The sample mother’s portal uses fictional data and browser-only messages.

const KEY = 'mattrichaya-mother'
const BN = '০১২৩৪৫৬৭৮৯'
type Lang = 'bn' | 'en'
const dg = (lang: Lang, v: string | number) => (lang === 'bn' ? String(v).replace(/\d/g, (d) => BN[+d]) : String(v))
const loc = (lang: Lang) => (lang === 'bn' ? 'bn-BD' : 'en-GB')
const useCopy = () => {
  const { lang, toggle, t } = useLang()
  return { lang, toggle, switchTo: t.nav.switchTo, p: patientCopy[lang] }
}

// Shahana: week 32 and a few days, her readings across the pregnancy
const me = THREADS.find((t) => t.id === ME)!
const DAY = 86_400_000
const LMP = Date.now() - (32 * 7 + 3) * DAY
const DUE = new Date(LMP + 280 * DAY)
const WEEK = 32
const READINGS = [
  { w: 12, s: 116, d: 74 },
  { w: 16, s: 118, d: 76 },
  { w: 20, s: 122, d: 78 },
  { w: 24, s: 126, d: 82 },
  { w: 28, s: 132, d: 86 },
  { w: 30, s: 138, d: 90 },
  { w: 32, s: 148, d: 96 },
]

function Brand() {
  return (
    <Link className="pt-brand" to="/">
      মাতৃছায়া
    </Link>
  )
}

function SignIn() {
  const { lang, toggle, switchTo, p } = useCopy()
  const nav = useNavigate()
  const submit = () => {
    sessionStorage.setItem(KEY, 'demo')
    nav('/patient', { replace: true })
  }
  return (
    <div className="pt pt-signin">
      <header className="pt-top">
        <Brand />
        <button type="button" className="pt-chip" onClick={toggle}>{switchTo}</button>
      </header>
      <main className="pt-signin-main">
        <div className="pt-signin-form">
          <Stitches n={9} />
          <h1>{lang === 'bn' ? 'মায়ের ডেমো' : 'Mother portal demo'}</h1>
          <p className="pt-lede">{lang === 'bn' ? 'নমুনা তথ্য ব্যবহার করুন। আসল রোগীর তথ্য দেবেন না।' : 'Use sample information. Please keep real patient information out of the demo.'}</p>
          <button type="button" onClick={submit} className="pt-btn pt-btn-primary pt-btn-block">{lang === 'bn' ? 'ডেমো খুলুন' : 'Open demo'}</button>
          <p className="pt-muted pt-small">
            {p.login.staff} <Link to="/clinic/login">{p.login.staffLink}</Link>
          </p>
        </div>
      </main>
    </div>
  )
}

// the signature: a short run of kantha stitches
function Stitches({ n }: { n: number }) {
  return (
    <svg className="pt-stitches" width={n * 14} height="8" viewBox={`0 0 ${n * 14} 8`} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <path key={i} d={`M${i * 14 + 1} 4h8`} />
      ))}
    </svg>
  )
}

/* The moment: her pregnancy as one run of kantha stitches, week 1 to 40.
   Weeks behind her are sewn in rose, the rest wait in grey, and a knot
   marks where she is. Built in HTML so it stays crisp at any width. */
function Journey() {
  const { lang, p } = useCopy()
  const tri = [
    [0, 13],
    [13, 27],
    [27, 40],
  ]
  return (
    <section className="pt-journey" aria-labelledby="pt-journey-title">
      <h2 id="pt-journey-title" className="pt-sr">{p.journey}</h2>
      <div className="pt-week">
        <span className="pt-week-n">{dg(lang, WEEK)}</span>
        <p className="pt-week-text">
          <strong>{p.weeksIn}</strong>
          <span>{p.of40(dg(lang, 40 - WEEK))}</span>
          <span>{p.due(DUE.toLocaleDateString(loc(lang), { day: 'numeric', month: 'long' }))}</span>
        </p>
      </div>
      <div className="pt-thread" role="img" aria-label={`${p.week(dg(lang, WEEK))} / ${dg(lang, 40)}`}>
        {Array.from({ length: 40 }, (_, i) => (
          <i key={i} className={i < WEEK ? 'is-sewn' : undefined} style={{ '--i': i } as CSSProperties} />
        ))}
        <b className="pt-thread-knot" style={{ left: `${(WEEK / 40) * 100}%` }} />
      </div>
      <ol className="pt-tris">
        {p.tri.map((t, i) => {
          const [a, b] = tri[i]
          return (
            <li key={t} style={{ flexGrow: b - a }} className={WEEK >= a && WEEK < b ? 'is-now' : undefined}>
              <span>{t}</span>
              <span className="pt-muted">{p.triWeeks[i]}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

// the one thing she must act on, shown only while her last reading is high
function Urgent() {
  const { lang, p } = useCopy()
  const last = READINGS[READINGS.length - 1]
  if (last.s < 140 && last.d < 90) return null
  return (
    <section className="pt-urgent" role="alert">
      <div>
        <h2>{p.urgent.title}</h2>
        <p>{p.urgent.body(dg(lang, `${last.s}/${last.d}`))}</p>
      </div>
    </section>
  )
}



// width of an element, so the chart draws at real pixels and its text stays readable
function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(480)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

function Pressure() {
  const { lang, p } = useCopy()
  const [box, W] = useWidth()
  const last = READINGS[READINGS.length - 1]
  const H = 200
  const L = 34
  const R = 12
  const T = 12
  const B = 28
  const lo = 60
  const hi = 160
  const x = (w: number) => L + ((w - 12) / 20) * (W - L - R)
  const y = (v: number) => T + ((hi - v) / (hi - lo)) * (H - T - B)
  const path = (k: 's' | 'd') => READINGS.map((r, i) => `${i ? 'L' : 'M'}${x(r.w).toFixed(1)} ${y(r[k]).toFixed(1)}`).join(' ')
  return (
    <section className="pt-section pt-bp" aria-labelledby="pt-bp-title">
      <div className="pt-bp-side">
        <h2 id="pt-bp-title">{p.bp.title}</h2>
        <p className="pt-reading">
          <span className="is-high">{dg(lang, last.s)}</span>
          <span className="pt-reading-slash">/</span>
          <span>{dg(lang, last.d)}</span>
        </p>
        <p className="pt-muted pt-small">{p.bp.when}</p>
        <p className="pt-bp-note">{p.bp.note}</p>
        <p className="pt-legend">
          <span><i className="s" />{p.bp.sys}</span>
          <span><i className="d" />{p.bp.dia}</span>
          <span><i className="z" />{p.bp.above}</span>
        </p>
      </div>
      <div className="pt-bp-chart" ref={box}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={p.bp.title}>
          <rect x={L} y={T} width={W - L - R} height={y(140) - T} className="pt-zone" />
          {[60, 90, 120, 140, 160].map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 140 || v === 90 ? 'pt-limit' : 'pt-grid'} />
              <text x={L - 8} y={y(v) + 4} textAnchor="end" className="pt-axis">{dg(lang, v)}</text>
            </g>
          ))}
          <path d={path('d')} className="pt-bp-line d" />
          <path d={path('s')} className="pt-bp-line s" />
          {READINGS.map((r) => (
            <g key={r.w}>
              <circle cx={x(r.w)} cy={y(r.d)} r="3" className="pt-dot d" />
              <circle cx={x(r.w)} cy={y(r.s)} r={r === last ? 5.5 : 3} className={'pt-dot s' + (r.s >= 140 ? ' is-high' : '')} />
              {r.w % 4 === 0 && (
                <text x={x(r.w)} y={H - 6} textAnchor="middle" className="pt-axis">{dg(lang, r.w)}</text>
              )}
            </g>
          ))}
        </svg>
        <p className="pt-axis-label pt-muted">{p.bp.weekAxis}</p>
      </div>
    </section>
  )
}

function Plans() {
  const { lang, p } = useCopy()
  const next = new Date()
  next.setDate(next.getDate() + ((2 - next.getDay() + 7) % 7 || 7))
  next.setHours(10, 0, 0, 0)
  return (
    <section className="pt-section pt-plans">
      <div>
        <h2>{p.next.title}</h2>
        <p className="pt-plan-big">{next.toLocaleDateString(loc(lang), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <p className="pt-muted">{timeOf(next, lang)}</p>
        <p className="pt-muted">{p.next.with}</p>
      </div>
      <div>
        <h2>{p.next.call}</h2>
        <p className="pt-plan-big">{p.next.callWhen}</p>
      </div>
    </section>
  )
}

function Danger() {
  const { p } = useCopy()
  return (
    <section className="pt-section pt-danger" aria-labelledby="pt-danger-title">
      <h2 id="pt-danger-title">{p.danger.title}</h2>
      <ul>
        {p.danger.items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </section>
  )
}

function Messages() {
  const { lang, p } = useCopy()
  const s = useMessages()
  const mine = s.all.filter((m) => m.thread === ME)
  const labels = { ...p.msgs }
  // if what she just sent reads as a danger sign, tell her what to do now, not after the clinic replies
  const [needsReview, setNeedsReview] = useState(false)
  const [warn, setWarn] = useState<'red' | 'amber' | null>(null)
  const week = THREADS.find((t) => t.id === ME)?.week ?? 0
  const check = (m: Omit<Msg, 'id' | 'at'>) => {
    const level = readMessage(saidOf({ ...m, id: '', at: '' }), week).result?.level ?? null
    if (level) setWarn((current) => current === 'red' ? current : level)
    if (m.kind === 'voice' && (!m.transcript || m.speechReview)) setNeedsReview(true)
  }
  return (
    <aside className="pt-msgs" aria-labelledby="pt-msgs-title">
      <div className="pt-msgs-head">
        <span className="pt-clinic-mark" aria-hidden="true">{p.msgs.clinicName.slice(0, 1)}</span>
        <div>
          <h2 id="pt-msgs-title">{p.msgs.title}</h2>
          <p className="pt-muted pt-small">{p.msgs.sub}</p>
        </div>
      </div>
      <Conversation msgs={mine} mine="mother" lang={lang} labels={labels} />
      {warn && (
        <div className={'pt-warn ' + warn} role="alert">
          <strong>{warn === 'red' ? p.msgs.redTitle : p.msgs.amberTitle}</strong>
          <p>{warn === 'red' ? p.msgs.redBody : p.msgs.amberBody}</p>
          <div className="pt-warn-actions">
            <button type="button" className="pt-btn" onClick={() => setWarn(null)}>
              {p.msgs.dismiss}
            </button>
          </div>
        </div>
      )}
      {needsReview && <p className="pt-muted" role="status">{lang === 'bn' ? 'অডিওর লেখা পাওয়া যায়নি। সম্ভব হলে লক্ষণটি লিখুন।' : 'No transcript was available. Type the symptom if you can.'}</p>}
      <Composer thread={ME} from="mother" lang={lang} labels={labels} onSent={check} />
    </aside>
  )
}

function Portal() {
  const { lang, toggle, switchTo, p } = useCopy()
  const nav = useNavigate()
  const out = () => {
    sessionStorage.removeItem(KEY)
    nav('/patient/login', { replace: true })
  }
  const name = lang === 'bn' ? me.name_bn : me.name_en
  return (
    <div className="pt pt-portal">
      <header className="pt-top">
        <Brand />
        <div className="pt-top-end">
          <span className="pt-muted pt-hide-sm">{p.clinic}</span>
          <button type="button" className="pt-chip" onClick={toggle}>{switchTo}</button>
          <button type="button" className="pt-link" onClick={out}>{p.signOut}</button>
        </div>
      </header>
      <p className="pt-muted pt-small" role="note">{lang === 'bn' ? 'ডেমো · বার্তা এই ব্রাউজারেই থাকে।' : 'Demo · Messages stay in this browser.'}</p>
      <div className="pt-body">
        <main className="pt-main">
          <h1>{name}</h1>
          <Journey />
          <Urgent />
          <Pressure />
          <Plans />
          <Danger />
        </main>
        <Messages />
      </div>
    </div>
  )
}

// read on every visit, so signing in or out takes effect at once
function Guard() {
  return sessionStorage.getItem(KEY) ? <Portal /> : <Navigate to="/patient/login" replace />
}

export default function PatientApp() {
  const { lang } = useLang()
  useEffect(() => {
    document.title = patientCopy[lang].title
  }, [lang])
  return (
    <Routes>
      <Route path="login" element={<SignIn />} />
      <Route path="*" element={<Guard />} />
    </Routes>
  )
}
