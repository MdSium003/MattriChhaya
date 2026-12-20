import { useEffect, useState } from 'react'
import { explainRisk, localAI } from '../lib/ai'
import { useCopy } from './ui'

type Props = { age: number; systolic: number; diastolic: number }
type Result = Awaited<ReturnType<typeof explainRisk>>

export function RiskExplanation({ age, systolic, diastolic }: Props) {
  const { lang } = useCopy()
  const [state, setState] = useState<Result | 'unavailable' | null>(null)
  const bn = lang === 'bn'

  useEffect(() => {
    if (!localAI) return
    const controller = new AbortController()
    explainRisk({ age, systolic, diastolic }, AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
      .then(setState)
      .catch(() => { if (!controller.signal.aborted) setState('unavailable') })
    return () => controller.abort()
  }, [age, systolic, diastolic])

  if (!localAI) return null
  const names = bn
    ? { age: 'বয়স', systolic: 'সিস্টোলিক চাপ', diastolic: 'ডায়াস্টোলিক চাপ' }
    : { age: 'Age', systolic: 'Systolic BP', diastolic: 'Diastolic BP' }
  const format = new Intl.NumberFormat(bn ? 'bn-BD' : 'en', { maximumFractionDigits: 2, signDisplay: 'exceptZero' })

  return (
    <div className="cl-card" aria-live="polite">
      <h3>{bn ? 'গবেষণা মডেল · XGBoost ও SHAP' : 'Research model · XGBoost and SHAP'}</h3>
      {state === 'unavailable' ? (
        <p>{bn ? 'মডেল এখন উপলভ্য নয়।' : 'Model currently unavailable.'}</p>
      ) : state ? (
        <>
          <p>{bn ? 'ডেটাসেটের উচ্চ-ঝুঁকি লেবেলের মডেল স্কোর' : 'Model score for the dataset’s high-risk label'}{' '}
            <strong>{new Intl.NumberFormat(bn ? 'bn-BD' : 'en', { style: 'percent' }).format(state.probability)}</strong>
          </p>
          <p className="cl-muted">{bn ? 'SHAP অবদান (লগ-অডস)' : 'SHAP contributions (log-odds)'}</p>
          <ul className="cl-rules">
            {(Object.keys(names) as (keyof Props)[])
              .sort((a, b) => Math.abs(state.contributions[b]) - Math.abs(state.contributions[a]))
              .map((key) => <li key={key}>{names[key]} {format.format(state.contributions[key])}</li>)}
          </ul>
          <p className="cl-muted">{bn ? 'গবেষণার ডেমো। সতর্কতা চালু হয় কেবল নিয়ম মিললে।' : 'Research demo. Alerts require a matching rule.'}</p>
        </>
      ) : <p>{bn ? 'মডেল চালু হচ্ছে…' : 'Loading model explanation…'}</p>}
    </div>
  )
}
