import { useState } from 'react'
import { Link } from 'react-router'
import { useData } from './data'
import { ago, digits, name, num } from './format'
import { Icon, ICONS, useCopy } from './ui'

/* Everything the gateway sent or placed: login codes, alerts to the
   doctor and the family, weekly calls, replies. While no provider is
   connected each one is marked simulated, so the clinic sees exactly
   what would have gone out, and to whom. */

export function Outbox() {
  const { lang, c } = useCopy()
  const o = c.outbox
  const { store } = useData()
  const [channel, setChannel] = useState<'all' | 'sms' | 'voice'>('all')
  if (!store) return null
  const byId = new Map(store.patients.map((p) => [p.id, p]))
  const rows = store.outbox.filter((x) => channel === 'all' || x.channel === channel)
  const mock = store.settings.gateway_mode === 'mock'
  const count = (ch: 'sms' | 'voice') => store.outbox.filter((x) => x.channel === ch).length

  return (
    <div className="cl-page">
      <header className="cl-head">
        <div>
          <h1>{o.title}</h1>
          <p className="cl-lede">{o.sub}</p>
        </div>
        <div className="cl-seg" role="group">
          <button type="button" aria-pressed={channel === 'all'} onClick={() => setChannel('all')}>{o.all} <span className="cl-meta">{num(lang, store.outbox.length)}</span></button>
          <button type="button" aria-pressed={channel === 'sms'} onClick={() => setChannel('sms')}>{o.sms} <span className="cl-meta">{num(lang, count('sms'))}</span></button>
          <button type="button" aria-pressed={channel === 'voice'} onClick={() => setChannel('voice')}>{o.voice} <span className="cl-meta">{num(lang, count('voice'))}</span></button>
        </div>
      </header>

      {mock && (
        <p className="cl-gateway">
          <span className="cl-gateway-dot" aria-hidden="true" />
          {o.mock}
        </p>
      )}

      <section className="cl-card cl-card-flush">
        {rows.length === 0 ? (
          <p className="cl-empty">{o.none}</p>
        ) : (
          <ul className="cl-outbox">
            {rows.map((x) => {
              const p = x.patient_id ? byId.get(x.patient_id) : undefined
              return (
                <li key={x.id}>
                  <span className={'cl-outbox-icon ' + x.channel} aria-hidden="true">
                    <Icon d={x.channel === 'voice' ? ICONS.phone : ICONS.message} size={16} />
                  </span>
                  <div className="cl-outbox-main">
                    <p className="cl-outbox-top">
                      <strong>{o.purpose[x.purpose]}</strong>
                      <span className="cl-meta">
                        {p ? <Link to={`/clinic/patients/${p.id}`}>{name(lang, p)}</Link> : null}
                        {p ? ' · ' : ''}{digits(lang, x.to_phone)}
                      </span>
                    </p>
                    <p className="cl-outbox-body">{x.body}</p>
                  </div>
                  <div className="cl-outbox-end">
                    <span className={'cl-pill ' + x.status}>{o.status[x.status]}</span>
                    <span className="cl-meta">{ago(lang, x.created_at)}</span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
