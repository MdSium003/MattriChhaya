import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ago, digits, num } from '../clinic/format'
import { Icon, ICONS } from '../clinic/ui'
import { useOwnerCopy } from './copy'
import { approvalSms, OwnerError, rejectionSms, useOwner, type Application } from './data'

type Filter = 'pending' | 'approved' | 'rejected' | 'all'
const FILTERS: Filter[] = ['pending', 'approved', 'rejected', 'all']
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

export function Applications() {
  const { o, lang } = useOwnerCopy()
  const t = o.apps
  const { data } = useOwner()
  const [filter, setFilter] = useState<Filter>('pending')
  const apps = data!.applications
  const count = (f: Filter) => (f === 'all' ? apps.length : apps.filter((x) => x.status === f).length)
  const rows = filter === 'all' ? apps : apps.filter((x) => x.status === filter)

  return (
    <div className="cl-page cl-narrow">
      <header className="cl-head">
        <div>
          <h1>{t.title}</h1>
          <p className="cl-lede">{t.sub}</p>
        </div>
        <div className="cl-seg" role="group">
          {FILTERS.map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {t.filter[f]} <span className="cl-meta">{num(lang, count(f))}</span>
            </button>
          ))}
        </div>
      </header>

      {data!.platform.gateway_mode === 'mock' && (
        <p className="cl-gateway">
          <span className="cl-gateway-dot" aria-hidden="true" />
          {o.testGateway} <Link to="/admin/gateway">{o.nav.settings}</Link>
        </p>
      )}

      {rows.length === 0 ? (
        <section className="cl-card"><p className="cl-empty">{t.none[filter]}</p></section>
      ) : (
        <ul className="ow-apps">
          {rows.map((x) => <Row key={x.id} app={x} />)}
        </ul>
      )}
    </div>
  )
}

function Row({ app }: { app: Application }) {
  const { o, lang } = useOwnerCopy()
  const t = o.apps
  const { data, approve, reject } = useOwner()
  const [mode, setMode] = useState<'idle' | 'approve' | 'reject'>('idle')
  const [email, setEmail] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const site = data!.platform.site_url
  const clinic = app.clinic_id ? data!.clinics.find((c) => c.id === app.clinic_id) : undefined

  const open = (m: typeof mode) => {
    setMode(m)
    setErr(null)
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (mode === 'approve' && !EMAIL.test(email.trim())) return setErr(t.emailErr)
    if (mode === 'reject' && reason.trim().length < 3) return setErr(t.reasonErr)
    setBusy(true)
    setErr(null)
    try {
      if (mode === 'approve') await approve(app.id, email.trim())
      else await reject(app.id, reason.trim())
    } catch (x) {
      const code = x instanceof OwnerError ? x.message : 'failed'
      setErr(code === 'taken' ? t.taken : code === 'decided' ? t.decided : o.failed)
      setBusy(false)
    }
  }

  return (
    <li className={'cl-card ow-app is-' + app.status}>
      <div className="ow-app-top">
        <div className="ow-app-who">
          <h2>{app.clinic_name}</h2>
          <p className="cl-meta">
            {[app.contact_name, app.district, digits(lang, app.phone.replace(/^\+?88/, '')), t.volume[app.monthly_volume] ?? app.monthly_volume].join(' · ')}
          </p>
          <p className="cl-meta">{t.applied(ago(lang, app.created_at))} · {t.replyIn(app.lang)}</p>
        </div>
        {app.status === 'pending' && mode === 'idle' && (
          <div className="ow-app-act">
            <button type="button" className="cl-btn cl-btn-sm" onClick={() => open('reject')}>{t.reject}</button>
            <button type="button" className="cl-btn cl-btn-sm cl-btn-primary" onClick={() => open('approve')}>
              <Icon d={ICONS.check} size={14} />{t.approve}
            </button>
          </div>
        )}
        {app.status !== 'pending' && (
          <span className={'cl-level ' + (app.status === 'approved' ? 'good' : 'red')}>
            <span className="cl-dot" aria-hidden="true" />
            {app.status === 'approved' ? t.approvedOn(ago(lang, app.decided_at!)) : t.rejectedOn(ago(lang, app.decided_at!))}
          </span>
        )}
      </div>

      {app.status !== 'pending' && (
        <dl className="ow-app-facts">
          {app.status === 'approved' && app.admin_email && (
            <>
            <div>
              <dt>{o.clinics.clinic}</dt>
              <dd>{clinic ? <Link to="/admin/clinics">{lang === 'bn' ? clinic.clinic_name_bn : clinic.clinic_name_en}</Link> : '—'}</dd>
            </div>
            <div><dt>{t.admin}</dt><dd>{app.admin_email}</dd></div>
            </>
          )}
          {app.status === 'rejected' && app.reason && (
            <div><dt>{t.because}</dt><dd>{app.reason}</dd></div>
          )}
          {app.sms && (
            <div>
              <dt>{t.smsState}</dt>
              <dd>
                <span className={'cl-pill ' + app.sms.status}>{o.sms[app.sms.status]}</span>
                {app.sms.error && <span className="cl-meta"> · {app.sms.error}</span>}
              </dd>
            </div>
          )}
        </dl>
      )}

      {mode !== 'idle' && (
        <form className="ow-decide" onSubmit={submit} noValidate>
          {mode === 'approve' ? (
            <label className="cl-field">
              <span>{t.adminEmail}</span>
              <input type="email" autoComplete="off" value={email} autoFocus onChange={(e) => { setEmail(e.target.value); setErr(null) }} />
              <span className="cl-muted cl-small">{t.adminHelp}</span>
            </label>
          ) : (
            <>
              <label className="cl-field">
                <span>{t.reason}</span>
                <textarea className="ow-text" rows={2} maxLength={300} value={reason} autoFocus onChange={(e) => { setReason(e.target.value); setErr(null) }} />
                <span className="cl-muted cl-small">{t.reasonHelp}</span>
              </label>
              <div className="ow-quick">
                {t.quick.map((q) => (
                  <button key={q} type="button" className="cl-chip" aria-pressed={reason === q} onClick={() => setReason(q)}>{q}</button>
                ))}
              </div>
            </>
          )}
          <div className="ow-sms">
            <p className="cl-kpi-label">{t.sms} · {digits(lang, app.phone.replace(/^\+?88/, ''))}</p>
            <p>{mode === 'approve' ? approvalSms(app, email.trim(), site) : rejectionSms(app, reason)}</p>
          </div>
          <div className="cl-actions">
            <button type="submit" className={'cl-btn ' + (mode === 'approve' ? 'cl-btn-primary' : 'cl-btn-danger')} disabled={busy}>
              {mode === 'approve' ? t.confirmApprove : t.confirmReject}
            </button>
            <button type="button" className="cl-btn" disabled={busy} onClick={() => open('idle')}>{t.cancel}</button>
            {err && <span className="cl-err" role="alert">{err}</span>}
          </div>
        </form>
      )}
    </li>
  )
}
