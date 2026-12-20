import { useEffect, useState } from 'react'
import { explainRisk, isMockModel, type Risk } from '../lib/ai'
import { useCopy } from './ui'

type Props = { age: number; systolic: number; diastolic: number }

/* The research model's score for her latest reading, and how much each
   input pushed it up or down. It explains; it never raises an alert. */
export function RiskExplanation({ age, systolic, diastolic }: Props) {
  const { lang, c } = useCopy()
  const x = c.explain
  const [state, setState] = useState<Risk | 'unavailable' | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setState(null)
    explainRisk({ age, systolic, diastolic }, AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
      .then(setState)
      .catch(() => { if (!controller.signal.aborted) setState('unavailable') })
    return () => controller.abort()
  }, [age, systolic, diastolic])

  const locale = lang === 'bn' ? 'bn-BD' : 'en'
  const signed = new Intl.NumberFormat(locale, { maximumFractionDigits: 2, signDisplay: 'exceptZero' })
  const keys = ['systolic', 'diastolic', 'age'] as const
  const max = state && state !== 'unavailable' ? Math.max(0.01, ...keys.map((k) => Math.abs(state.contributions[k]))) : 1

  return (
    <div className="cl-explain" aria-live="polite">
      <div className="cl-explain-head">
        <h3 className="cl-sub">{x.title}</h3>
        {state && state !== 'unavailable' && (
          <span className={'cl-pill' + (isMockModel(state.model) ? ' simulated' : '')}>{isMockModel(state.model) ? x.mock : state.model}</span>
        )}
      </div>
      {state === 'unavailable' ? (
        <p className="cl-muted">{x.unavailable}</p>
      ) : state ? (
        <>
          <p className="cl-explain-score">
            <strong>{new Intl.NumberFormat(locale, { style: 'percent' }).format(state.probability)}</strong>
            <span className="cl-muted">{x.score}</span>
          </p>
          <ul className="cl-shap">
            {[...keys].sort((a, b) => Math.abs(state.contributions[b]) - Math.abs(state.contributions[a])).map((k) => {
              const v = state.contributions[k]
              return (
                <li key={k}>
                  <span>{x.names[k]}</span>
                  <span className="cl-shap-track" aria-hidden="true">
                    <span className={v >= 0 ? 'up' : 'down'} style={{ width: `${(Math.abs(v) / max) * 50}%` }} />
                  </span>
                  <span className="cl-meta">{signed.format(v)}</span>
                </li>
              )
            })}
          </ul>
          <p className="cl-muted cl-small">{x.note}</p>
        </>
      ) : (
        <p className="cl-muted">{x.loading}</p>
      )}
    </div>
  )
}
