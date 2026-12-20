import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { Link, Navigate, Route, Routes, useNavigate, useSearchParams } from 'react-router'
import { useLang } from '../i18n'
import { supabase } from '../lib/supabase'
import { saidOf, type Draft, type Msg } from '../messages'
import { readMessage } from '../triage/bangla'
import { getLocalStore, listenLocalStore, localMessage, LOCAL_MOTHER, LOCAL_SESSION } from '../clinic/local-demo'
import { gestWeek } from '../clinic/model'
import { Composer, Conversation, timeOf } from '../conversation'
import { Logo } from '../components/Logo'
import { patientCopy } from './copy'
import './patient.css'

/* ------------------------------------------------------------------ *
 *  The mother's page. She signs in with the phone number the clinic
 *  enrolled, and a six-digit code sent by SMS. Everything here comes
 *  from her own record, through functions that check her session.
 * ------------------------------------------------------------------ */

const KEY = 'mattrichaya-mother-session'
const BN = '০১২৩৪৫৬৭৮৯'
type Lang = 'bn' | 'en'
const dg = (lang: Lang, v: string | number) => (lang === 'bn' ? String(v).replace(/\d/g, (d) => BN[+d]) : String(v))
const loc = (lang: Lang) => (lang === 'bn' ? 'bn-BD' : 'en-GB')
const ascii = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)))
const DAY = 86_400_000

const useCopy = () => {
  const { lang, toggle, t } = useLang()
  return { lang, toggle, switchTo: t.nav.switchTo, p: patientCopy[lang] }
}

const session = {
  get: () => { try { return localStorage.getItem(KEY) } catch { return null } },
  set: (t: string) => localStorage.setItem(KEY, t),
  clear: () => localStorage.removeItem(KEY),
}

type Home = {
  patient: { id: string; name_bn: string; name_en: string; lmp: string; next_visit_at: string | null; phone: string }
  bp: { taken_at: string; systolic: number; diastolic: number; source: 'clinic' | 'home' }[]
  clinic: { name_bn: string; name_en: string; phone: string | null; doctor: string | null; call_day: number; call_hour: number }
}

function Brand() {
  return (
    <Link className="pt-brand" to="/">
      <Logo size={30} />
      মাতৃছায়া
    </Link>
  )
}

/* ---------------------------------------------------------------- sign in */

function SignIn() {
  const { lang, toggle, switchTo, p } = useCopy()
  const nav = useNavigate()
  const [step, setStep] = useState<'phone' | 'code'>('phone')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [sms, setSms] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const codeBox = useRef<HTMLInputElement>(null)
  const l = p.login

  if (session.get()) return <Navigate to="/patient" replace />

  const request = async (e?: FormEvent) => {
    e?.preventDefault()
    const n = ascii(phone).replace(/[\s-]/g, '')
    if (!/^(\+?88)?01[3-9]\d{8}$/.test(n)) return setErr(l.badPhone)
    if (!supabase) return setErr(l.offline)
    setBusy(true)
    setErr(null)
    const { data, error } = await supabase.rpc('request_login_code', { p_phone: n })
    setBusy(false)
    if (error) return setErr(l.failed)
    setStep('code')
    setCode('')
    // the stand-in SMS gateway hands the code back; a real one sends it to her phone
    const demo = (data as { demo_code?: string } | null)?.demo_code
    setSms(demo ?? null)
    setTimeout(() => codeBox.current?.focus(), 50)
  }

  const verify = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    setBusy(true)
    setErr(null)
    const { data, error } = await supabase.rpc('verify_login_code', { p_phone: ascii(phone).replace(/[\s-]/g, ''), p_code: ascii(code) })
    setBusy(false)
    const r = data as { token?: string; error?: string } | null
    if (error || !r?.token) return setErr(r?.error === 'expired' ? l.expired : l.wrongCode)
    session.set(r.token)
    nav('/patient', { replace: true })
  }

  return (
    <div className="pt pt-signin">
      {sms && step === 'code' && (
        <button type="button" className="pt-sms" onClick={() => setCode(sms)} aria-label={l.smsFill}>
          <Logo size={36} />
          <span className="pt-sms-body">
            <span className="pt-sms-top"><strong>মাতৃছায়া</strong><span>{l.smsNow}</span></span>
            <span>{l.smsText(dg(lang, sms))}</span>
            <span className="pt-sms-note">{l.smsMock}</span>
          </span>
        </button>
      )}
      <header className="pt-top">
        <Brand />
        <button type="button" className="pt-chip" onClick={toggle}>{switchTo}</button>
      </header>
      <main className="pt-signin-main">
        <div className="pt-signin-form">
          <Logo size={72} className="pt-signin-logo" />
          <h1>{l.title}</h1>
          {!supabase ? (
            <button type="button" className="pt-btn pt-btn-primary pt-btn-block" onClick={() => {
              session.set(LOCAL_SESSION)
              nav('/patient', { replace: true })
            }}>{lang === 'bn' ? 'নমুনা ডেমো খুলুন' : 'Open demo'}</button>
          ) : step === 'phone' ? (
            <form onSubmit={request}>
              <p className="pt-lede">{l.sub}</p>
              <label className="pt-field">
                <span>{l.phone}</span>
                <input inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
              </label>
              {err && <p className="pt-err" role="alert">{err}</p>}
              <button type="submit" className="pt-btn pt-btn-primary pt-btn-block" disabled={busy}>{busy ? l.sending : l.getCode}</button>
            </form>
          ) : (
            <form onSubmit={verify}>
              <p className="pt-lede">{l.codeSent(dg(lang, ascii(phone)))}</p>
              <label className="pt-field">
                <span>{l.code}</span>
                <input ref={codeBox} className="pt-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9০-৯]/g, ''))} />
              </label>
              {err && <p className="pt-err" role="alert">{err}</p>}
              <button type="submit" className="pt-btn pt-btn-primary pt-btn-block" disabled={busy || ascii(code).length !== 6}>{busy ? l.checking : l.submit}</button>
              <p className="pt-muted pt-small">
                <button type="button" className="pt-link" onClick={() => { setStep('phone'); setSms(null); setErr(null) }}>{l.changePhone}</button>
                {' · '}
                <button type="button" className="pt-link" onClick={() => request()} disabled={busy}>{l.resend}</button>
              </p>
            </form>
          )}
          <p className="pt-muted pt-small">
            {l.staff} <Link to="/clinic/login">{l.staffLink}</Link>
          </p>
        </div>
      </main>
    </div>
  )
}

/* ---------------------------------------------------------------- her data */

function useMother(token: string) {
  const [home, setHome] = useState<Home | null>(null)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [lost, setLost] = useState(false)
  const last = useRef<string | null>(null)

  const fail = useCallback((code?: string) => {
    if (code === '28000') {
      session.clear()
      setLost(true)
    }
  }, [])

  const pull = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase.rpc('mother_messages', { p_token: token, p_since: last.current })
    if (error) return fail(error.code)
    const rows = (data ?? []) as Msg[]
    if (!rows.length) return
    last.current = rows[rows.length - 1].created_at
    setMsgs((m) => [...m, ...rows.filter((r) => !m.some((x) => x.id === r.id))])
  }, [token, fail])

  useEffect(() => {
    if (!supabase) {
      const refresh = () => {
        const store = getLocalStore()
        const patient = store.patients.find((p) => p.id === LOCAL_MOTHER)
        if (!patient) return
        const { settings } = store
        setHome({ patient: { ...patient, next_visit_at: patient.next_visit_at ?? null }, bp: store.bp.filter((r) => r.patient_id === LOCAL_MOTHER), clinic: {
          name_bn: settings.clinic_name_bn, name_en: settings.clinic_name_en, phone: null, doctor: settings.doctor_name,
          call_day: settings.weekly_call_day, call_hour: settings.weekly_call_hour,
        } })
        setMsgs(store.messages.filter((m) => m.patient_id === LOCAL_MOTHER))
      }
      refresh()
      return listenLocalStore(refresh)
    }
    supabase.rpc('mother_home', { p_token: token }).then(({ data, error }) => (error ? fail(error.code) : setHome(data as Home)))
    void pull()
    // the clinic's replies arrive within a few seconds, and at once when she comes back to the page
    const timer = setInterval(pull, 5000)
    window.addEventListener('focus', pull)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', pull)
    }
  }, [token, pull, fail])

  const send = useCallback(async (d: Draft, week: number) => {
    if (!supabase) return localMessage(LOCAL_MOTHER, 'mother', d)
    const reading = readMessage(saidOf({ kind: d.kind, body: d.body ?? null, transcript: d.transcript ?? null, speech_review: !!d.speech_review }), week)
    const alert = reading.result && {
      level: reading.result.level,
      rule: reading.result.rule,
      symptoms: reading.signs.map((s) => s.code),
      bp: reading.bp ? `${reading.bp.systolic}/${reading.bp.diastolic}` : null,
    }
    const { data, error } = await supabase.rpc('mother_send', { p_token: token, p_msg: d, p_alert: alert })
    if (error) {
      fail(error.code)
      throw new Error(error.message)
    }
    const row = data as Msg
    last.current = row.created_at
    setMsgs((m) => (m.some((x) => x.id === row.id) ? m : [...m, row]))
    return reading.result?.level ?? null
  }, [token, fail])

  return { home, msgs, lost, send }
}

// the stitches, the site's quiet signature
function Stitches({ n }: { n: number }) {
  return (
    <svg className="pt-stitches" width={n * 14} height="8" viewBox={`0 0 ${n * 14} 8`} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <path key={i} d={`M${i * 14 + 1} 4h8`} />
      ))}
    </svg>
  )
}

/* Her pregnancy as one run of kantha stitches, week 1 to 40. */
function Journey({ week, due }: { week: number; due: Date }) {
  const { lang, p } = useCopy()
  const tri = [[0, 13], [13, 27], [27, 40]]
  const w = Math.min(40, Math.max(0, week))
  return (
    <section className="pt-journey" aria-labelledby="pt-journey-title">
      <h2 id="pt-journey-title" className="pt-sr">{p.journey}</h2>
      <div className="pt-week">
        <span className="pt-week-n">{dg(lang, w)}</span>
        <p className="pt-week-text">
          <strong>{p.weeksIn}</strong>
          <span>{p.of40(dg(lang, Math.max(0, 40 - w)))}</span>
          <span>{p.due(due.toLocaleDateString(loc(lang), { day: 'numeric', month: 'long' }))}</span>
        </p>
      </div>
      <div className="pt-thread" role="img" aria-label={`${p.week(dg(lang, w))} / ${dg(lang, 40)}`}>
        {Array.from({ length: 40 }, (_, i) => (
          <i key={i} className={i < w ? 'is-sewn' : undefined} style={{ '--i': i } as CSSProperties} />
        ))}
        <b className="pt-thread-knot" style={{ left: `${(w / 40) * 100}%` }} />
      </div>
      <ol className="pt-tris">
        {p.tri.map((t, i) => {
          const [a, b] = tri[i]
          return (
            <li key={t} style={{ flexGrow: b - a }} className={w >= a && w < b ? 'is-now' : undefined}>
              <span>{t}</span>
              <span className="pt-muted">{p.triWeeks[i]}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

const isHigh = (r: { systolic: number; diastolic: number }) => r.systolic >= 140 || r.diastolic >= 90

// the one thing she must act on, shown only while her latest reading is recent and high
function Urgent({ home }: { home: Home }) {
  const { lang, p } = useCopy()
  const last = home.bp.at(-1)
  if (!last || !isHigh(last) || Date.now() - Date.parse(last.taken_at) > 14 * DAY) return null
  const tel = home.clinic.phone
  return (
    <section className="pt-urgent" role="alert">
      <div>
        <h2>{p.urgent.title}</h2>
        <p>{p.urgent.body(dg(lang, `${last.systolic}/${last.diastolic}`), new Date(last.taken_at).toLocaleDateString(loc(lang), { day: 'numeric', month: 'long' }))}</p>
      </div>
      {tel && <a className="pt-btn pt-btn-danger" href={'tel:+88' + tel}>{p.urgent.call}</a>}
    </section>
  )
}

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

function Pressure({ home }: { home: Home }) {
  const { lang, p } = useCopy()
  const [box, W] = useWidth()
  const lmp = home.patient.lmp
  const pts = home.bp.map((r) => ({ w: (Date.parse(r.taken_at) - Date.parse(lmp + 'T00:00:00')) / (7 * DAY), s: r.systolic, d: r.diastolic, at: r.taken_at, src: r.source }))
  const last = pts.at(-1)
  if (!last) {
    return (
      <section className="pt-section pt-bp">
        <div className="pt-bp-side">
          <h2>{p.bp.title}</h2>
          <p className="pt-muted">{p.bp.none}</p>
        </div>
      </section>
    )
  }
  const H = 200, L = 34, R = 12, T = 12, B = 28, lo = 60, hi = 170
  const w0 = Math.floor(Math.min(...pts.map((x) => x.w)))
  const w1 = Math.max(w0 + 8, Math.ceil(last.w))
  const x = (w: number) => L + ((w - w0) / (w1 - w0)) * (W - L - R)
  const y = (v: number) => T + ((hi - Math.min(hi, v)) / (hi - lo)) * (H - T - B)
  const path = (k: 's' | 'd') => pts.map((r, i) => `${i ? 'L' : 'M'}${x(r.w).toFixed(1)} ${y(r[k]).toFixed(1)}`).join(' ')
  const first = pts[0]
  const span = Math.round(last.w - first.w)
  const step = w1 - w0 > 20 ? 8 : 4
  return (
    <section className="pt-section pt-bp" aria-labelledby="pt-bp-title">
      <div className="pt-bp-side">
        <h2 id="pt-bp-title">{p.bp.title}</h2>
        <p className="pt-reading">
          <span className={isHigh({ systolic: last.s, diastolic: last.d }) ? 'is-high' : undefined}>{dg(lang, last.s)}</span>
          <span className="pt-reading-slash">/</span>
          <span>{dg(lang, last.d)}</span>
        </p>
        <p className="pt-muted pt-small">{p.bp.when(new Date(last.at).toLocaleDateString(loc(lang), { day: 'numeric', month: 'long' }), last.src === 'home')}</p>
        {pts.length > 1 && span > 0 && <p className="pt-bp-note">{p.bp.note(dg(lang, first.s), dg(lang, last.s), dg(lang, span))}</p>}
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
          {Array.from({ length: Math.floor((w1 - w0) / step) + 1 }, (_, i) => w0 + i * step).map((w) => (
            <text key={w} x={x(w)} y={H - 6} textAnchor="middle" className="pt-axis">{dg(lang, w)}</text>
          ))}
          <path d={path('d')} className="pt-bp-line d" />
          <path d={path('s')} className="pt-bp-line s" />
          {pts.map((r) => (
            <g key={r.at}>
              <circle cx={x(r.w)} cy={y(r.d)} r="3" className="pt-dot d" />
              <circle cx={x(r.w)} cy={y(r.s)} r={r === last ? 5.5 : 3} className={'pt-dot s' + (r.s >= 140 ? ' is-high' : '')} />
            </g>
          ))}
        </svg>
        <p className="pt-axis-label pt-muted">{p.bp.weekAxis}</p>
      </div>
    </section>
  )
}

// the next date the weekly call comes round
function nextCall(day: number, hour: number) {
  const d = new Date()
  d.setHours(hour, 0, 0, 0)
  const ahead = (day - d.getDay() + 7) % 7
  d.setDate(d.getDate() + (ahead === 0 && d.getTime() < Date.now() ? 7 : ahead))
  return d
}

function Plans({ home }: { home: Home }) {
  const { lang, p } = useCopy()
  const visit = home.patient.next_visit_at ? new Date(home.patient.next_visit_at) : null
  const call = nextCall(home.clinic.call_day, home.clinic.call_hour)
  return (
    <section className="pt-section pt-plans">
      <div>
        <h2>{p.next.title}</h2>
        {visit ? (
          <>
            <p className="pt-plan-big">{visit.toLocaleDateString(loc(lang), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
            <p className="pt-muted">{timeOf(visit, lang)}</p>
          </>
        ) : (
          <p className="pt-plan-big">{p.next.unbooked}</p>
        )}
        {home.clinic.doctor && <p className="pt-muted">{home.clinic.doctor}</p>}
      </div>
      <div>
        <h2>{p.next.call}</h2>
        <p className="pt-plan-big">{p.next.callWhen(call.toLocaleDateString(loc(lang), { weekday: 'long' }), timeOf(call, lang))}</p>
      </div>
    </section>
  )
}

function Danger({ phone }: { phone: string | null }) {
  const { p } = useCopy()
  return (
    <section className="pt-section pt-danger" aria-labelledby="pt-danger-title">
      <h2 id="pt-danger-title">{p.danger.title}</h2>
      <ul>
        {p.danger.items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
      {phone && <p className="pt-muted pt-small">{p.danger.missed}</p>}
    </section>
  )
}

function Messages({ msgs, clinicName, week, send }: { msgs: Msg[]; clinicName: string; week: number; send: (d: Draft, week: number) => Promise<'red' | 'amber' | null> }) {
  const { lang, p } = useCopy()
  const [warn, setWarn] = useState<'red' | 'amber' | null>(null)
  const [review, setReview] = useState(false)
  const onSend = async (d: Draft) => {
    const level = await send(d, week)
    if (level) setWarn((w) => (w === 'red' ? w : level))
    if (d.kind === 'voice' && (!d.transcript || d.speech_review)) setReview(true)
  }
  return (
    <aside className="pt-msgs" aria-labelledby="pt-msgs-title">
      <div className="pt-msgs-head">
        <Logo size={36} />
        <div>
          <h2 id="pt-msgs-title">{clinicName}</h2>
          <p className="pt-muted pt-small">{p.msgs.sub}</p>
        </div>
      </div>
      {msgs.length ? (
        <Conversation msgs={msgs} mine="mother" lang={lang} labels={p.msgs} />
      ) : (
        <p className="pt-muted pt-empty">{p.msgs.empty}</p>
      )}
      {warn && (
        <div className={'pt-warn ' + warn} role="alert">
          <strong>{warn === 'red' ? p.msgs.redTitle : p.msgs.amberTitle}</strong>
          <p>{warn === 'red' ? p.msgs.redBody : p.msgs.amberBody}</p>
          <div className="pt-warn-actions">
            <button type="button" className="pt-btn" onClick={() => setWarn(null)}>{p.msgs.dismiss}</button>
          </div>
        </div>
      )}
      {review && <p className="pt-muted" role="status">{p.msgs.noTranscript}</p>}
      <Composer from="mother" lang={lang} labels={p.msgs} onSend={onSend} />
    </aside>
  )
}

function Portal({ token }: { token: string }) {
  const { lang, toggle, switchTo, p } = useCopy()
  const nav = useNavigate()
  const { home, msgs, lost, send } = useMother(token)
  if (lost) return <Navigate to="/patient/login" replace />
  const out = async () => {
    await supabase?.rpc('mother_sign_out', { p_token: token })
    session.clear()
    nav('/patient/login', { replace: true })
  }
  const clinicName = home ? (lang === 'bn' ? home.clinic.name_bn : home.clinic.name_en) : ''
  return (
    <div className="pt pt-portal">
      <header className="pt-top">
        <Brand />
        <div className="pt-top-end">
          <span className="pt-muted pt-hide-sm">{clinicName}</span>
          <button type="button" className="pt-chip" onClick={toggle}>{switchTo}</button>
          <button type="button" className="pt-link" onClick={out}>{p.signOut}</button>
        </div>
      </header>
      {!home ? (
        <div className="pt-loading" aria-label={p.loading}><Stitches n={9} /></div>
      ) : (
        <div className="pt-body">
          <main className="pt-main">
            <h1>{lang === 'bn' ? home.patient.name_bn : home.patient.name_en}</h1>
            <Journey week={gestWeek(home.patient.lmp)} due={new Date(Date.parse(home.patient.lmp + 'T00:00:00') + 280 * DAY)} />
            <Urgent home={home} />
            <Pressure home={home} />
            <Plans home={home} />
            <Danger phone={home.clinic.phone} />
          </main>
          <Messages msgs={msgs} clinicName={clinicName} week={gestWeek(home.patient.lmp)} send={send} />
        </div>
      )}
    </div>
  )
}

// a session handed over by the clinic (?session=…), or the one she signed in with
function Guard() {
  const [params, setParams] = useSearchParams()
  const handed = params.get('session')
  useEffect(() => {
    if (handed) {
      session.set(handed)
      setParams({}, { replace: true })
    }
  }, [handed, setParams])
  const token = handed ?? session.get()
  return token ? <Portal key={token} token={token} /> : <Navigate to="/patient/login" replace />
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
