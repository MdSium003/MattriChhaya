import { useState, type FormEvent } from 'react'
import { useAuth } from './auth'
import { useAdminCopy } from './copy-admin'
import { useData } from './data'
import { date, num } from './format'
import type { Facility, Settings as ClinicSettings } from './model'
import { Icon, ICONS, useCopy } from './ui'

const PHONE = /^01[3-9]\d{8}$/
const ascii = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[\s-]/g, '')

type Form = Pick<ClinicSettings, 'clinic_name_bn' | 'clinic_name_en' | 'weekly_call_day' | 'weekly_call_hour' | 'family_sms_days' | 'reminder_hours' | 'gateway_mode'> & {
  clinic_phone: string; doctor_name: string; doctor_phone: string; owner_phone: string
}

export function Settings() {
  const { lang } = useCopy()
  const { a } = useAdminCopy()
  const t = a.settings
  const { store, saveSettings } = useData()
  const { staff } = useAuth()
  const admin = staff?.role === 'admin'
  const s = store!.settings
  const [f, setF] = useState<Form>({
    clinic_name_bn: s.clinic_name_bn, clinic_name_en: s.clinic_name_en, clinic_phone: s.clinic_phone ?? '',
    doctor_name: s.doctor_name ?? '', doctor_phone: s.doctor_phone ?? '', owner_phone: s.owner_phone ?? '',
    weekly_call_day: s.weekly_call_day, weekly_call_hour: s.weekly_call_hour, family_sms_days: s.family_sms_days,
    reminder_hours: s.reminder_hours, gateway_mode: s.gateway_mode,
  })
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')
  const [bad, setBad] = useState<string[]>([])
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setF((x) => ({ ...x, [k]: v })); setState('idle') }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const phones = { clinic_phone: ascii(f.clinic_phone), doctor_phone: ascii(f.doctor_phone), owner_phone: ascii(f.owner_phone) }
    const wrong = Object.entries(phones).filter(([, v]) => v && !PHONE.test(v)).map(([k]) => k)
    setBad(wrong)
    if (wrong.length || !f.clinic_name_bn.trim() || !f.clinic_name_en.trim()) return
    setState('busy')
    try {
      await saveSettings({
        ...f, clinic_name_bn: f.clinic_name_bn.trim(), clinic_name_en: f.clinic_name_en.trim(), doctor_name: f.doctor_name.trim() || null,
        clinic_phone: phones.clinic_phone || null, doctor_phone: phones.doctor_phone || null, owner_phone: phones.owner_phone || null,
      })
      setState('done')
    } catch {
      setState('failed')
    }
  }

  const phone = (k: 'clinic_phone' | 'doctor_phone' | 'owner_phone', label: string) => (
    <label>
      {label}
      <input inputMode="tel" placeholder="01XXXXXXXXX" value={f[k]} disabled={!admin} onChange={(e) => set(k, e.target.value)} />
      {bad.includes(k) && <span className="cl-err">{t.phoneErr}</span>}
    </label>
  )

  return (
    <div className="cl-page cl-narrow">
      <header className="cl-head">
        <div>
          <h1>{t.title}</h1>
          <p className="cl-lede">{t.sub}</p>
          {!admin && <p className="cl-muted">{a.adminOnly}</p>}
        </div>
      </header>

      <form className="cl-form" onSubmit={submit} noValidate>
        <fieldset className="cl-card" disabled={!admin}>
          <legend>{t.clinic}</legend>
          <div className="cl-fields">
            <label>{t.nameBn}<input maxLength={120} value={f.clinic_name_bn} onChange={(e) => set('clinic_name_bn', e.target.value)} /></label>
            <label>{t.nameEn}<input maxLength={120} value={f.clinic_name_en} onChange={(e) => set('clinic_name_en', e.target.value)} /></label>
            {phone('clinic_phone', t.clinicPhone)}
            {phone('owner_phone', t.ownerPhone)}
          </div>
        </fieldset>

        <fieldset className="cl-card" disabled={!admin}>
          <legend>{t.doctor}</legend>
          <div className="cl-fields">
            <label>{t.doctorName}<input maxLength={120} value={f.doctor_name} onChange={(e) => set('doctor_name', e.target.value)} /></label>
            {phone('doctor_phone', t.doctorPhone)}
          </div>
        </fieldset>

        <fieldset className="cl-card" disabled={!admin}>
          <legend>{t.schedule}</legend>
          <div className="cl-fields">
            <label>
              {t.callDay}
              <select value={f.weekly_call_day} onChange={(e) => set('weekly_call_day', Number(e.target.value))}>
                {a.days.map((d, i) => <option key={d} value={i}>{d}</option>)}
              </select>
            </label>
            <label>
              {t.callHour}
              <select value={f.weekly_call_hour} onChange={(e) => set('weekly_call_hour', Number(e.target.value))}>
                {Array.from({ length: 14 }, (_, i) => i + 8).map((h) => (
                  <option key={h} value={h}>{new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', { hour: 'numeric', hour12: true }).format(new Date(2026, 0, 1, h))}</option>
                ))}
              </select>
            </label>
            <label>
              {t.familyDays}
              <span className="cl-inline">
                <input type="number" min={7} max={60} value={f.family_sms_days} onChange={(e) => set('family_sms_days', Number(e.target.value))} />
                <span className="cl-muted">{t.days}</span>
              </span>
            </label>
            <label>
              {t.reminder}
              <span className="cl-inline">
                <input type="number" min={2} max={72} value={f.reminder_hours} onChange={(e) => set('reminder_hours', Number(e.target.value))} />
                <span className="cl-muted">{t.hours}</span>
              </span>
            </label>
          </div>
        </fieldset>

        <fieldset className="cl-card" disabled={!admin}>
          <legend>{t.gateway}</legend>
          <div className="cl-choice" role="radiogroup" aria-label={t.gateway}>
            {(['mock', 'live'] as const).map((m) => (
              <label key={m} className={f.gateway_mode === m ? 'on' : undefined}>
                <input type="radio" name="gateway" checked={f.gateway_mode === m} onChange={() => set('gateway_mode', m)} />
                <span>
                  <strong>{t[m]}</strong>
                  <span className="cl-muted">{m === 'mock' ? t.mockSub : t.liveSub}</span>
                </span>
              </label>
            ))}
          </div>
          {f.gateway_mode === 'live' && s.gateway_mode === 'mock' && <p className="cl-note">{t.liveWarn}</p>}
        </fieldset>

        {admin && (
          <div className="cl-actions">
            <button type="submit" className="cl-btn cl-btn-primary" disabled={state === 'busy'}>{state === 'busy' ? a.saving : a.save}</button>
            {state === 'done' && <span className="cl-ai-ok" role="status"><Icon d={ICONS.check} size={14} />{a.saved}</span>}
            {state === 'failed' && <span className="cl-err" role="alert">{a.failed}</span>}
          </div>
        )}
      </form>

      <Facilities admin={admin} />
      <DropoutModelCard />
    </div>
  )
}

function Facilities({ admin }: { admin: boolean }) {
  const { lang, c } = useCopy()
  const { a } = useAdminCopy()
  const t = a.settings
  const { store, saveFacility, removeFacility } = useData()
  const empty = { name_bn: '', name_en: '', level: 'basic' as Facility['level'], phone: '', distance_km: '' }
  const [f, setF] = useState(empty)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const add = async (e: FormEvent) => {
    e.preventDefault()
    const km = Number(ascii(f.distance_km))
    const phone = ascii(f.phone)
    if (!f.name_bn.trim() || !f.name_en.trim() || !Number.isFinite(km) || km < 0 || (phone && !PHONE.test(phone))) return setFailed(true)
    setBusy(true)
    setFailed(false)
    try {
      await saveFacility({ name_bn: f.name_bn.trim(), name_en: f.name_en.trim(), level: f.level, phone: phone || null, distance_km: km })
      setF(empty)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="cl-card cl-card-flush">
      <div className="cl-card-head">
        <h2>{t.facilities}</h2>
        <p className="cl-muted">{t.facilitiesSub}</p>
      </div>
      <ul className="cl-list">
        {store!.facilities.map((x) => (
          <li key={x.id}>
            <span>
              <strong>{lang === 'bn' ? x.name_bn : x.name_en}</strong>
              <span className="cl-meta">{c.referral.level[x.level]} · {c.referral.km(num(lang, x.distance_km, 1))}</span>
            </span>
            {admin && <button type="button" className="cl-btn cl-btn-sm" onClick={() => removeFacility(x.id)}>{t.remove}</button>}
          </li>
        ))}
      </ul>
      {admin && (
        <form className="cl-inline-form" onSubmit={add} noValidate>
          <div className="cl-fields">
            <label>{t.nameBn}<input value={f.name_bn} onChange={(e) => setF({ ...f, name_bn: e.target.value })} /></label>
            <label>{t.nameEn}<input value={f.name_en} onChange={(e) => setF({ ...f, name_en: e.target.value })} /></label>
            <label>
              {t.level}
              <select value={f.level} onChange={(e) => setF({ ...f, level: e.target.value as Facility['level'] })}>
                <option value="comprehensive">{c.referral.level.comprehensive}</option>
                <option value="basic">{c.referral.level.basic}</option>
              </select>
            </label>
            <label>{t.km}<input inputMode="decimal" value={f.distance_km} onChange={(e) => setF({ ...f, distance_km: e.target.value })} /></label>
            <label>{t.phone}<input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          </div>
          <div className="cl-actions">
            <button type="submit" className="cl-btn" disabled={busy}>{t.add}</button>
            {failed && <span className="cl-err" role="alert">{a.failed}</span>}
          </div>
        </form>
      )}
    </section>
  )
}

function DropoutModelCard() {
  const { lang } = useCopy()
  const { a } = useAdminCopy()
  const t = a.settings
  const { store, rescore } = useData()
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const m = store!.model
  if (!m) return null
  const weights = Object.entries(m.weights).filter(([k]) => k !== 'bias').sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))
  const max = Math.max(0.01, ...weights.map(([, v]) => Math.abs(v)))
  return (
    <section className="cl-card">
      <div className="cl-card-head cl-card-head-tight">
        <h2>{t.model}</h2>
        <button type="button" className="cl-btn cl-btn-sm" disabled={state === 'busy'}
          onClick={async () => { setState('busy'); await rescore(); setState('done') }}>
          {state === 'done' ? t.rescored : t.rescore}
        </button>
      </div>
      <p className="cl-muted cl-small">{t.modelSub}</p>
      <p className="cl-small">
        {m.trained_at ? t.trained(date(lang, m.trained_at, true), num(lang, m.examples ?? 0), m.auc === null ? '—' : num(lang, m.auc, 2)) : t.untrained}
      </p>
      <ul className="cl-shap">
        {weights.map(([k, v]) => (
          <li key={k}>
            <span>{t.weights[k] ?? k}</span>
            <span className="cl-shap-track" aria-hidden="true"><span className={v >= 0 ? 'up' : 'down'} style={{ width: `${(Math.abs(v) / max) * 50}%` }} /></span>
            <span className="cl-meta">{num(lang, v, 2)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
