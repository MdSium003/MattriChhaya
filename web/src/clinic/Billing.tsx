import { useAdminCopy } from './copy-admin'
import { useData } from './data'
import { date, num } from './format'
import { useCopy } from './ui'

/* What the clinic pays, worked out from its own records: the plan, each
   month's enrolments and births here, and the amount for each month. */

export function Billing() {
  const { lang } = useCopy()
  const { a } = useAdminCopy()
  const t = a.billing
  const { store } = useData()
  const s = store!.settings
  const usage = store!.usage
  const tk = (n: number) => '৳' + num(lang, n)
  const month = new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', { month: 'long', year: 'numeric' })

  // the pilot covers the first mothers enrolled, up to its limit and end date
  let pilotLeft = s.pilot_limit
  const rows = [...usage].sort((x, y) => x.month.localeCompare(y.month)).map((u) => {
    let bill = 0
    if (s.plan === 'pilot') {
      const free = Math.min(pilotLeft, u.enrolled)
      pilotLeft -= free
      bill = (u.enrolled - free) * s.price_per_pregnancy
    } else if (s.plan === 'per_pregnancy') {
      bill = u.enrolled * s.price_per_pregnancy + u.delivered_here * s.success_fee
    } else {
      bill = s.monthly_fee + Math.max(0, u.enrolled - s.monthly_included) * s.price_per_pregnancy + u.delivered_here * s.success_fee
    }
    return { ...u, bill }
  }).reverse()
  const total = rows.reduce((x, r) => x + r.bill, 0)
  const pilotUsed = Math.min(s.pilot_limit, usage.reduce((x, u) => x + u.enrolled, 0))

  const note = s.plan === 'pilot'
    ? t.planNote.pilot(num(lang, s.pilot_limit), s.pilot_ends ? date(lang, s.pilot_ends, true) : '—')
    : s.plan === 'per_pregnancy' ? t.planNote.per_pregnancy(num(lang, s.price_per_pregnancy))
      : t.planNote.monthly(num(lang, s.monthly_fee), num(lang, s.monthly_included))

  return (
    <div className="cl-page cl-narrow">
      <header className="cl-head">
        <div>
          <h1>{t.title}</h1>
          <p className="cl-lede">{t.sub}</p>
        </div>
      </header>

      <section className="cl-card cl-plan">
        <div>
          <p className="cl-kpi-label">{t.plan}</p>
          <p className="cl-plan-name">{t.plans[s.plan]}</p>
          <p className="cl-muted">{note}</p>
          {s.plan !== 'pilot' && <p className="cl-muted cl-small">{t.success(num(lang, s.success_fee))}</p>}
        </div>
        {s.plan === 'pilot' && (
          <div className="cl-plan-meter">
            <p className="cl-small">{t.pilotUsed(num(lang, pilotUsed), num(lang, s.pilot_limit))}</p>
            <div className="cl-goal-bar"><span style={{ width: `${(pilotUsed / Math.max(1, s.pilot_limit)) * 100}%` }} /></div>
          </div>
        )}
      </section>

      <section className="cl-card cl-card-flush">
        {rows.length === 0 ? <p className="cl-empty">{t.none}</p> : (
          <div className="cl-table-wrap">
            <table className="cl-table">
              <thead>
                <tr><th>{t.month}</th><th className="cl-num">{t.enrolled}</th><th className="cl-num">{t.delivered}</th><th className="cl-num">{t.amount}</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.month}>
                    <td>{month.format(new Date(r.month + 'T00:00:00'))}</td>
                    <td className="cl-num">{num(lang, r.enrolled)}</td>
                    <td className="cl-num">{num(lang, r.delivered_here)}</td>
                    <td className="cl-num">{r.bill ? tk(r.bill) : t.free}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><td colSpan={3}>{t.total}</td><td className="cl-num"><strong>{total ? tk(total) : t.free}</strong></td></tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
      <p className="cl-muted cl-small">{t.note}</p>
    </div>
  )
}
