import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { RiskExplanation } from './RiskExplanation'
import { AspirinReview, ConsentCard, MissedCallTest, OutcomeForm, RecordVisit, ReferralPicker } from './Care'
import { BpChart } from './BpChart'
import { useData } from './data'
import { ago, date, digits, name, num, village } from './format'
import { gestWeek, type Alert, type AlertStatus } from './model'
import { Avatar, Icon, ICONS, Level, PathTag, Status, useCopy } from './ui'

export function PatientPage() {
  const { id } = useParams()
  const { lang, c } = useCopy()
  const { store, portalSession } = useData()
  const nav = useNavigate()
  const [saved, setSaved] = useState<AlertStatus | null>(null)
  const [opening, setOpening] = useState(false)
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
  const latestBp = bp.at(-1)
  const alerts = store.alerts.filter((a) => a.patient_id === p.id)
  const openAlerts = alerts.filter((a) => a.status === 'open')
  const checkins = store.checkins.filter((k) => k.patient_id === p.id).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10)
  const outcome = store.outcomes.find((o) => o.patient_id === p.id)
  const maxW = Math.max(0.01, ...p.risk_reasons.map((r) => r.weight))
  const tel = (n: string) => 'tel:+88' + n.replace(/^(\+?88)/, '')
  const handled = alerts.filter((a) => a.status !== 'open').slice(0, 5)
  const facility = (id?: number | null) => store.facilities.find((f) => f.id === id)
  // her page as she sees it, opened with a short-lived session
  const openPortal = async () => {
    setOpening(true)
    const tab = window.open('about:blank', '_blank')
    try {
      const token = await portalSession(p.id)
      const url = `/patient?session=${encodeURIComponent(token)}`
      // where new tabs are blocked, open it here instead
      if (tab) tab.location.href = url
      else window.location.assign(url)
    } catch {
      tab?.close()
    } finally {
      setOpening(false)
    }
  }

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
            <span>{outcome ? c.patient.delivered : c.patient.week(num(lang, week))}</span>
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
          <button type="button" className="cl-btn" onClick={openPortal} disabled={opening} title={c.patient.portalHint}>
            <Icon d={ICONS.portal} size={16} />
            {c.patient.portal}
          </button>
          {!outcome && <MissedCallTest p={p} />}
        </div>
      </header>

      {openAlerts.map((a) => (
        <AlertBanner key={a.id} alert={a} onSaved={setSaved} />
      ))}
      <AspirinReview p={p} />
      {saved && (
        <p className="cl-saved" role="status">
          <Icon d={ICONS.check} size={16} />
          {c.alertActions.saved(c.status[saved])}
        </p>
      )}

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
          {latestBp && <RiskExplanation age={p.age} systolic={latestBp.systolic} diastolic={latestBp.diastolic} />}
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

      <div className="cl-grid cl-grid-even">
        {!outcome && <RecordVisit p={p} />}
        <OutcomeForm p={p} />
        <ConsentCard p={p} onErased={() => nav('/clinic', { replace: true })} />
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
        {handled.length > 0 && (
          <>
            <h3 className="cl-sub">{c.alertActions.handled}</h3>
            <ul className="cl-handled">
              {handled.map((a) => (
                <li key={a.id}>
                  <Level level={a.level} />
                  <span>{c.rule[a.rule] ?? a.rule}</span>
                  <Status status={a.status} />
                  {facility(a.referred_to) && <span className="cl-meta">{lang === 'bn' ? facility(a.referred_to)!.name_bn : facility(a.referred_to)!.name_en}</span>}
                  <span className="cl-meta">{ago(lang, a.handled_at ?? a.created_at)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="cl-muted cl-small">
          {c.patient.consent}: {date(lang, p.consent_at, true)}
        </p>
      </section>
    </div>
  )
}

/* An open alert, and what the doctor did about it. The choice is saved
   with the time and the staff member, and the alert leaves the open list. */
function AlertBanner({ alert: a, onSaved }: { alert: Alert; onSaved: (s: AlertStatus) => void }) {
  const { lang, c } = useCopy()
  const { store, setAlertStatus } = useData()
  const [busy, setBusy] = useState<AlertStatus | null>(null)
  const [failed, setFailed] = useState(false)
  const [referring, setReferring] = useState(false)
  const act = async (status: AlertStatus, referral?: { to: number; note: string }) => {
    setBusy(status)
    setFailed(false)
    try {
      await setAlertStatus(a.id, status, referral)
      onSaved(status)
    } catch {
      setFailed(true)
      setBusy(null)
    }
  }
  const choices: Exclude<AlertStatus, 'open'>[] = ['called', 'referred', 'closed']
  return (
    <div className={'cl-banner ' + a.level}>
      <Level level={a.level} />
      <p>
        <strong>{c.rule[a.rule] ?? a.rule}</strong>
        <span>
          {a.symptoms.map((s) => c.symptom[s] ?? s).join(', ')}
          {a.bp && ` · BP ${digits(lang, a.bp)}`} · <PathTag path={a.path} /> · {ago(lang, a.created_at)}
        </span>
        {failed && <em className="cl-banner-err" role="alert">{c.alertActions.failed}</em>}
      </p>
      <div className="cl-banner-actions" role="group" aria-label={c.alertActions.label}>
        {choices.map((s) => (
          <button key={s} type="button" className="cl-btn cl-btn-sm" disabled={busy !== null} aria-busy={busy === s}
            aria-expanded={s === 'referred' ? referring : undefined}
            onClick={() => (s === 'referred' && store?.facilities.length ? setReferring((r) => !r) : act(s))}>
            {c.alertActions[s]}
          </button>
        ))}
      </div>
      {referring && store && (
        <ReferralPicker facilities={store.facilities} busy={busy !== null} onCancel={() => setReferring(false)}
          onPick={(to, note) => act('referred', { to, note })} />
      )}
    </div>
  )
}
