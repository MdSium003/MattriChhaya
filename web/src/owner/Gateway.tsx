import { useState, type FormEvent } from 'react'
import { Icon, ICONS } from '../clinic/ui'
import { useOwnerCopy } from './copy'
import { useOwner } from './data'

export function Gateway() {
  const { o } = useOwnerCopy()
  const t = o.gateway
  const { data, setGateway } = useOwner()
  const now = data!.platform.gateway_mode
  const [mode, setMode] = useState(now)
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setState('busy')
    try {
      await setGateway(mode)
      setState('done')
    } catch {
      setState('failed')
    }
  }

  return (
    <div className="cl-page cl-narrow">
      <header className="cl-head">
        <div>
          <h1>{t.title}</h1>
          <p className="cl-lede">{t.sub}</p>
        </div>
      </header>
      <form className="cl-card" onSubmit={save}>
        <div className="cl-choice" role="radiogroup" aria-label={t.title}>
          {(['mock', 'live'] as const).map((m) => (
            <label key={m} className={mode === m ? 'on' : undefined}>
              <input type="radio" name="gateway" checked={mode === m} onChange={() => { setMode(m); setState('idle') }} />
              <span>
                <strong>{t[m]}</strong>
                <span className="cl-muted">{m === 'mock' ? t.mockSub : t.liveSub}</span>
              </span>
            </label>
          ))}
        </div>
        {mode === 'live' && now === 'mock' && <p className="cl-note">{t.warn}</p>}
        <p className="cl-muted cl-small">{t.site}: {data!.platform.site_url}</p>
        <div className="cl-actions">
          <button type="submit" className="cl-btn cl-btn-primary" disabled={state === 'busy' || mode === now}>{t.save}</button>
          {state === 'done' && <span className="cl-ai-ok" role="status"><Icon d={ICONS.check} size={14} />{t.saved}</span>}
          {state === 'failed' && <span className="cl-err" role="alert">{o.failed}</span>}
        </div>
      </form>
    </div>
  )
}
