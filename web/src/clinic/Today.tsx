import { Link } from 'react-router'
import { useAdminCopy } from './copy-admin'
import { useData } from './data'
import { date, digits, name, num } from './format'
import { gestWeek, type Patient } from './model'
import { Avatar, useCopy } from './ui'

const DAY = 86_400_000

/* The front desk's morning: who is due in today, who missed a visit,
   whose weekly call has not happened yet, and what the gateway holds. */

export function Today() {
  const { lang, c } = useCopy()
  const { a } = useAdminCopy()
  const t = a.today
  const { store } = useData()
  if (!store) return null

  const now = new Date()
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const end = start.getTime() + DAY
  const delivered = new Set(store.outcomes.map((o) => o.patient_id))
  const active = store.patients.filter((p) => !delivered.has(p.id) && gestWeek(p.lmp) < 41)
  const time = (iso: string) => new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', { hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

  const visits = active
    .filter((p) => p.next_visit_at && Date.parse(p.next_visit_at) >= start.getTime() && Date.parse(p.next_visit_at) < end)
    .sort((x, y) => x.next_visit_at!.localeCompare(y.next_visit_at!))

  const seenSince = (p: Patient, iso: string) => store.bp.some((b) => b.patient_id === p.id && b.source === 'clinic' && b.taken_at >= iso)
  const missed = active
    .filter((p) => p.next_visit_at && Date.parse(p.next_visit_at) < now.getTime() - 3 * DAY && !seenSince(p, p.next_visit_at))
    .sort((x, y) => x.next_visit_at!.localeCompare(y.next_visit_at!))

  // the week runs from the last call day
  const weekStart = new Date(start)
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() - store.settings.weekly_call_day + 7) % 7))
  const called = new Set(store.checkins.filter((k) => k.path === 1 && Date.parse(k.at) >= weekStart.getTime()).map((k) => k.patient_id))
  const due = active.filter((p) => p.consent_calls && !called.has(p.id))
  const queued = store.outbox.filter((o) => o.status === 'queued')

  const person = (p: Patient, meta: string) => (
    <li key={p.id}>
      <Link to={`/clinic/patients/${p.id}`} className="cl-today-person">
        <Avatar text={name(lang, p)} small />
        <span>
          <strong>{name(lang, p)}</strong>
          <span className="cl-meta">{meta}</span>
        </span>
      </Link>
    </li>
  )

  return (
    <div className="cl-page">
      <header className="cl-head">
        <div>
          <h1>{t.title}</h1>
          <p className="cl-lede">{t.sub}</p>
        </div>
      </header>

      <div className="cl-today">
        <section className="cl-card">
          <div className="cl-card-head cl-card-head-tight">
            <h2>{t.visits}</h2>
            <span className="cl-count">{num(lang, visits.length)}</span>
          </div>
          {visits.length ? (
            <ul className="cl-today-list">{visits.map((p) => person(p, `${t.at(time(p.next_visit_at!))} · ${c.patient.week(num(lang, gestWeek(p.lmp)))}`))}</ul>
          ) : <p className="cl-muted">{t.visitsNone}</p>}
        </section>

        <section className="cl-card">
          <div className="cl-card-head cl-card-head-tight">
            <h2>{t.missed}</h2>
            <span className={'cl-count' + (missed.length ? ' is-warn' : '')}>{num(lang, missed.length)}</span>
          </div>
          <p className="cl-muted cl-small">{t.missedSub}</p>
          {missed.length ? (
            <ul className="cl-today-list">{missed.map((p) => person(p, `${t.since(date(lang, p.next_visit_at!))} · ${digits(lang, p.phone)}`))}</ul>
          ) : <p className="cl-muted">{t.missedNone}</p>}
        </section>

        <section className="cl-card">
          <div className="cl-card-head cl-card-head-tight">
            <h2>{t.due}</h2>
            <span className="cl-count">{num(lang, due.length)}</span>
          </div>
          <p className="cl-muted cl-small">{t.dueSub(a.days[store.settings.weekly_call_day])}</p>
          {due.length ? (
            <ul className="cl-today-list">{due.slice(0, 12).map((p) => person(p, c.patient.week(num(lang, gestWeek(p.lmp)))))}</ul>
          ) : <p className="cl-muted">{t.dueNone}</p>}
          {due.length > 0 && <Link className="cl-btn cl-btn-sm" to="/clinic/calls">{c.calls.run}</Link>}
        </section>

        <section className="cl-card">
          <div className="cl-card-head cl-card-head-tight">
            <h2>{t.queue}</h2>
            <span className="cl-count">{num(lang, queued.length)}</span>
          </div>
          {queued.length ? (
            <ul className="cl-today-queue">
              {[...new Set(queued.map((o) => o.purpose))].map((purpose) => (
                <li key={purpose}>
                  <span>{c.outbox.purpose[purpose]}</span>
                  <span className="cl-meta">{t.queued(num(lang, queued.filter((o) => o.purpose === purpose).length))}</span>
                </li>
              ))}
            </ul>
          ) : <p className="cl-muted">{t.queueNone}</p>}
          {queued.length > 0 && <Link className="cl-btn cl-btn-sm" to="/clinic/outbox">{c.nav.outbox}</Link>}
        </section>
      </div>
    </div>
  )
}
