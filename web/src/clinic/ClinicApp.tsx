import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Route, Routes, useNavigate } from 'react-router'
import { useLang } from '../i18n'
import { AuthProvider, RequireStaff, useAuth } from './auth'
import { DataProvider, useData } from './data'
import { digits, name, today } from './format'
import { Avatar, Icon, ICONS, ThemeSwitch, useCopy } from './ui'
import { Dashboard } from './Dashboard'
import { PatientPage } from './PatientPage'
import { Enroll } from './Enroll'
import { CallList } from './CallList'
import { Login } from './Login'
import { Messages } from './Messages'
import { Outbox } from './Outbox'
import { Report } from './Report'
import { Today } from './Today'
import { Settings } from './Settings'
import { Team } from './Team'
import { Audit } from './Audit'
import { Billing } from './Billing'
import { Signup } from './Signup'
import { LiveAlerts, NotifyButton } from './LiveAlerts'
import { useAdminCopy } from './copy-admin'
import { aspirinDue } from './model'
import { Logo } from '../components/Logo'
import './clinic.css'

function Sidebar() {
  const { c } = useCopy()
  const { a } = useAdminCopy()
  const { staff, signOut } = useAuth()
  const { store } = useData()
  const openAlerts = store?.alerts.filter((a) => a.status === 'open').length ?? 0
  const toCall = store?.patients.filter((p) => p.dropout_risk >= 0.4).length ?? 0
  const newMsgs = store ? new Set(store.messages.filter((m) => m.sender === 'mother' && !m.read_at).map((m) => m.patient_id)).size : 0
  const aspirin = store ? store.patients.filter((p) => aspirinDue(p, store.decisions)).length : 0
  const { lang } = useLang()
  const n = (v: number) => (v ? digits(lang, String(v)) : '')
  return (
    <aside className="cl-side">
      <a className="cl-brand" href="/">
        <Logo size={28} />
        <span>মাতৃছায়া</span>
      </a>
      <nav className="cl-nav" aria-label="Clinic">
        <NavLink to="/clinic" end>
          <Icon d={ICONS.grid} />
          <span>{c.nav.dashboard}</span>
          <em>{n(openAlerts + aspirin)}</em>
        </NavLink>
        <NavLink to="/clinic/today">
          <Icon d={ICONS.today} />
          <span>{a.nav.today}</span>
        </NavLink>
        <NavLink to="/clinic/calls">
          <Icon d={ICONS.phone} />
          <span>{c.nav.calls}</span>
          <em>{n(toCall)}</em>
        </NavLink>
        <NavLink to="/clinic/messages">
          <Icon d={ICONS.message} />
          <span>{c.nav.messages}</span>
          <em className={newMsgs ? 'is-new' : undefined}>{n(newMsgs)}</em>
        </NavLink>
        <NavLink to="/clinic/enroll">
          <Icon d={ICONS.userPlus} />
          <span>{c.nav.enroll}</span>
        </NavLink>
        <NavLink to="/clinic/report">
          <Icon d={ICONS.chart} />
          <span>{c.nav.report}</span>
        </NavLink>
        <NavLink to="/clinic/outbox">
          <Icon d={ICONS.send} />
          <span>{c.nav.outbox}</span>
        </NavLink>
        <p className="cl-nav-group">{a.nav.group}</p>
        <NavLink to="/clinic/settings">
          <Icon d={ICONS.settings} />
          <span>{a.nav.settings}</span>
        </NavLink>
        <NavLink to="/clinic/team">
          <Icon d={ICONS.users} />
          <span>{a.nav.team}</span>
        </NavLink>
        {staff?.role === 'admin' && (
          <NavLink to="/clinic/audit">
            <Icon d={ICONS.log} />
            <span>{a.nav.audit}</span>
          </NavLink>
        )}
        <NavLink to="/clinic/billing">
          <Icon d={ICONS.receipt} />
          <span>{a.nav.billing}</span>
        </NavLink>
      </nav>
      {staff && (
        <div className="cl-me">
          <Avatar text={staff.name} />
          <div>
            <strong>{staff.name}</strong>
            <span>{[staff.title, staff.clinic || (store ? (lang === 'bn' ? store.settings.clinic_name_bn : store.settings.clinic_name_en) : '')].filter(Boolean).join(' · ')}</span>
          </div>
          <button type="button" className="cl-icon-btn" onClick={signOut} aria-label={c.auth.signOut} title={c.auth.signOut}>
            <Icon d={ICONS.logout} />
          </button>
        </div>
      )}
    </aside>
  )
}

function Search() {
  const { lang, c } = useCopy()
  const { store } = useData()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  // "/" jumps to search from anywhere
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes(t.tagName)) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const hits = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    if (!s || !store) return []
    return store.patients.filter((p) => p.name_bn.includes(q.trim()) || p.name_en.toLowerCase().includes(s) || p.phone.includes(s)).slice(0, 6)
  }, [q, store])

  const go = (id: string) => {
    setQ('')
    setOpen(false)
    input.current?.blur()
    nav(`/clinic/patients/${id}`)
  }

  return (
    <div className="cl-search">
      <Icon d={ICONS.search} />
      <input
        ref={input}
        value={q}
        placeholder={c.search}
        aria-label={c.search}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && hits[0]) go(hits[0].id)
          if (e.key === 'Escape') input.current?.blur()
        }}
      />
      <kbd>/</kbd>
      {open && q.trim() && (
        <ul className="cl-hits" role="listbox">
          {hits.length === 0 && <li className="cl-muted">{c.noResults}</li>}
          {hits.map((p) => (
            <li key={p.id}>
              <button type="button" onMouseDown={() => go(p.id)}>
                <Avatar text={name(lang, p)} small />
                <span>{name(lang, p)}</span>
                <span className="cl-muted">{digits(lang, p.phone)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Topbar() {
  const { lang } = useCopy()
  const { toggle, t } = useLang()
  return (
    <header className="cl-top">
      <Search />
      <div className="cl-top-end">
        <span className="cl-muted cl-date">{today(lang)}</span>
        <NotifyButton />
        <ThemeSwitch />
        <button type="button" className="cl-chip" onClick={toggle}>
          {t.nav.switchTo}
        </button>
      </div>
    </header>
  )
}

function Body() {
  const { c } = useCopy()
  const { store, error } = useData()
  if (error) return <p className="cl-empty">{error === 'not-configured' ? c.notConfigured : c.loadError}</p>
  if (!store) return <div className="cl-skeleton" aria-label={c.loading} />
  return (
    <Routes>
      <Route index element={<Dashboard />} />
      <Route path="patients/:id" element={<PatientPage />} />
      <Route path="enroll" element={<Enroll />} />
      <Route path="calls" element={<CallList />} />
      <Route path="messages" element={<Messages />} />
      <Route path="report" element={<Report />} />
      <Route path="outbox" element={<Outbox />} />
      <Route path="today" element={<Today />} />
      <Route path="settings" element={<Settings />} />
      <Route path="team" element={<Team />} />
      <Route path="audit" element={<Audit />} />
      <Route path="billing" element={<Billing />} />
    </Routes>
  )
}

function Shell() {
  return (
    <DataProvider>
      <div className="cl">
        <Sidebar />
        <div className="cl-col">
          <Topbar />
          <main className="cl-main">
            <Body />
          </main>
          <LiveAlerts />
        </div>
      </div>
    </DataProvider>
  )
}

export default function ClinicApp() {
  const { lang } = useLang()
  useEffect(() => {
    document.title = lang === 'bn' ? 'মাতৃছায়া · ক্লিনিক' : 'Mattrichaya · Clinic'
  }, [lang])
  return (
    <AuthProvider>
      <Routes>
        <Route path="login" element={<Login />} />
        <Route path="signup" element={<Signup />} />
        <Route
          path="*"
          element={
            <RequireStaff>
              <Shell />
            </RequireStaff>
          }
        />
      </Routes>
    </AuthProvider>
  )
}
