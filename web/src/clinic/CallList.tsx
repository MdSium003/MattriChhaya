import { useState } from 'react'
import { Link } from 'react-router'
import { useData } from './data'
import { ago, digits, name, num, pct, village } from './format'
import { gestWeek } from './model'
import { Avatar, Icon, ICONS, useCopy } from './ui'

const HIGH = 0.4

export function CallList() {
  const { lang, c } = useCopy()
  const { store } = useData()
  const [filter, setFilter] = useState<'all' | 'high'>('high')
  // called today is kept for this visit only: a showcase, not a record
  const [called, setCalled] = useState<Set<string>>(new Set())
  if (!store) return null

  const list = store.patients
    .filter((p) => gestWeek(p.lmp) < 42)
    .filter((p) => filter === 'all' || p.dropout_risk >= HIGH)
    .sort((a, b) => b.dropout_risk - a.dropout_risk)
  const highCount = store.patients.filter((p) => p.dropout_risk >= HIGH).length

  return (
    <div className="cl-page">
      <header className="cl-head">
        <div>
          <h1>{c.calls.title}</h1>
          <p className="cl-lede">{c.calls.sub}</p>
        </div>
        <div className="cl-seg" role="group">
          <button type="button" aria-pressed={filter === 'high'} onClick={() => setFilter('high')}>
            {c.calls.filter.high} <span className="cl-meta">{num(lang, highCount)}</span>
          </button>
          <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
            {c.calls.filter.all} <span className="cl-meta">{num(lang, store.patients.length)}</span>
          </button>
        </div>
      </header>

      <section className="cl-card cl-card-flush">
        <div className="cl-card-head">
          <h2>{c.calls.cols.chance}</h2>
        </div>
        <div className="cl-table-wrap">
          <table className="cl-table cl-calls">
            <thead>
              <tr>
                <th>{c.calls.cols.patient}</th>
                <th>{c.calls.cols.week}</th>
                <th>{c.calls.cols.chance}</th>
                <th>{c.calls.cols.why}</th>
                <th>{c.calls.cols.last}</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const done = called.has(p.id)
                return (
                  <tr key={p.id} className={done ? 'is-done' : undefined}>
                    <td>
                      <div className="cl-person">
                        <Avatar text={name(lang, p)} />
                        <div>
                          <Link to={`/clinic/patients/${p.id}`} className="cl-who">{name(lang, p)}</Link>
                          <span className="cl-meta">{village(lang, p.village)} · {digits(lang, p.phone)}</span>
                        </div>
                      </div>
                    </td>
                    <td className="cl-num">{num(lang, gestWeek(p.lmp))}</td>
                    <td>
                      <span className="cl-chance">
                        <span className="cl-bar" aria-hidden="true">
                          <span style={{ width: `${p.dropout_risk * 100}%` }} className={p.dropout_risk >= HIGH ? 'lead' : undefined} />
                        </span>
                        <span className="cl-num">{pct(lang, p.dropout_risk)}</span>
                      </span>
                    </td>
                    <td className="cl-why">{p.dropout_reasons.map((r) => c.dropout[r] ?? r).join(', ') || '—'}</td>
                    <td className="cl-nowrap cl-muted">{p.last_contact_at ? ago(lang, p.last_contact_at) : c.calls.never}</td>
                    <td className="cl-row-act">
                      {p.is_demo ? (
                        <button
                          type="button"
                          className="cl-btn cl-btn-sm"
                          disabled={done}
                          onClick={() => setCalled((s) => new Set(s).add(p.id))}
                        >
                          {done ? c.calls.done : lang === 'bn' ? 'কল সিমুলেশন' : 'Simulate call'}
                        </button>
                      ) : (
                        <a className="cl-btn cl-btn-sm cl-btn-primary" href={'tel:+88' + p.phone.replace(/^(\+?88)/, '')}>
                          <Icon d={ICONS.phone} size={16} />
                          {c.calls.call}
                        </a>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
