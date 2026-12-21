import { useState, type FormEvent } from 'react'
import { monthlyBills, thisMonth, type Terms } from '../clinic/bills'
import { date, num } from '../clinic/format'
import { Icon, ICONS } from '../clinic/ui'
import type { Lang } from '../content'
import { useOwnerCopy } from './copy'
import { useOwner, type OwnerClinic } from './data'

const DAY = 86_400_000
const PLANS: Terms['plan'][] = ['pilot', 'per_pregnancy', 'monthly']

type Tone = 'calm' | 'good' | 'amber' | 'red'

// what the clinic owes and where its plan stands, from its own usage and payments
function account(c: OwnerClinic) {
  const rows = monthlyBills(c, c.usage)
  const cur = thisMonth()
  const month = rows.find((r) => r.month === cur)?.bill ?? 0
  const billed = rows.reduce((x, r) => x + r.bill, 0)
  const owed = rows.filter((r) => r.month < cur).reduce((x, r) => x + r.bill, 0)
  const due = Math.max(0, owed - c.paid)
  const enrolled = c.usage.reduce((x, u) => x + u.enrolled, 0)
  const daysLeft = c.pilot_ends ? Math.ceil((new Date(c.pilot_ends + 'T23:59:59+06:00').getTime() - Date.now()) / DAY) : null
  return { month, billed, due, enrolled, daysLeft }
}

function status(o: ReturnType<typeof useOwnerCopy>['o'], lang: Lang, c: OwnerClinic, x: ReturnType<typeof account>): { tone: Tone; text: string } {
  const s = o.clinics.status
  const tk = (n: number) => '৳' + num(lang, n)
  if (x.due > 0) return { tone: 'red', text: s.due(tk(x.due)) }
  if (c.plan === 'pilot') {
    if (x.daysLeft !== null && x.daysLeft < 0) return { tone: 'amber', text: s.pilotEnded }
    if (x.enrolled >= c.pilot_limit) return { tone: 'amber', text: s.pilotFull }
    if (x.daysLeft !== null && x.daysLeft <= 14) return { tone: 'amber', text: s.pilotSoon(num(lang, x.daysLeft)) }
    return { tone: 'calm', text: x.daysLeft !== null ? s.pilotLeft(num(lang, x.daysLeft), '') : o.clinics.plans.pilot }
  }
  return { tone: 'good', text: s.paid }
}

export function Clinics() {
  const { o, lang } = useOwnerCopy()
  const t = o.clinics
  const { data } = useOwner()
  const [open, setOpen] = useState<string | null>(null)
  const clinics = data!.clinics
  const chosen = clinics.find((c) => c.id === open)
  const accounts = new Map(clinics.map((c) => [c.id, account(c)]))
  const tk = (n: number) => '৳' + num(lang, n)
  const sum = (f: (c: OwnerClinic) => number) => clinics.reduce((x, c) => x + f(c), 0)

  return (
    <div className="cl-page">
      <header className="cl-head">
        <div>
          <h1>{t.title}</h1>
          <p className="cl-lede">{t.sub}</p>
        </div>
      </header>

      <section className="cl-kpis">
        <div className="cl-kpi">
          <p className="cl-kpi-label">{t.kpi.clinics}</p>
          <p className="cl-kpi-value">{num(lang, clinics.length)}</p>
          <p className="cl-kpi-sub">{t.kpiSub.clinics(num(lang, clinics.filter((c) => c.gateway_mode === 'live').length))}</p>
        </div>
        <div className="cl-kpi">
          <p className="cl-kpi-label">{t.kpi.ongoing}</p>
          <p className="cl-kpi-value">{num(lang, sum((c) => c.ongoing))}</p>
          <p className="cl-kpi-sub">{t.kpiSub.ongoing(num(lang, sum((c) => c.mothers)))}</p>
        </div>
        <div className="cl-kpi">
          <p className="cl-kpi-label">{t.kpi.month}</p>
          <p className="cl-kpi-value">{tk(sum((c) => accounts.get(c.id)!.month))}</p>
          <p className="cl-kpi-sub">{t.kpiSub.month}</p>
        </div>
        <div className="cl-kpi">
          <p className="cl-kpi-label">{t.kpi.due}</p>
          <p className={'cl-kpi-value' + (sum((c) => accounts.get(c.id)!.due) ? ' is-red' : '')}>{tk(sum((c) => accounts.get(c.id)!.due))}</p>
          <p className="cl-kpi-sub">{t.kpiSub.due}</p>
        </div>
      </section>

      <section className="cl-card cl-card-flush">
        {clinics.length === 0 ? <p className="cl-empty">{t.none}</p> : (
          <div className="cl-table-wrap">
            <table className="cl-table ow-table">
              <thead>
                <tr>
                  <th>{t.clinic}</th>
                  <th className="cl-num">{t.mothers}</th>
                  <th className="cl-num">{t.red}</th>
                  <th>{t.plan}</th>
                  <th>{t.billing}</th>
                  <th aria-label={t.manage} />
                </tr>
              </thead>
              <tbody>
                {clinics.map((c) => {
                  const x = accounts.get(c.id)!
                  const st = status(o, lang, c, x)
                  const isOpen = open === c.id
                  return (
                      <tr key={c.id} className={isOpen ? 'is-open' : undefined}>
                        <td>
                          <strong>{lang === 'bn' ? c.clinic_name_bn : c.clinic_name_en}</strong>
                          <span className="cl-meta ow-sub">
                            <span className={'ow-mode ' + c.gateway_mode}>{c.gateway_mode === 'live' ? t.live : t.test}</span>
                            {' · '}
                            {c.admins[0] ?? (c.invited[0] ? t.invited(c.invited[0]) : t.noAdmin)}
                          </span>
                        </td>
                        <td className="cl-num">
                          {num(lang, c.ongoing)}
                          <span className="cl-meta ow-sub">{t.of(num(lang, c.mothers))}</span>
                        </td>
                        <td className="cl-num">{c.open_red ? <span className="ow-red">{num(lang, c.open_red)}</span> : <span className="cl-muted">{num(lang, 0)}</span>}</td>
                        <td>
                          {t.plans[c.plan]}
                          {c.plan === 'pilot' && <span className="cl-meta ow-sub">{t.used(num(lang, Math.min(x.enrolled, c.pilot_limit)), num(lang, c.pilot_limit))}</span>}
                        </td>
                        <td>
                          <span className={'cl-level ' + st.tone}><span className="cl-dot" aria-hidden="true" />{st.text}</span>
                          <span className="cl-meta ow-sub">{t.thisMonth}: {x.month ? tk(x.month) : t.free}</span>
                        </td>
                        <td className="cl-num">
                          <button type="button" className="cl-btn cl-btn-sm" aria-expanded={isOpen} onClick={() => {
                              setOpen(isOpen ? null : c.id)
                              if (!isOpen) requestAnimationFrame(() => document.getElementById('ow-manage')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
                            }}>
                            {isOpen ? t.close : t.manage}
                          </button>
                        </td>
                      </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {chosen && (
        <section className="cl-card" id="ow-manage">
          <div className="cl-card-head cl-card-head-tight">
            <h2>{lang === 'bn' ? chosen.clinic_name_bn : chosen.clinic_name_en}</h2>
            <button type="button" className="cl-btn cl-btn-sm" onClick={() => setOpen(null)}>{t.close}</button>
          </div>
          <Manage key={chosen.id} clinic={chosen} billed={accounts.get(chosen.id)!.billed} />
        </section>
      )}
    </div>
  )
}

function Manage({ clinic: c, billed }: { clinic: OwnerClinic; billed: number }) {
  const { o, lang } = useOwnerCopy()
  const t = o.clinics
  const { setPlan, recordPayment } = useOwner()
  const [plan, setP] = useState(c.plan)
  const [ends, setEnds] = useState(c.pilot_ends ?? '')
  const [planState, setPlanState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [payState, setPayState] = useState<'idle' | 'busy' | 'done' | 'failed' | 'bad'>('idle')
  const tk = (n: number) => '৳' + num(lang, n)

  const savePlan = async (e: FormEvent) => {
    e.preventDefault()
    setPlanState('busy')
    try {
      await setPlan(c.id, plan, ends || null)
      setPlanState('done')
    } catch {
      setPlanState('failed')
    }
  }
  const pay = async (e: FormEvent) => {
    e.preventDefault()
    const n = Math.round(Number(amount.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))))
    if (!Number.isFinite(n) || n < 1 || n > 10_000_000) return setPayState('bad')
    setPayState('busy')
    try {
      await recordPayment(c.id, n, note)
      setAmount('')
      setNote('')
      setPayState('done')
    } catch {
      setPayState('failed')
    }
  }

  return (
    <div className="ow-manage">
      <form onSubmit={savePlan}>
        <h3>{t.terms}</h3>
        <div className="cl-fields">
          <label>
            {t.plan}
            <select value={plan} onChange={(e) => { setP(e.target.value as Terms['plan']); setPlanState('idle') }}>
              {PLANS.map((p) => <option key={p} value={p}>{t.plans[p]}</option>)}
            </select>
          </label>
          <label>
            {t.pilotEnds}
            <input type="date" value={ends} onChange={(e) => { setEnds(e.target.value); setPlanState('idle') }} />
          </label>
        </div>
        <div className="cl-actions">
          <button type="submit" className="cl-btn cl-btn-sm" disabled={planState === 'busy'}>{t.savePlan}</button>
          {planState === 'done' && <span className="cl-ai-ok" role="status"><Icon d={ICONS.check} size={14} />{t.saved}</span>}
          {planState === 'failed' && <span className="cl-err" role="alert">{o.failed}</span>}
        </div>
      </form>

      <form onSubmit={pay} noValidate>
        <h3>{t.payment}</h3>
        <p className="cl-muted cl-small">
          {t.billedTotal(tk(billed))} · {c.paid ? t.paidTotal(tk(c.paid)) : t.never}
          {c.last_paid_on && <> · {t.lastPaid(date(lang, c.last_paid_on, true))}</>}
        </p>
        <div className="cl-fields">
          <label>
            {t.amount}
            <input inputMode="numeric" value={amount} onChange={(e) => { setAmount(e.target.value); setPayState('idle') }} />
          </label>
          <label>
            {t.note}
            <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
        <div className="cl-actions">
          <button type="submit" className="cl-btn cl-btn-sm cl-btn-primary" disabled={payState === 'busy'}>{t.record}</button>
          {payState === 'done' && <span className="cl-ai-ok" role="status"><Icon d={ICONS.check} size={14} />{t.recorded}</span>}
          {payState === 'bad' && <span className="cl-err" role="alert">{t.amountErr}</span>}
          {payState === 'failed' && <span className="cl-err" role="alert">{o.failed}</span>}
        </div>
      </form>
    </div>
  )
}
