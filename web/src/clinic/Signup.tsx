import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router'
import { Logo } from '../components/Logo'
import { useLang } from '../i18n'
import { useAuth } from './auth'
import { useAdminCopy } from './copy-admin'
import { useCopy } from './ui'

// for someone the clinic has invited: their own account, their own password
export function Signup() {
  const { c } = useCopy()
  const { a } = useAdminCopy()
  const t = a.signup
  const { toggle, t: site } = useLang()
  const { ready, staff, signUp, signOut } = useAuth()
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [joined, setJoined] = useState(false)
  // which message, so it follows the language; the server's own error stays as it came
  const [msg, setMsg] = useState<{ ok: boolean; key?: 'short' | 'confirm' | 'noInvite'; text?: string } | null>(null)

  // signed straight in (no email confirmation) without an invitation: say so, and sign out
  useEffect(() => {
    if (joined && staff && !staff.isStaff) {
      setMsg({ ok: false, key: 'noInvite' })
      signOut()
    }
  }, [joined, staff, signOut])

  // signed straight in with an invitation: into the clinic
  if (ready && staff?.isStaff) return <Navigate to="/clinic" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (f.password.length < 8) return setMsg({ ok: false, key: 'short' })
    setBusy(true)
    setMsg(null)
    const r = await signUp(f.email, f.password, f.name)
    setBusy(false)
    if (r === 'confirm') setMsg({ ok: true, key: 'confirm' })
    else if (r === 'ok') setJoined(true)
    else setMsg({ ok: false, text: r })
  }

  return (
    <div className="cl-login cl-signup">
      <section className="cl-login-panel">
        <div className="cl-login-lang">
          <button type="button" className="cl-chip" onClick={toggle}>{site.nav.switchTo}</button>
        </div>
        <form className="cl-login-form" onSubmit={submit}>
          <Logo size={56} />
          <h1>{t.title}</h1>
          <p className="cl-muted">{t.sub}</p>
          <label className="cl-field"><span>{t.name}</span><input autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></label>
          <label className="cl-field"><span>{c.auth.email}</span><input type="email" autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
          <label className="cl-field"><span>{t.password}</span><input type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></label>
          {msg && <p className={msg.ok ? 'cl-ai-ok' : 'cl-err'} role="status">{msg.key ? t[msg.key] : msg.text}</p>}
          <button type="submit" className="cl-btn cl-btn-primary cl-btn-block" disabled={busy}>{t.submit}</button>
          <p className="cl-muted cl-small">{t.have} <Link to="/clinic/login">{t.signIn}</Link></p>
        </form>
      </section>
    </div>
  )
}
