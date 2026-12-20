import { Link, useNavigate } from 'react-router'
import { useData } from './data'
import { ago, digits, name, num, pct } from './format'
import { aspirinDue, gestWeek, type Path } from './model'
import { TrendChart, type Point } from './TrendChart'
import { Avatar, Icon, ICONS, Level, PathTag, Status, useCopy } from './ui'

const DAY = 86_400_000
const WEEK = 7 * DAY

export function Dashboard() {
  const { lang, c } = useCopy()
  const { store } = useData()
  const nav = useNavigate()
  if (!store) return null
  const now = Date.now()
  const byId = new Map(store.patients.map((p) => [p.id, p]))

  // the four figures
  const active = store.patients.filter((p) => gestWeek(p.lmp, now) < 42)
  const newThisMonth = store.patients.filter((p) => now - new Date(p.enrolled_at).getTime() < 30 * DAY).length
  const open = store.alerts.filter((a) => a.status === 'open')
  const openRed = open.filter((a) => a.level === 'red').length
  const weekly = (from: number) => {
    const calls = store.checkins.filter((k) => {
      const age = now - new Date(k.at).getTime()
      return k.path === 1 && age >= from && age < from + WEEK
    })
    return { v: calls.length ? calls.filter((k) => k.outcome === 'answered').length / calls.length : 0, n: calls.length }
  }
  const reach = weekly(0).v
  const diff = Math.round((reach - weekly(WEEK).v) * 100)
  const diffText = (diff > 0 ? '+' : diff < 0 ? '−' : '±') + num(lang, Math.abs(diff)) + (lang === 'bn' ? ' পয়েন্ট' : ' pts')
  const early = store.patients.filter((p) => p.risk_level === 'high' && gestWeek(p.lmp, new Date(p.enrolled_at).getTime()) < 16).length
  const aspirin = store.patients.filter((p) => aspirinDue(p, store.decisions, now))

  // twelve weeks of the weekly call, oldest first
  const trend: Point[] = Array.from({ length: 12 }, (_, i) => {
    const from = (11 - i) * WEEK
    const w = weekly(from)
    return { at: new Date(now - from).toISOString(), v: w.v, n: w.n }
  })

  // open ones first, red before amber, then newest
  const recent = store.alerts
    .filter((a) => now - new Date(a.created_at).getTime() < 14 * DAY)
    .sort(
      (a, b) =>
        Number(b.status === 'open') - Number(a.status === 'open') ||
        (a.status === 'open' ? Number(b.level === 'red') - Number(a.level === 'red') : 0) ||
        b.created_at.localeCompare(a.created_at),
    )
  const month = store.alerts.filter((a) => now - new Date(a.created_at).getTime() < 30 * DAY)
  const paths: (Path | null)[] = [1, 2, 3, null]
  const counts = paths.map((p) => month.filter((a) => a.path === p).length)
  const max = Math.max(1, ...counts)

  return (
    <div className="cl-page">
      <header className="cl-head">
        <div>
          <p className="cl-eyebrow">{lang === 'bn' ? store.settings.clinic_name_bn : store.settings.clinic_name_en}</p>
          <h1>{c.dash.title}</h1>
        </div>
      </header>

      <section className="cl-kpis">
        <div className="cl-kpi">
          <p className="cl-kpi-label">{c.dash.kpi.active}</p>
          <p className="cl-kpi-value">{num(lang, active.length)}</p>
          <p className="cl-kpi-sub">{c.dash.kpi.activeSub(num(lang, newThisMonth))}</p>
        </div>
        <div className="cl-kpi">
          <p className="cl-kpi-label">{c.dash.kpi.red}</p>
          <p className={'cl-kpi-value' + (openRed ? ' is-red' : '')}>{num(lang, openRed)}</p>
          <p className="cl-kpi-sub">{c.dash.kpi.redSub(num(lang, open.length - openRed))}</p>
        </div>
        <div className="cl-kpi">
          <p className="cl-kpi-label">{c.dash.kpi.reach}</p>
          <p className="cl-kpi-value">{pct(lang, reach)}</p>
          <p className="cl-kpi-sub">
            <span className={'cl-delta' + (diff > 0 ? ' up' : '')}>{c.dash.kpi.reachSub(diffText)}</span>
          </p>
        </div>
        <div className="cl-kpi">
          <p className="cl-kpi-label">{c.dash.kpi.early}</p>
          <p className="cl-kpi-value">{num(lang, early)}</p>
          <p className="cl-kpi-sub">{c.dash.kpi.earlySub}</p>
        </div>
      </section>

      {aspirin.length > 0 && (
        <section className="cl-care cl-care-list">
          <span className="cl-care-icon" aria-hidden="true"><Icon d={ICONS.pill} size={16} /></span>
          <p>
            <strong>{c.aspirin.due(num(lang, aspirin.length))}</strong>
            <span className="cl-care-people">
              {aspirin.map((p) => (
                <Link key={p.id} to={`/clinic/patients/${p.id}`}>
                  {name(lang, p)} <span className="cl-meta">{c.patient.week(num(lang, gestWeek(p.lmp, now)))}</span>
                </Link>
              ))}
            </span>
          </p>
        </section>
      )}

      <div className="cl-grid">
        <section className="cl-card">
          <div className="cl-card-head cl-card-head-tight">
            <h2>{c.dash.trend}</h2>
            <p className="cl-muted">{c.dash.trendSub}</p>
          </div>
          <TrendChart points={trend} label={c.dash.trend} />
        </section>

        <aside className="cl-card">
          <div className="cl-card-head cl-card-head-tight">
            <h2>{c.dash.sources}</h2>
            <p className="cl-muted">{c.dash.sourcesSub}</p>
          </div>
          <ul className="cl-bars">
            {paths.map((p, i) => (
              <li key={String(p)}>
                <div className="cl-bars-row">
                  <PathTag path={p} />
                  <strong>{num(lang, counts[i])}</strong>
                </div>
                <div className="cl-bar" aria-hidden="true">
                  <span style={{ width: `${(counts[i] / max) * 100}%` }} className={counts[i] === max ? 'lead' : undefined} />
                </div>
              </li>
            ))}
          </ul>
        </aside>
      </div>

      <section className="cl-card cl-card-flush">
        <div className="cl-card-head">
          <h2>{c.dash.alerts}</h2>
          <p className="cl-muted">{c.dash.alertsSub}</p>
        </div>
        {recent.length === 0 ? (
          <p className="cl-empty">{c.dash.none}</p>
        ) : (
          <div className="cl-table-wrap">
            <table className="cl-table">
              <thead>
                <tr>
                  <th>{c.dash.cols.patient}</th>
                  <th>{c.dash.cols.level}</th>
                  <th>{c.dash.cols.said}</th>
                  <th>{c.dash.cols.path}</th>
                  <th>{c.dash.cols.when}</th>
                  <th>{c.dash.cols.status}</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((a) => {
                  const p = byId.get(a.patient_id)
                  if (!p) return null
                  const said = a.symptoms.length ? a.symptoms.map((s) => c.symptom[s] ?? s).join(', ') : c.dash.clinicBp
                  return (
                    <tr key={a.id} onClick={() => nav(`/clinic/patients/${p.id}`)}>
                      <td>
                        <div className="cl-person">
                          <Avatar text={name(lang, p)} />
                          <div>
                            <Link to={`/clinic/patients/${p.id}`} className="cl-who" onClick={(e) => e.stopPropagation()}>
                              {name(lang, p)}
                            </Link>
                            <span className="cl-meta">{c.patient.week(num(lang, gestWeek(p.lmp, new Date(a.created_at).getTime())))}</span>
                          </div>
                        </div>
                      </td>
                      <td><Level level={a.level} /></td>
                      <td className="cl-said">
                        {said}
                        {a.bp && <span className="cl-meta">BP {digits(lang, a.bp)}</span>}
                      </td>
                      <td><PathTag path={a.path} /></td>
                      <td className="cl-nowrap cl-muted">{ago(lang, a.created_at, now)}</td>
                      <td><Status status={a.status} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
