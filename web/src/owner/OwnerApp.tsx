import { useEffect, useState, type FormEvent } from 'react'
import { Link, NavLink, Route, Routes } from 'react-router'
import { useLang } from '../i18n'
import { supabase } from '../lib/supabase'
import { Logo } from '../components/Logo'
import { AuthProvider, useAuth } from '../clinic/auth'
import { digits, today } from '../clinic/format'
import { Avatar, Icon, ICONS, ThemeSwitch, useCopy } from '../clinic/ui'
import { useOwnerCopy } from './copy'
import { OwnerData, useOwner } from './data'
import { Applications } from './Applications'
import { Clinics } from './Clinics'
import { Gateway } from './Gateway'
import '../clinic/clinic.css'
import './owner.css'

function Sidebar() {
  const { o, lang } = useOwnerCopy()
  const { staff, signOut } = useAuth()
  const { c } = useCopy()
  const { data } = useOwner()
  const pending = data?.applications.filter((x) => x.status === 'pending').length ?? 0
  return (
    <aside className="cl-side">
      <a className="cl-brand" href="/">
        <Logo size={28} />
        <span>মাতৃছায়া</span>
      </a>
      <nav className="cl-nav" aria-label={o.nav.group}>
        <NavLink to="/admin" end>
          <Icon d={ICONS.log} />
          <span>{o.nav.applications}</span>
          <em className={pending ? 'is-new' : undefined}>{pending ? digits(lang, String(pending)) : ''}</em>
        </NavLink>
        <NavLink to="/admin/clinics">
          <Icon d={ICONS.grid} />
          <span>{o.nav.clinics}</span>
        </NavLink>
        <p className="cl-nav-group">{o.nav.group}</p>
        <NavLink to="/admin/gateway">
          <Icon d={ICONS.send} />
          <span>{o.nav.settings}</span>
        </NavLink>
      </nav>
      {staff && (
        <div className="cl-me">
          <Avatar text={staff.name} />
          <div>
            <strong>{staff.name}</strong>
            <span>{o.owner}</span>
          </div>
          <button type="button" className="cl-icon-btn" onClick={signOut} aria-label={c.auth.signOut} title={c.auth.signOut}>
            <Icon d={ICONS.logout} />
          </button>
        </div>
      )}
    </aside>
  )
}

function Topbar() {
  const { lang } = useCopy()
  const { toggle, t } = useLang()
  return (
    <header className="cl-top ow-top">
      <div className="cl-top-end">
        <span className="cl-muted cl-date">{today(lang)}</span>
        <ThemeSwitch />
        <button type="button" className="cl-chip" onClick={toggle}>{t.nav.switchTo}</button>
      </div>
    </header>
  )
}

function Body() {
  const { c } = useCopy()
  const { o } = useOwnerCopy()
  const { data, error } = useOwner()
  if (error) return <p className="cl-empty">{o.loadError}</p>
  if (!data) return <div className="cl-skeleton" aria-label={c.loading} />
  return (
    <Routes>
      <Route index element={<Applications />} />
      <Route path="clinics" element={<Clinics />} />
      <Route path="gateway" element={<Gateway />} />
    </Routes>
  )
}

function Shell() {
  return (
    <OwnerData>
      <div className="cl">
        <Sidebar />
        <div className="cl-col">
          <Topbar />
          <main className="cl-main">
            <Body />
          </main>
        </div>
      </div>
    </OwnerData>
  )
}

function SignIn({ notOwner }: { notOwner: boolean }) {
  const { c } = useCopy()
  const { o } = useOwnerCopy()
  const { toggle, t } = useLang()
  const { staff, signIn, signOut } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    const res = await signIn(email, password)
    setBusy(false)
    if (res) setErr(res === 'invalid' ? c.auth.invalid : res)
  }

  return (
    <div className="cl-login cl-signup">
      <section className="cl-login-panel">
        <div className="cl-login-lang">
          <ThemeSwitch />
          <button type="button" className="cl-chip" onClick={toggle}>{t.nav.switchTo}</button>
        </div>
        {notOwner && staff ? (
          <div className="cl-login-form">
            <Logo size={56} />
            <h1>{o.signIn.title}</h1>
            <p className="cl-err" role="alert">{o.signIn.notOwner}</p>
            <p className="cl-muted">{staff.email}</p>
            {staff.isStaff && <Link className="cl-btn cl-btn-block" to="/clinic">{o.signIn.toClinic}</Link>}
            <button type="button" className="cl-btn cl-btn-primary cl-btn-block" onClick={signOut}>{o.signIn.other}</button>
          </div>
        ) : (
          <form className="cl-login-form" onSubmit={submit}>
            <Logo size={56} />
            <h1>{o.signIn.title}</h1>
            <p className="cl-muted">{o.signIn.sub}</p>
            <label className="cl-field">
              <span>{c.auth.email}</span>
              <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
            </label>
            <label className="cl-field">
              <span>{c.auth.password}</span>
              <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
            {err && <p className="cl-err" role="alert">{err}</p>}
            <button type="submit" className="cl-btn cl-btn-primary cl-btn-block" disabled={busy}>
              {busy ? c.auth.signing : c.auth.submit}
              {!busy && <Icon d={ICONS.arrow} size={16} />}
            </button>
          </form>
        )}
      </section>
    </div>
  )
}

// the database decides who is an owner; the page only asks
function Gate() {
  const { c } = useCopy()
  const { ready, staff } = useAuth()
  const [owner, setOwner] = useState<boolean | null>(null)

  useEffect(() => {
    if (!staff || !supabase) return
    let live = true
    supabase.rpc('is_platform_owner').then(({ data }) => {
      if (live) setOwner(data === true)
    })
    return () => {
      live = false
      setOwner(null)
    }
  }, [staff?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!supabase) return <p className="cl-empty">{c.notConfigured}</p>
  if (!ready) return null
  if (!staff) return <SignIn notOwner={false} />
  if (owner === null) return <div className="cl-skeleton" aria-label={c.loading} />
  if (!owner) return <SignIn notOwner />
  return <Shell />
}

export default function OwnerApp() {
  const { o } = useOwnerCopy()
  useEffect(() => {
    document.title = o.title
  }, [o.title])
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  )
}
