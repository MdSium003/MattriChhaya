import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router'
import { useLang } from '../i18n'
import { ME, saidOf, THREADS, useMessages, type Msg } from '../messages'
import { readMessage } from '../triage/bangla'
import { Composer, Conversation, timeOf } from '../conversation'
import { patientCopy } from './copy'
import './patient.css'

/* ------------------------------------------------------------------ *
 *  The mother's side: sign in with her number, see where she is in the
 *  pregnancy and her blood pressure, and talk to the clinic by text or
 *  voice. Any number signs in for now.
 * ------------------------------------------------------------------ */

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
  const [phone, setPhone] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    localStorage.setItem(KEY, phone.trim() || me.phone)
    nav('/patient', { replace: true })
  }
  return (
    <div className="pt pt-signin">
      <header className="pt-top">
        <Brand />
        <button type="button" className="pt-chip" onClick={toggle}>{switchTo}</button>
      </header>
      <main className="pt-signin-main">
        <form className="pt-signin-form" onSubmit={submit}>
          <Stitches n={9} />
          <h1>{p.login.title}</h1>
          <p className="pt-lede">{p.login.sub}</p>
          <label className="pt-field">
            <span>{p.login.phone}</span>
            <input
              inputMode="tel"
              autoComplete="tel"
              placeholder={dg(lang, '01712 345678')}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <button type="submit" className="pt-btn pt-btn-primary pt-btn-block">{p.login.submit}</button>
          <p className="pt-muted pt-small">
            {p.login.staff} <Link to="/clinic/login">{p.login.staffLink}</Link>
          </p>
        </form>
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
      <a className="pt-btn pt-btn-danger" href="tel:+8801700000000">
        <PhoneIcon />
        {p.urgent.call}
      </a>
    </section>
  )
}

function PhoneIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" />
    </svg>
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
      <div className="pt-danger-foot">
        <a className="pt-btn pt-btn-primary" href="tel:+8801700000000">
          <PhoneIcon />
          {p.danger.call}
        </a>
        <p className="pt-muted pt-small">{p.danger.missed}</p>
      </div>
    </section>
  )
}

function Messages() {
  const { lang, p } = useCopy()
  const s = useMessages()
  const mine = s.all.filter((m) => m.thread === ME)
  const labels = { ...p.msgs }
  // if what she just sent reads as a danger sign, tell her what to do now, not after the clinic replies
  const [warn, setWarn] = useState<'red' | 'amber' | null>(null)
  const week = THREADS.find((t) => t.id === ME)?.week ?? 0
  const check = (m: Omit<Msg, 'id' | 'at'>) => {
    const level = readMessage(saidOf({ ...m, id: '', at: '' }), week).result?.level ?? null
    if (level) setWarn(level)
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
            <a className="pt-btn pt-btn-danger" href="tel:+8801700000000">
              <PhoneIcon />
              {p.msgs.call}
            </a>
            <button type="button" className="pt-btn" onClick={() => setWarn(null)}>
              {p.msgs.dismiss}
            </button>
          </div>
        </div>
      )}
      <Composer thread={ME} from="mother" lang={lang} labels={labels} onSent={check} />
    </aside>
  )
}

function Portal() {
  const { lang, toggle, switchTo, p } = useCopy()
  const nav = useNavigate()
  const out = () => {
    localStorage.removeItem(KEY)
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
  return localStorage.getItem(KEY) ? <Portal /> : <Navigate to="/patient/login" replace />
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
