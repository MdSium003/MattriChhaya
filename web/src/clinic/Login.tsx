import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { useAdminCopy } from './copy-admin'
import GlimmerVale from '../GlimmerVale'
import { NIGHT } from '../scene'
import { useLang } from '../i18n'
import { supabase } from '../lib/supabase'
import { useAuth } from './auth'
import { Logo } from '../components/Logo'
import { Icon, ICONS, ThemeSwitch, useCopy } from './ui'

export function Login() {
  const { c } = useCopy()
  const { a } = useAdminCopy()
  const { toggle, t } = useLang()
  const { ready, staff, signIn, signOut } = useAuth()
  const loc = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  // signed in, but not clinic staff: say so and sign back out
  useEffect(() => {
    if (staff && !staff.isStaff) {
      setErr(c.auth.notStaff)
      signOut()
    }
  }, [staff, signOut, c.auth.notStaff])

  if (ready && staff?.isStaff) {
    const from = (loc.state as { from?: string } | null)?.from
    return <Navigate to={from && from !== '/clinic/login' ? from : '/clinic'} replace />
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    const res = await signIn(email, password)
    setBusy(false)
    if (res) setErr(res === 'invalid' ? c.auth.invalid : res)
  }

  return (
    <div className="cl-login">
      <section className="cl-login-art" aria-hidden="true">
        <GlimmerVale {...NIGHT} speed={30} style={{ minWidth: 0, minHeight: 0 }} />
        <div className="cl-login-quote">
          <span className="cl-login-brand"><Logo size={44} />মাতৃছায়া</span>
          <p>{c.auth.side}</p>
        </div>
      </section>

      <section className="cl-login-panel">
        <div className="cl-login-lang">
          <ThemeSwitch />
          <button type="button" className="cl-chip" onClick={toggle}>
            {t.nav.switchTo}
          </button>
        </div>
        <form className="cl-login-form" onSubmit={submit}>
          <h1>{c.auth.title}</h1>
          <p className="cl-muted">{c.auth.sub}</p>

          <label className="cl-field">
            <span>{c.auth.email}</span>
            <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </label>
          <label className="cl-field">
            <span>{c.auth.password}</span>
            <span className="cl-pass">
              <input
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? c.auth.hide : c.auth.show}>
                <Icon d={ICONS.eye} size={16} />
              </button>
            </span>
          </label>

          {err && <p className="cl-err" role="alert">{err}</p>}

          <button type="submit" className="cl-btn cl-btn-primary cl-btn-block" disabled={busy}>
            {busy ? c.auth.signing : c.auth.submit}
            {!busy && <Icon d={ICONS.arrow} size={16} />}
          </button>
          <p className="cl-muted cl-small">{supabase ? <>{a.signup.join} <Link to="/clinic/signup">{a.signup.joinLink}</Link></> : c.auth.demo}</p>
        </form>
      </section>
    </div>
  )
}
