import { useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router'
import { useLang } from '../i18n'
import { ME, THREADS, useMessages } from '../messages'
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

/* The moment: her pregnancy as one stitched line, week 0 to 40. Weeks
   behind her are sewn in rose, the rest are waiting, a knot marks today. */
function Journey() {
  const { lang, p } = useCopy()
  const W = 800
  const x = (w: number) => 16 + (w / 40) * (W - 32)
  const marks = [0, 13, 27, 40]
  return (
    <section className="pt-card pt-journey">
      <div className="pt-card-head">
        <h2>{p.journey}</h2>
        <span className="pt-muted">{p.left(dg(lang, 40 - WEEK))}</span>
      </div>
      <svg viewBox={`0 0 ${W} 112`} className="pt-line" role="img" aria-label={`${p.week(dg(lang, WEEK))} / ${dg(lang, 40)}`}>
        {[13, 27].map((w) => (
          <line key={w} x1={x(w)} x2={x(w)} y1={34} y2={62} className="pt-tri-tick" />
        ))}
        {Array.from({ length: 40 }, (_, i) => (
          <path
            key={i}
            d={`M${x(i) + 3} 48H${x(i + 1) - 3}`}
            className={i < WEEK ? 'pt-sewn' : 'pt-todo'}
            style={{ '--i': i } as CSSProperties}
          />
        ))}
        <g className="pt-knot" transform={`translate(${x(WEEK)} 48)`}>
          <circle r="11" className="pt-knot-ring" />
          <circle r="6" className="pt-knot-dot" />
        </g>
        <text x={x(WEEK)} y={20} textAnchor="middle" className="pt-now">{p.week(dg(lang, WEEK))}</text>
        {marks.map((w) => (
          <text key={w} x={x(w)} y={86} textAnchor={w === 0 ? 'start' : w === 40 ? 'end' : 'middle'} className="pt-axis">
            {dg(lang, w)}
          </text>
        ))}
        {p.tri.map((t, i) => {
          const [a, b] = [[0, 13], [13, 27], [27, 40]][i]
          return (
            <text key={t} x={(x(a) + x(b)) / 2} y={106} textAnchor="middle" className={'pt-tri' + (WEEK >= a && WEEK < b ? ' is-now' : '')}>
              {t}
            </text>
          )
        })}
      </svg>
    </section>
  )
}

function NextVisit() {
  const { lang, p } = useCopy()
  const next = new Date()
  next.setDate(next.getDate() + ((2 - next.getDay() + 7) % 7 || 7))
  next.setHours(10, 0, 0, 0)
  return (
    <section className="pt-card pt-next">
      <h2>{p.next.title}</h2>
      <p className="pt-big">{next.toLocaleDateString(loc(lang), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <p className="pt-muted">
        {timeOf(next, lang)} · {p.next.with}
      </p>
      <hr />
      <h2>{p.next.call}</h2>
      <p className="pt-muted">{p.next.callWhen}</p>
    </section>
  )
}

function Pressure() {
  const { lang, p } = useCopy()
  const last = READINGS[READINGS.length - 1]
  const W = 360
  const H = 140
  const x = (w: number) => 8 + ((w - 12) / 20) * (W - 48)
  const y = (v: number) => 8 + ((160 - v) / 100) * (H - 32)
  const path = (k: 's' | 'd') => READINGS.map((r, i) => `${i ? 'L' : 'M'}${x(r.w).toFixed(1)} ${y(r[k]).toFixed(1)}`).join(' ')
  return (
    <section className="pt-card pt-bp">
      <div className="pt-card-head">
        <h2>{p.bp.title}</h2>
        <span className="pt-legend">
          <i className="s" />
          {p.bp.sys}
          <i className="d" />
          {p.bp.dia}
        </span>
      </div>
      <div className="pt-bp-body">
        <div>
          <p className="pt-muted pt-small">{p.bp.last}</p>
          <p className="pt-reading">{dg(lang, `${last.s}/${last.d}`)}</p>
          <p className="pt-muted pt-small">{p.bp.when}</p>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="pt-bp-chart" role="img" aria-label={p.bp.title}>
          {[140, 90].map((v) => (
            <g key={v}>
              <line x1={8} x2={W - 40} y1={y(v)} y2={y(v)} className="pt-limit" />
              <text x={W - 36} y={y(v) + 4} className="pt-axis">{dg(lang, v)}</text>
            </g>
          ))}
          <path d={path('d')} className="pt-bp-line d" />
          <path d={path('s')} className="pt-bp-line s" />
          <circle cx={x(last.w)} cy={y(last.s)} r="4.5" className="pt-bp-end" />
          {READINGS.filter((_, i) => i % 2 === 0 || i === READINGS.length - 1).map((r) => (
            <text key={r.w} x={x(r.w)} y={H - 2} textAnchor="middle" className="pt-axis">{dg(lang, r.w)}</text>
          ))}
        </svg>
      </div>
      <p className="pt-alert">
        <span aria-hidden="true" className="pt-alert-dot" />
        {p.bp.note}
      </p>
    </section>
  )
}

function Danger() {
  const { p } = useCopy()
  return (
    <section className="pt-card pt-danger">
      <h2>{p.danger.title}</h2>
      <ul>
        {p.danger.items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
      <div className="pt-danger-foot">
        <a className="pt-btn pt-btn-primary" href="tel:+8801700000000">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" />
          </svg>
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
  return (
    <section className="pt-card pt-msgs" aria-labelledby="pt-msgs-title">
      <div className="pt-msgs-head">
        <span className="pt-clinic-mark" aria-hidden="true">{p.msgs.clinicName.slice(0, 1)}</span>
        <div>
          <h2 id="pt-msgs-title">{p.msgs.title}</h2>
          <p className="pt-muted pt-small">{p.msgs.sub}</p>
        </div>
      </div>
      <Conversation msgs={mine} mine="mother" lang={lang} labels={labels} />
      <Composer thread={ME} from="mother" lang={lang} labels={labels} />
    </section>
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
    <div className="pt">
      <header className="pt-top">
        <Brand />
        <div className="pt-top-end">
          <span className="pt-muted pt-hide-sm">{p.clinic}</span>
          <button type="button" className="pt-chip" onClick={toggle}>{switchTo}</button>
          <button type="button" className="pt-link" onClick={out}>{p.signOut}</button>
        </div>
      </header>
      <main className="pt-main">
        <div className="pt-col">
          <header className="pt-head">
            <Stitches n={6} />
            <h1>{name}</h1>
            <p className="pt-lede">
              {p.week(dg(lang, WEEK))} · {p.due(DUE.toLocaleDateString(loc(lang), { day: 'numeric', month: 'long' }))}
            </p>
          </header>
          <Journey />
          <div className="pt-pair">
            <Pressure />
            <NextVisit />
          </div>
          <Danger />
        </div>
        <Messages />
      </main>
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
