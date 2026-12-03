import { Link, useParams } from 'react-router'
import { BpChart } from './BpChart'
import { useData } from './data'
import { ago, date, digits, name, num, village } from './format'
import { gestWeek } from './model'
import { Avatar, Icon, ICONS, Level, PathTag, useCopy } from './ui'

export function PatientPage() {
  const { id } = useParams()
  const { lang, c } = useCopy()
  const { store } = useData()
  const p = store?.patients.find((x) => x.id === id)
  if (!store || !p) {
    return (
      <div className="cl-page">
        <Link to="/clinic" className="cl-back"><Icon d={ICONS.back} size={16} />{c.patient.back}</Link>
        <p className="cl-empty">{c.patient.notFound}</p>
      </div>
    )
  }

  const week = gestWeek(p.lmp)
  const bp = store.bp.filter((r) => r.patient_id === p.id).sort((a, b) => a.taken_at.localeCompare(b.taken_at))
  const alerts = store.alerts.filter((a) => a.patient_id === p.id)
  const openAlerts = alerts.filter((a) => a.status === 'open')
  const checkins = store.checkins.filter((k) => k.patient_id === p.id).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10)
  const enrollWeek = gestWeek(p.lmp, new Date(p.enrolled_at).getTime())
  const aspirin = p.risk_level === 'high' && enrollWeek < 16
  const maxW = Math.max(0.01, ...p.risk_reasons.map((r) => r.weight))
  const tel = (n: string) => 'tel:+88' + n.replace(/^(\+?88)/, '')

  return (
    <div className="cl-page">
      <Link to="/clinic" className="cl-back"><Icon d={ICONS.back} size={16} />{c.patient.back}</Link>
      <header className="cl-hero">
        <div className="cl-hero-id">
          <Avatar text={name(lang, p)} />
          <div>
          <h1>{name(lang, p)}</h1>
          <p className="cl-facts">
            <Level level={p.risk_level} />
            <span>{c.patient.week(num(lang, week))}</span>
            <span>{c.patient.age(num(lang, p.age))}</span>
            <span>{village(lang, p.village)}</span>
            <span className="cl-num">{digits(lang, p.phone)}</span>
          </p>
          </div>
        </div>
        <div className="cl-actions">
          <a className="cl-btn cl-btn-primary" href={tel(p.phone)}>
            <Icon d={ICONS.phone} />
            {c.patient.call}
          </a>
          {p.family_phone && (
            <a className="cl-btn" href={tel(p.family_phone)}>
              {c.patient.family}
            </a>
          )}
        </div>
      </header>

      {openAlerts.map((a) => (
        <div key={a.id} className={'cl-banner ' + a.level}>
          <Level level={a.level} />
          <p>
            <strong>{c.rule[a.rule] ?? a.rule}</strong>
            <span>
              {a.symptoms.map((s) => c.symptom[s] ?? s).join(', ')}
              {a.bp && ` · BP ${digits(lang, a.bp)}`} · <PathTag path={a.path} /> · {ago(lang, a.created_at)}
            </span>
          </p>
        </div>
      ))}

      <div className="cl-grid">
        <section className="cl-card">
          <div className="cl-card-head cl-card-head-tight">
            <h2>{c.patient.bp}</h2>
            <p className="cl-muted">{c.patient.bpSub}</p>
          </div>
          <BpChart readings={bp} lmp={p.lmp} />
        </section>

        <aside className="cl-card">
          <div className="cl-card-head cl-card-head-tight">
            <h2>{c.patient.why}</h2>
          </div>
          <p className="cl-score">
            <span className="cl-muted">{c.patient.score}</span>
            <strong>{num(lang, p.risk_score)}</strong>
            <span className="cl-muted">/ {num(lang, 100)}</span>
          </p>
          <div className="cl-meter" aria-hidden="true"><span style={{ width: `${p.risk_score}%` }} /></div>
          {aspirin && <p className="cl-note">{c.patient.aspirin}</p>}
          {alerts.length > 0 && (
            <>
              <h3 className="cl-sub">{c.patient.rules}</h3>
              <ul className="cl-rules">
                {[...new Set(alerts.slice(0, 6).map((a) => a.rule))].map((r) => (
                  <li key={r}>{c.rule[r] ?? r}</li>
                ))}
              </ul>
            </>
          )}
          {p.risk_reasons.length > 0 && (
            <>
              <h3 className="cl-sub">{c.patient.model}</h3>
              <ul className="cl-weights">
                {p.risk_reasons.map((r) => (
                  <li key={r.code}>
                    <span>{c.reason[r.code] ?? r.code}</span>
                    <span className="cl-bar" aria-hidden="true">
                      <span style={{ width: `${(r.weight / maxW) * 100}%` }} />
                    </span>
                    <span className="cl-meta">+{num(lang, Math.round(r.weight * 100))}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="cl-muted cl-small">{c.patient.decides}</p>
        </aside>
      </div>

      <section className="cl-card">
        <div className="cl-card-head cl-card-head-tight">
          <h2>{c.patient.timeline}</h2>
        </div>
        <ol className="cl-timeline">
          {checkins.map((k, i) => (
            <li key={i} className={k.symptoms.length ? 'has-signs' : k.outcome === 'no_answer' ? 'is-missed' : undefined}>
              <span className="cl-when">{date(lang, k.at)}</span>
              <PathTag path={k.path} />
              <span>
                {c.outcome[k.outcome]}
                <span className="cl-meta">{k.symptoms.length ? k.symptoms.map((s) => c.symptom[s] ?? s).join(', ') : k.outcome !== 'no_answer' ? c.patient.noSymptoms : ''}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="cl-muted cl-small">
          {c.patient.consent}: {date(lang, p.consent_at, true)}
        </p>
      </section>
    </div>
  )
}
