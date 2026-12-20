import { Link } from 'react-router'
import { useData } from './data'
import { date, name, num, pct } from './format'
import { gestWeek } from './model'
import { useCopy } from './ui'

const HOUR = 3_600_000

/* The pilot's four measures, as the clinic owner sees them each week:
   each with its target, and the count behind the percentage. */

type Kpi = { label: string; value: string; share: number; target: number; targetText: string; basis: string; good: boolean }

export function Report() {
  const { lang, c } = useCopy()
  const r = c.report
  const { store } = useData()
  if (!store) return null
  const byId = new Map(store.patients.map((p) => [p.id, p]))

  // 1. four or more antenatal contacts, among mothers who have delivered
  const delivered = store.outcomes.map((o) => o.patient_id)
  const visits = (id: string) => store.bp.filter((b) => b.patient_id === id && b.source === 'clinic').length
  const anc4 = delivered.filter((id) => visits(id) >= 4).length
  const anc = delivered.length ? anc4 / delivered.length : 0

  // 2. high-risk mothers flagged before 16 weeks, and of those, aspirin considered
  const high = store.patients.filter((p) => p.risk_level === 'high')
  const early = high.filter((p) => gestWeek(p.lmp, Date.parse(p.enrolled_at)) < 16)
  const earlyShare = high.length ? early.length / high.length : 0
  const reviewed = early.filter((p) => store.decisions.some((d) => d.patient_id === p.id && d.kind === 'aspirin')).length

  // 3. red alert to action: the time from the alert to the first call or referral
  const handled = store.alerts.filter((a) => a.level === 'red' && a.handled_at && a.status !== 'open')
  const hours = handled.map((a) => (Date.parse(a.handled_at!) - Date.parse(a.created_at)) / HOUR).filter((h) => h >= 0).sort((a, b) => a - b)
  const median = hours.length ? hours[Math.floor(hours.length / 2)] : 0
  const within = hours.filter((h) => h <= 4).length

  // 4. births kept at the clinic
  const here = store.outcomes.filter((o) => o.place === 'this_clinic').length
  const kept = store.outcomes.length ? here / store.outcomes.length : 0

  const kpis: Kpi[] = [
    { label: r.anc, value: pct(lang, anc), share: anc, target: 0.55, targetText: r.ancTarget, basis: r.of(num(lang, anc4), num(lang, delivered.length), r.deliveredUnit), good: anc >= 0.55 },
    { label: r.early, value: pct(lang, earlyShare), share: earlyShare, target: 0.8, targetText: r.earlyTarget, basis: r.of(num(lang, early.length), num(lang, high.length), r.highUnit), good: earlyShare >= 0.8 },
    {
      label: r.response, value: hours.length ? r.hours(num(lang, median, median < 10 ? 1 : 0)) : '—', share: hours.length ? within / hours.length : 0, target: 1,
      targetText: r.responseTarget, basis: r.within(num(lang, within), num(lang, hours.length)), good: hours.length > 0 && median <= 4,
    },
    { label: r.kept, value: pct(lang, kept), share: kept, target: 0.7, targetText: r.keptTarget, basis: r.of(num(lang, here), num(lang, store.outcomes.length), r.birthUnit), good: kept >= 0.7 },
  ]

  return (
    <div className="cl-page">
      <header className="cl-head">
        <div>
          <p className="cl-eyebrow">{lang === 'bn' ? store.settings.clinic_name_bn : store.settings.clinic_name_en}</p>
          <h1>{r.title}</h1>
          <p className="cl-lede">{r.sub}</p>
        </div>
      </header>

      <section className="cl-report">
        {kpis.map((k) => (
          <article key={k.label} className="cl-card cl-goal">
            <p className="cl-kpi-label">{k.label}</p>
            <p className={'cl-goal-value' + (k.good ? ' is-good' : '')}>{k.value}</p>
            <div className="cl-goal-bar" aria-hidden="true">
              <span style={{ width: `${Math.min(100, k.share * 100)}%` }} />
              {k.target < 1 && <i style={{ left: `${k.target * 100}%` }} />}
            </div>
            <p className="cl-goal-foot">
              <span>{k.basis}</span>
              <span>{k.targetText}</span>
            </p>
          </article>
        ))}
      </section>

      <div className="cl-grid">
        <section className="cl-card cl-card-flush">
          <div className="cl-card-head">
            <h2>{r.births}</h2>
            <p className="cl-muted">{r.birthsSub}</p>
          </div>
          {store.outcomes.length === 0 ? (
            <p className="cl-empty">{r.noBirths}</p>
          ) : (
            <div className="cl-table-wrap">
              <table className="cl-table">
                <thead>
                  <tr><th>{c.dash.cols.patient}</th><th>{r.cols.date}</th><th>{r.cols.place}</th><th>{r.cols.mode}</th><th>{r.cols.visits}</th></tr>
                </thead>
                <tbody>
                  {[...store.outcomes].sort((a, b) => b.delivered_on.localeCompare(a.delivered_on)).map((o) => {
                    const p = byId.get(o.patient_id)
                    if (!p) return null
                    return (
                      <tr key={o.patient_id}>
                        <td><Link className="cl-who" to={`/clinic/patients/${p.id}`}>{name(lang, p)}</Link></td>
                        <td className="cl-nowrap cl-muted">{date(lang, o.delivered_on, true)}</td>
                        <td>{c.outcomeForm.place[o.place]}</td>
                        <td>{c.outcomeForm.mode[o.mode]}</td>
                        <td className="cl-num">{num(lang, visits(p.id))}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <aside className="cl-card">
          <div className="cl-card-head cl-card-head-tight">
            <h2>{r.aspirin}</h2>
            <p className="cl-muted">{r.aspirinSub}</p>
          </div>
          <p className="cl-score">
            <strong>{num(lang, reviewed)}</strong>
            <span className="cl-muted">/ {num(lang, early.length)}</span>
          </p>
          <div className="cl-meter" aria-hidden="true"><span style={{ width: `${early.length ? (reviewed / early.length) * 100 : 0}%` }} /></div>
          <p className="cl-muted cl-small">{r.aspirinNote}</p>
        </aside>
      </div>
      <p className="cl-muted cl-small">{r.method}</p>
    </div>
  )
}
