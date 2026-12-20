import { useState, type FormEvent } from 'react'
import { useAuth } from './auth'
import { useAdminCopy } from './copy-admin'
import { useData } from './data'
import { ago } from './format'
import type { StaffMember } from './model'
import { Avatar, useCopy } from './ui'

const ROLES: StaffMember['role'][] = ['admin', 'doctor', 'receptionist']

export function Team() {
  const { lang } = useCopy()
  const { a } = useAdminCopy()
  const t = a.team
  const { store, invite, setRole, cancelInvite } = useData()
  const { staff: me } = useAuth()
  const admin = me?.role === 'admin'
  const [f, setF] = useState({ email: '', name: '', title: '', role: 'doctor' as StaffMember['role'] })
  const [state, setState] = useState<'idle' | 'busy' | 'added' | 'invited' | 'failed'>('idle')
  const [busy, setBusy] = useState<string | null>(null)

  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) return setState('failed')
    setState('busy')
    try {
      setState(await invite(f.email.trim(), f.role, f.name.trim(), f.title.trim()))
      setF({ email: '', name: '', title: '', role: 'doctor' })
    } catch {
      setState('failed')
    }
  }
  const change = async (id: string, role: StaffMember['role'] | null) => {
    setBusy(id)
    try {
      await setRole(id, role)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="cl-page cl-narrow">
      <header className="cl-head">
        <div>
          <h1>{t.title}</h1>
          <p className="cl-lede">{t.sub}</p>
          {!admin && <p className="cl-muted">{a.adminOnly}</p>}
        </div>
      </header>

      <section className="cl-card cl-card-flush">
        <div className="cl-card-head"><h2>{t.people}</h2></div>
        <ul className="cl-list">
          {store!.staff.map((s) => {
            const self = s.user_id === me?.id
            return (
              <li key={s.user_id} className={s.active ? undefined : 'is-off'}>
                <span className="cl-list-person">
                  <Avatar text={s.name || s.email} small />
                  <span>
                    <strong>{s.name || s.email}{self && <span className="cl-meta"> · {t.you}</span>}</strong>
                    <span className="cl-meta">{[s.title, s.email].filter(Boolean).join(' · ')}</span>
                  </span>
                </span>
                <span className="cl-list-end">
                  {admin && !self && s.active ? (
                    <select aria-label={t.role} value={s.role} disabled={busy === s.user_id} onChange={(e) => change(s.user_id, e.target.value as StaffMember['role'])}>
                      {ROLES.map((r) => <option key={r} value={r}>{a.roles[r]}</option>)}
                    </select>
                  ) : (
                    <span className="cl-pill">{s.active ? a.roles[s.role] : t.inactive}</span>
                  )}
                  {admin && !self && (
                    <button type="button" className="cl-btn cl-btn-sm" disabled={busy === s.user_id} onClick={() => change(s.user_id, s.active ? null : s.role)}>
                      {s.active ? t.deactivate : t.reactivate}
                    </button>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      {admin && (
        <form className="cl-card" onSubmit={send} noValidate>
          <div className="cl-card-head cl-card-head-tight">
            <h2>{t.invite}</h2>
          </div>
          <p className="cl-muted cl-small">{t.inviteSub}</p>
          <div className="cl-fields">
            <label className="cl-span-2">{t.email}<input type="email" value={f.email} onChange={(e) => { setF({ ...f, email: e.target.value }); setState('idle') }} /></label>
            <label>{t.name}<input maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
            <label>{t.jobTitle}<input maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          </div>
          <div className="cl-choice cl-choice-3" role="radiogroup" aria-label={t.role}>
            {ROLES.map((r) => (
              <label key={r} className={f.role === r ? 'on' : undefined}>
                <input type="radio" name="role" checked={f.role === r} onChange={() => setF({ ...f, role: r })} />
                <span><strong>{a.roles[r]}</strong><span className="cl-muted">{t.roleHelp[r]}</span></span>
              </label>
            ))}
          </div>
          <div className="cl-actions">
            <button type="submit" className="cl-btn cl-btn-primary" disabled={state === 'busy'}>{t.send}</button>
            {(state === 'added' || state === 'invited') && <span className="cl-ai-ok" role="status">{t[state]}</span>}
            {state === 'failed' && <span className="cl-err" role="alert">{a.failed}</span>}
          </div>
        </form>
      )}

      {admin && store!.invites.length > 0 && (
        <section className="cl-card cl-card-flush">
          <div className="cl-card-head"><h2>{t.pending}</h2></div>
          <ul className="cl-list">
            {store!.invites.map((i) => (
              <li key={i.email}>
                <span>
                  <strong>{i.name || i.email}</strong>
                  <span className="cl-meta">{a.roles[i.role]} · {i.email} · {ago(lang, i.created_at)}</span>
                </span>
                <button type="button" className="cl-btn cl-btn-sm" onClick={() => cancelInvite(i.email)}>{t.cancel}</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
