import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { RiskExplanation } from './RiskExplanation'
import { useData } from './data'
import { num, village } from './format'
import { gestWeek, HISTORY, scoreRisk, type Patient } from './model'
import { Level, useCopy } from './ui'

// Bangla digits typed on a phone keyboard count too
const ascii = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).trim()
const PHONE = /^(\+?88)?01[3-9]\d{8}$/

type Form = {
  name: string; age: string; phone: string; family: string; village: string; lmp: string
  gravida: string; parity: string; history: string[]; sys: string; dia: string
  calls: boolean; sms: boolean; data: boolean
}
const EMPTY: Form = {
  name: '', age: '', phone: '', family: '', village: '', lmp: '', gravida: '1', parity: '0', history: [],
  sys: '', dia: '', calls: false, sms: false, data: false,
}

export function Enroll() {
  const { lang, c } = useCopy()
  const e = c.enroll
  const { store, enroll } = useData()
  // the areas the clinic already serves, as suggestions
  const villages = [...new Set(store?.patients.map((p) => p.village))].sort()
  const [f, setF] = useState<Form>(EMPTY)
  const [errors, setErrors] = useState<Partial<Record<keyof typeof e.errors, string>>>({})
  const [saving, setSaving] = useState(false)
  const [fail, setFail] = useState<string | null>(null)
  const [done, setDone] = useState<Patient | null>(null)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((s) => ({ ...s, [k]: v }))

  const weekNow = f.lmp ? gestWeek(f.lmp) : null

  const submit = async (ev: FormEvent) => {
    ev.preventDefault()
    const age = Number(ascii(f.age))
    const phone = ascii(f.phone).replace(/[\s-]/g, '')
    const family = ascii(f.family).replace(/[\s-]/g, '')
    const sys = Number(ascii(f.sys))
    const dia = Number(ascii(f.dia))
    const err: typeof errors = {}
    if (!f.name.trim()) err.name = e.errors.name
    if (!f.village.trim()) err.village = e.errors.village
    if (!Number.isInteger(age) || !(age >= 12 && age <= 55)) err.age = e.errors.age
    if (!PHONE.test(phone) || (family && !PHONE.test(family))) err.phone = e.errors.phone
    if (weekNow === null || !Number.isFinite(weekNow) || f.lmp > new Date().toLocaleDateString('sv-SE') || weekNow < 0 || weekNow > 42) err.lmp = e.errors.lmp
    if (!Number.isInteger(sys) || !Number.isInteger(dia) || !(sys >= 60 && sys <= 260 && dia >= 30 && dia <= 180 && sys > dia)) err.bp = e.errors.bp
    if (!f.calls || !f.data) err.consent = e.errors.consent
    const gravida = Number(ascii(f.gravida))
    const parity = Number(ascii(f.parity))
    const badHistory = !Number.isInteger(gravida) || !Number.isInteger(parity) || gravida < 1 || gravida > 15 || parity < 0 || parity >= gravida
    setErrors(err)
    setFail(badHistory ? (lang === 'bn' ? 'গর্ভধারণ ও প্রসবের সংখ্যা যাচাই করুন।' : 'Check the pregnancy and prior birth counts.') : null)
    if (saving || Object.keys(err).length || badHistory) return
    const history = [...f.history.filter((h) => h !== 'first_pregnancy'), ...(gravida === 1 ? ['first_pregnancy'] : [])]
    const risk = scoreRisk({ age, history }, [{ systolic: sys, diastolic: dia }])
    const now = new Date().toISOString()
    const p: Patient = {
      id: 'p-' + crypto.randomUUID(),
      name_bn: f.name.trim(), name_en: f.name.trim(), age, phone, family_phone: family || null,
      village: f.village.trim(), lmp: f.lmp, enrolled_at: now,
      gravida, parity: parity, history,
      risk_level: risk.level, risk_score: risk.score, risk_reasons: risk.reasons,
      dropout_risk: 0.1, dropout_reasons: family ? [] : ['no_family_phone'],
      consent_calls: f.calls, consent_family_sms: f.sms && !!family, consent_data: f.data, consent_at: now,
      last_contact_at: now, is_demo: true,
    }
    setSaving(true)
    setFail(null)
    try {
      await enroll(p, { patient_id: p.id, taken_at: now, systolic: sys, diastolic: dia, source: 'clinic' })
      setDone(p)
    } catch (x) {
      setFail((x as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (done) {
    const w = gestWeek(done.lmp)
    return (
      <div className="cl-page cl-narrow">
        <header className="cl-head">
          <div>
            <p className="cl-eyebrow">{e.result}</p>
            <h1>{done.name_bn}</h1>
          </div>
        </header>
        <section className="cl-card">
          <p className="cl-facts">
            <Level level={done.risk_level} />
            <span>{c.patient.score} {num(lang, done.risk_score)}</span>
            <span>{c.patient.week(num(lang, w))}</span>
          </p>
          {done.risk_level === 'high' && w < 16 && <p className="cl-note">{c.aspirin.title}: {c.aspirin.body(num(lang, w), num(lang, 16 - w))}</p>}
          <ul className="cl-rules">
            {done.risk_reasons.map((r) => <li key={r.code}>{c.reason[r.code] ?? r.code}</li>)}
          </ul>
          <RiskExplanation age={done.age} systolic={Number(ascii(f.sys))} diastolic={Number(ascii(f.dia))} />
          <div className="cl-actions">
            <Link className="cl-btn cl-btn-primary" to={`/clinic/patients/${done.id}`}>{e.open}</Link>
            <button type="button" className="cl-btn" onClick={() => { setF(EMPTY); setDone(null) }}>{e.another}</button>
          </div>
        </section>
      </div>
    )
  }

  const err = (k: keyof typeof errors) => errors[k] && <span className="cl-err">{errors[k]}</span>

  return (
    <div className="cl-page cl-narrow">
      <header className="cl-head">
        <div>
          <h1>{e.title}</h1>
          <p className="cl-lede">{e.sub}</p>
          <p className="cl-muted">{e.fictional}</p>
        </div>
      </header>

      <form className="cl-form" onSubmit={submit} noValidate>
        <fieldset className="cl-card">
          <legend>{e.sections.who}</legend>
          <div className="cl-fields">
            <label className="cl-span-2">{e.f.name}<input maxLength={120} value={f.name} onChange={(x) => set('name', x.target.value)} autoComplete="off" />{err('name')}</label>
            <label>{e.f.age}<input inputMode="numeric" value={f.age} onChange={(x) => set('age', x.target.value)} />{err('age')}</label>
            <label>
              {e.f.village}
              <input maxLength={80} list="cl-villages" value={f.village} onChange={(x) => set('village', x.target.value)} />
              <datalist id="cl-villages">{villages.map((v) => <option key={v} value={v}>{village(lang, v)}</option>)}</datalist>
              {err('village')}
            </label>
            <label>{e.f.phone}<input inputMode="tel" value={f.phone} onChange={(x) => set('phone', x.target.value)} placeholder="01XXXXXXXXX" />{err('phone')}</label>
            <label>{e.f.family}<input inputMode="tel" value={f.family} onChange={(x) => set('family', x.target.value)} /><span className="cl-hint">{e.f.familyHint}</span></label>
          </div>
        </fieldset>

        <fieldset className="cl-card">
          <legend>{e.sections.pregnancy}</legend>
          <div className="cl-fields">
            <label>
              {e.f.lmp}
              <input type="date" value={f.lmp} onChange={(x) => set('lmp', x.target.value)} />
              {weekNow !== null && weekNow >= 0 && weekNow <= 42 && <span className="cl-hint">{e.weekNow(num(lang, weekNow))}</span>}
              {err('lmp')}
            </label>
            <label>{e.f.gravida}<input inputMode="numeric" value={f.gravida} onChange={(x) => set('gravida', x.target.value)} /></label>
            <label>{e.f.parity}<input inputMode="numeric" value={f.parity} onChange={(x) => set('parity', x.target.value)} /></label>
          </div>
        </fieldset>

        <fieldset className="cl-card">
          <legend>{e.sections.history}</legend>
          <div className="cl-checks">
            {HISTORY.filter((h) => h !== 'first_pregnancy').map((h) => (
              <label key={h} className="cl-check">
                <input
                  type="checkbox"
                  checked={f.history.includes(h)}
                  onChange={(x) => set('history', x.target.checked ? [...f.history, h] : f.history.filter((y) => y !== h))}
                />
                {c.reason[h]}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="cl-card">
          <legend>{e.sections.bp}</legend>
          <div className="cl-fields cl-fields-bp">
            <label>{e.f.sys}<input inputMode="numeric" value={f.sys} onChange={(x) => set('sys', x.target.value)} placeholder="120" /></label>
            <span className="cl-slash" aria-hidden="true">/</span>
            <label>{e.f.dia}<input inputMode="numeric" value={f.dia} onChange={(x) => set('dia', x.target.value)} placeholder="80" /></label>
          </div>
          {err('bp')}
        </fieldset>

        <fieldset className="cl-card">
          <legend>{e.sections.consent}</legend>
          <p className="cl-muted">{e.consentRead}</p>
          <div className="cl-checks cl-checks-1">
            <label className="cl-check"><input type="checkbox" checked={f.calls} onChange={(x) => set('calls', x.target.checked)} />{e.c.calls}</label>
            <label className="cl-check"><input type="checkbox" checked={f.sms} onChange={(x) => set('sms', x.target.checked)} />{e.c.sms}</label>
            <label className="cl-check"><input type="checkbox" checked={f.data} onChange={(x) => set('data', x.target.checked)} />{e.c.data}</label>
          </div>
          {err('consent')}
        </fieldset>

        <div className="cl-actions">
          <button type="submit" className="cl-btn cl-btn-primary" disabled={saving}>{saving ? e.saving : e.submit}</button>
          {fail && <span className="cl-err">{fail}</span>}
        </div>
      </form>
    </div>
  )
}
