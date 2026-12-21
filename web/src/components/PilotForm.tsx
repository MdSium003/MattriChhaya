import { useState, type FormEvent } from 'react'
import { useLang } from '../i18n'
import { supabase, type PilotRequest } from '../lib/supabase'

type Field = 'clinic' | 'name' | 'phone' | 'district'
type Status = 'idle' | 'sending' | 'done' | 'offline' | 'failed'
// which message, so it follows the language if she switches after submitting
type Problem = 'required' | 'badPhone'

const BN_DIGITS = '০১২৩৪৫৬৭৮৯'
// Bangla digits to ASCII, spaces and dashes dropped
const normalisePhone = (v: string) =>
  v.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d))).replace(/[\s-]/g, '')
const validPhone = (v: string) => /^(\+?88)?01[3-9]\d{8}$/.test(v)

export function PilotForm() {
  const { t, lang } = useLang()
  const f = t.form
  const [values, setValues] = useState({ clinic: '', name: '', phone: '', district: '', volume: 0 })
  const [errors, setErrors] = useState<Partial<Record<Field, Problem>>>({})
  const [status, setStatus] = useState<Status>('idle')

  const set = (k: Field) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [k]: e.target.value }))
    if (errors[k]) setErrors((er) => ({ ...er, [k]: undefined }))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const phone = normalisePhone(values.phone)
    const next: Partial<Record<Field, Problem>> = {}
    ;(['clinic', 'name', 'district'] as const).forEach((k) => {
      if (!values[k].trim()) next[k] = 'required'
    })
    if (!phone) next.phone = 'required'
    else if (!validPhone(phone)) next.phone = 'badPhone'
    setErrors(next)
    if (Object.keys(next).length) return

    if (!supabase) {
      setStatus('offline')
      return
    }
    setStatus('sending')
    const row: PilotRequest = {
      clinic_name: values.clinic.trim(),
      contact_name: values.name.trim(),
      phone,
      district: values.district.trim(),
      monthly_volume: content_volume(values.volume),
      lang,
    }
    // kept in the database, and copied to the team's Google Sheet when one is set up
    const [db, sheet] = await Promise.all([
      supabase.from('pilot_requests').insert(row).then(({ error }) => !error),
      toSheet(row),
    ])
    setStatus(db || sheet ? 'done' : 'failed')
  }

  if (status === 'done') {
    return (
      <div className="form-done" role="status">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M5 12l5 5 9-10" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {f.done}
      </div>
    )
  }

  const input = (k: Field, label: string, ph: string, type = 'text', mode?: 'tel') => (
    <label className="field">
      <span>{label}</span>
      <input
        type={type}
        inputMode={mode}
        value={values[k]}
        placeholder={ph}
        onChange={set(k)}
        aria-invalid={!!errors[k]}
        aria-describedby={errors[k] ? `${k}-err` : undefined}
      />
      {errors[k] && <em id={`${k}-err`} className="field-err">{f[errors[k]!]}</em>}
    </label>
  )

  return (
    <form className="pilot-form" onSubmit={submit} noValidate>
      <div className="form-grid">
        {input('clinic', f.clinic, f.clinicPh)}
        {input('name', f.name, f.namePh)}
        {input('phone', f.phone, f.phonePh, 'tel', 'tel')}
        {input('district', f.district, f.districtPh)}
      </div>
      <fieldset className="field volume">
        <legend>{f.volume}</legend>
        <div className="seg">
          {f.volumes.map((v, i) => (
            <label key={v} className={values.volume === i ? 'seg-on' : ''}>
              <input
                type="radio"
                name="volume"
                checked={values.volume === i}
                onChange={() => setValues((s) => ({ ...s, volume: i }))}
              />
              {v}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="form-foot">
        <button type="submit" className="btn btn-primary" disabled={status === 'sending'}>
          {status === 'sending' ? f.sending : f.submit}
        </button>
        {status === 'offline' && <p className="form-msg" role="alert">{f.offline}</p>}
        {status === 'failed' && <p className="form-msg" role="alert">{f.failed}</p>}
      </div>
    </form>
  )
}

// The team's Google Sheet gets a copy through /api/pilot (api/pilot.ts),
// which keeps the sheet's address on the server.
async function toSheet(row: PilotRequest) {
  try {
    const r = await fetch('/api/pilot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(row) })
    return r.ok
  } catch {
    return false
  }
}

// stored in English so the team reads one format
function content_volume(i: number) {
  return ['under-30', '30-80', 'over-80'][i] ?? 'unknown'
}
