import { useState, type FormEvent } from 'react'
import { useData } from './data'
import { date, digits, num } from './format'
import { gestWeek, type CareDecision, type Facility, type Outcome, type Patient } from './model'
import { Icon, ICONS, useCopy } from './ui'

const ascii = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).trim()

/* The doctor's side of her care: the aspirin decision before 16 weeks,
   today's visit, and how the birth went. Each choice is saved with the
   staff member and the time, by the database. */

export function AspirinReview({ p }: { p: Patient }) {
  const { lang, c } = useCopy()
  const a = c.aspirin
  const { store, decide } = useData()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const decision = store?.decisions.filter((d) => d.patient_id === p.id && d.kind === 'aspirin').at(-1)
  const enrolWeek = gestWeek(p.lmp, Date.parse(p.enrolled_at))
  const week = gestWeek(p.lmp)
  if (p.risk_level !== 'high' || (!decision && week >= 16 && enrolWeek >= 16)) return null

  const choose = async (d: CareDecision['decision']) => {
    setBusy(true)
    setFailed(false)
    try {
      await decide({ patient_id: p.id, kind: 'aspirin', decision: d, note: null })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  if (decision) {
    return (
      <section className="cl-care is-done">
        <span className="cl-care-icon" aria-hidden="true"><Icon d={ICONS.check} size={16} /></span>
        <p>
          <strong>{a.decided[decision.decision]}</strong>
          <span className="cl-meta">{a.when(date(lang, decision.decided_at, true))}</span>
        </p>
      </section>
    )
  }
  const left = Math.max(0, 16 - week)
  return (
    <section className="cl-care">
      <span className="cl-care-icon" aria-hidden="true"><Icon d={ICONS.pill} size={16} /></span>
      <p>
        <strong>{a.title}</strong>
        <span>{a.body(num(lang, week), num(lang, left))}</span>
        <span className="cl-meta">{a.source}</span>
        {failed && <em className="cl-banner-err" role="alert">{c.alertActions.failed}</em>}
      </p>
      <div className="cl-banner-actions" role="group" aria-label={a.title}>
        <button type="button" className="cl-btn cl-btn-sm cl-btn-primary" disabled={busy} onClick={() => choose('prescribed')}>{a.prescribed}</button>
        <button type="button" className="cl-btn cl-btn-sm" disabled={busy} onClick={() => choose('not_indicated')}>{a.not_indicated}</button>
        <button type="button" className="cl-btn cl-btn-sm" disabled={busy} onClick={() => choose('declined')}>{a.declined}</button>
      </div>
    </section>
  )
}

// a local date and time for <input type="datetime-local">
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)

export function RecordVisit({ p }: { p: Patient }) {
  const { lang, c } = useCopy()
  const v = c.visit
  const { recordVisit } = useData()
  const suggested = new Date(Date.now() + 28 * 86_400_000)
  suggested.setHours(10, 0, 0, 0)
  const [sys, setSys] = useState('')
  const [dia, setDia] = useState('')
  const [next, setNext] = useState(localInput(suggested))
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')
  const [err, setErr] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const s = Number(ascii(sys))
    const d = Number(ascii(dia))
    const hasBp = sys.trim() !== '' || dia.trim() !== ''
    if (hasBp && !(Number.isInteger(s) && Number.isInteger(d) && s >= 60 && s <= 260 && d >= 30 && d <= 180 && s > d)) return setErr(c.enroll.errors.bp)
    setErr(null)
    setState('busy')
    try {
      await recordVisit(p.id, hasBp ? { systolic: s, diastolic: d } : null, next ? new Date(next).toISOString() : null)
      setSys('')
      setDia('')
      setState('done')
    } catch {
      setState('failed')
    }
  }

  return (
    <form className="cl-card cl-visit" onSubmit={submit} noValidate>
      <div className="cl-card-head cl-card-head-tight">
        <h2>{v.title}</h2>
        {p.next_visit_at && <p className="cl-muted">{v.booked(new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(p.next_visit_at)))}</p>}
      </div>
      <div className="cl-fields cl-fields-visit">
        <label>{c.enroll.f.sys}<input inputMode="numeric" value={sys} onChange={(e) => { setSys(e.target.value); setState('idle') }} placeholder="120" /></label>
        <label>{c.enroll.f.dia}<input inputMode="numeric" value={dia} onChange={(e) => { setDia(e.target.value); setState('idle') }} placeholder="80" /></label>
        <label className="cl-span-2">{v.next}<input type="datetime-local" value={next} onChange={(e) => { setNext(e.target.value); setState('idle') }} /></label>
      </div>
      {err && <span className="cl-err">{err}</span>}
      <div className="cl-actions">
        <button type="submit" className="cl-btn cl-btn-primary" disabled={state === 'busy'}>{state === 'busy' ? c.enroll.saving : v.save}</button>
        {state === 'done' && <span className="cl-ai-ok" role="status"><Icon d={ICONS.check} size={14} />{v.saved}</span>}
        {state === 'failed' && <span className="cl-err" role="alert">{c.alertActions.failed}</span>}
      </div>
    </form>
  )
}

export function OutcomeForm({ p }: { p: Patient }) {
  const { lang, c } = useCopy()
  const f = c.outcomeForm
  const { store, recordOutcome } = useData()
  const saved = store?.outcomes.find((o) => o.patient_id === p.id)
  const [editing, setEditing] = useState(false)
  const [o, setO] = useState<Outcome>(saved ?? {
    patient_id: p.id, delivered_on: new Date().toLocaleDateString('sv-SE'), place: 'this_clinic', mode: 'vaginal',
    mother_status: 'well', baby_status: 'alive', note: null,
  })
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  if (!saved && gestWeek(p.lmp) < 28) return null

  // before the birth, one quiet line; the form opens when there is something to record
  if (!saved && !editing) {
    return (
      <section className="cl-card cl-card-row">
        <div>
          <h2>{f.title}</h2>
          <p className="cl-muted">{f.sub}</p>
        </div>
        <button type="button" className="cl-btn cl-btn-sm" onClick={() => setEditing(true)}>
          <Icon d={ICONS.baby} size={16} />
          {f.record}
        </button>
      </section>
    )
  }

  if (saved && !editing) {
    return (
      <section className="cl-card">
        <div className="cl-card-head cl-card-head-tight">
          <h2>{f.title}</h2>
          <button type="button" className="cl-btn cl-btn-sm" onClick={() => { setO(saved); setEditing(true) }}>{f.edit}</button>
        </div>
        <dl className="cl-outcome">
          <div><dt>{f.date}</dt><dd>{date(lang, saved.delivered_on, true)}</dd></div>
          <div><dt>{f.where}</dt><dd>{f.place[saved.place]}</dd></div>
          <div><dt>{f.how}</dt><dd>{f.mode[saved.mode]}</dd></div>
          <div><dt>{f.mother}</dt><dd>{f.motherStatus[saved.mother_status]}</dd></div>
          <div><dt>{f.baby}</dt><dd>{f.babyStatus[saved.baby_status]}</dd></div>
        </dl>
      </section>
    )
  }

  const set = <K extends keyof Outcome>(k: K, v: Outcome[K]) => setO((x) => ({ ...x, [k]: v }))
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setState('busy')
    try {
      await recordOutcome({ ...o, note: o.note?.trim() || null })
      setEditing(false)
      setState('idle')
    } catch {
      setState('failed')
    }
  }
  const select = <K extends 'place' | 'mode' | 'mother_status' | 'baby_status'>(k: K, label: string, options: Record<string, string>) => (
    <label>
      {label}
      <select value={o[k]} onChange={(e) => set(k, e.target.value as Outcome[K])}>
        {Object.entries(options).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  )
  return (
    <form className="cl-card" onSubmit={submit}>
      <div className="cl-card-head cl-card-head-tight">
        <h2>{f.title}</h2>
        <p className="cl-muted">{f.sub}</p>
      </div>
      <div className="cl-fields">
        <label>{f.date}<input type="date" value={o.delivered_on} max={new Date().toLocaleDateString('sv-SE')} onChange={(e) => set('delivered_on', e.target.value)} /></label>
        {select('place', f.where, f.place)}
        {select('mode', f.how, f.mode)}
        {select('mother_status', f.mother, f.motherStatus)}
        {select('baby_status', f.baby, f.babyStatus)}
        <label className="cl-span-2">{f.note}<input maxLength={500} value={o.note ?? ''} onChange={(e) => set('note', e.target.value)} /></label>
      </div>
      <div className="cl-actions">
        <button type="submit" className="cl-btn cl-btn-primary" disabled={state === 'busy'}>{state === 'busy' ? c.enroll.saving : f.save}</button>
        <button type="button" className="cl-btn" onClick={() => setEditing(false)}>{c.msgs.cancel}</button>
        {state === 'failed' && <span className="cl-err" role="alert">{c.alertActions.failed}</span>}
      </div>
    </form>
  )
}

// where she goes when the clinic refers her: emergency obstetric care, nearest first
export function ReferralPicker({ facilities, busy, onPick, onCancel }: {
  facilities: Facility[]
  busy: boolean
  onPick: (id: number, note: string) => void
  onCancel: () => void
}) {
  const { lang, c } = useCopy()
  const r = c.referral
  const [id, setId] = useState<number | null>(facilities[0]?.id ?? null)
  const [note, setNote] = useState('')
  return (
    <div className="cl-referral">
      <p className="cl-sub">{r.title}</p>
      <ul role="radiogroup" aria-label={r.title}>
        {facilities.map((f) => (
          <li key={f.id}>
            <label className={id === f.id ? 'on' : undefined}>
              <input type="radio" name="facility" checked={id === f.id} onChange={() => setId(f.id)} />
              <span>
                <strong>{lang === 'bn' ? f.name_bn : f.name_en}</strong>
                <span className="cl-meta">{r.level[f.level]} · {r.km(num(lang, f.distance_km, 1))}{f.phone ? ' · ' + digits(lang, f.phone) : ''}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <input className="cl-referral-note" maxLength={500} placeholder={r.note} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="cl-actions">
        <button type="button" className="cl-btn cl-btn-sm cl-btn-primary" disabled={busy || id === null} onClick={() => id !== null && onPick(id, note.trim())}>{r.confirm}</button>
        <button type="button" className="cl-btn cl-btn-sm" onClick={onCancel}>{c.msgs.cancel}</button>
      </div>
    </div>
  )
}
