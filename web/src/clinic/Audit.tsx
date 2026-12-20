import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from './auth'
import { useAdminCopy } from './copy-admin'
import { useData } from './data'
import { name } from './format'
import type { AuditEntry } from './model'
import { useCopy } from './ui'

// the fields worth showing in a change; the rest are bookkeeping
const HIDDEN = new Set(['id', 'clinic_id', 'patient_id', 'created_at', 'handled_by', 'handled_at', 'decided_by', 'recorded_by', 'sent_by', 'model_signs'])

export function Audit() {
  const { lang } = useCopy()
  const { a } = useAdminCopy()
  const t = a.audit
  const { store, audit } = useData()
  const { staff } = useAuth()
  const [rows, setRows] = useState<AuditEntry[] | null>(null)
  const [more, setMore] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    audit().then((r) => { setRows(r); setMore(r.length === 100) }).catch(() => setFailed(true))
  }, [audit])

  if (staff?.role !== 'admin') return <p className="cl-empty">{a.adminOnly}</p>
  const byId = new Map(store!.patients.map((p) => [p.id, p]))
  const when = new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  const show = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))

  const older = async () => {
    const last = rows?.at(-1)?.id
    const r = await audit(last)
    setRows((x) => [...(x ?? []), ...r])
    setMore(r.length === 100)
  }

  return (
    <div className="cl-page">
      <header className="cl-head">
        <div>
          <h1>{t.title}</h1>
          <p className="cl-lede">{t.sub}</p>
        </div>
      </header>
      <section className="cl-card cl-card-flush">
        {failed ? <p className="cl-empty">{a.failed}</p> : !rows ? <div className="cl-skeleton" /> : rows.length === 0 ? <p className="cl-empty">{t.none}</p> : (
          <ul className="cl-audit">
            {rows.map((r) => {
              const p = r.patient_id ? byId.get(r.patient_id) : undefined
              const changes = r.action === 'update' && r.changes
                ? Object.entries(r.changes).filter(([k]) => !HIDDEN.has(k)) as [string, [unknown, unknown]][]
                : []
              return (
                <li key={r.id}>
                  <time className="cl-meta" dateTime={r.at}>{when.format(new Date(r.at))}</time>
                  <span className="cl-audit-main">
                    <span>
                      <strong>{r.actor_email ?? t.system}</strong>
                      {' · '}{t.actions[r.action] ?? r.action}{r.action !== 'erase' && <> · {t.tables[r.table_name] ?? r.table_name}</>}
                      {p ? <> · <Link to={`/clinic/patients/${p.id}`}>{name(lang, p)}</Link></> : r.action === 'erase' ? null : r.patient_id === null && r.table_name !== 'clinics' && r.table_name !== 'staff' && r.table_name !== 'facilities' ? <span className="cl-meta"> · {t.erased}</span> : null}
                    </span>
                    {changes.length > 0 && (
                      <span className="cl-audit-diff">
                        {changes.map(([k, [from, to]]) => (
                          <span key={k}><code>{k}</code> {show(from)} → {show(to)}</span>
                        ))}
                      </span>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
      {rows && more && <button type="button" className="cl-btn" onClick={older}>{t.more}</button>}
    </div>
  )
}
