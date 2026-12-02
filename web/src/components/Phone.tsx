import { useState } from 'react'
import { useLang } from '../i18n'

type Screen = 'ask' | 'yes' | 'no'

const KEYS_BN = ['১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯', '*', '০', '#']
const KEYS_EN = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#']

// A button phone showing the weekly check-in. 1 and 2 answer it.
export function Phone() {
  const { t, lang } = useLang()
  const p = t.how.phone
  const [screen, setScreen] = useState<Screen>('ask')
  const keys = lang === 'bn' ? KEYS_BN : KEYS_EN

  const press = (i: number) => {
    if (i === 0) setScreen('yes')
    else if (i === 1) setScreen('no')
  }

  return (
    <div className="phone" aria-label={p.keysLabel}>
      <div className="phone-speaker" aria-hidden="true" />
      <div className="phone-screen" role="status" aria-live="polite">
        <div className="phone-head">
          <span>{p.from}</span>
          <span>{p.week}</span>
        </div>
        {screen === 'ask' && (
          <>
            <p className="phone-msg">{p.ask}</p>
            <div className="phone-opts">
              <span>{p.yes}</span>
              <span>{p.no}</span>
            </div>
          </>
        )}
        {screen === 'yes' && (
          <>
            <span className="phone-alert">{p.alert}</span>
            <p className="phone-msg">{p.yesMsg}</p>
          </>
        )}
        {screen === 'no' && <p className="phone-msg">{p.noMsg}</p>}
      </div>
      <div className="phone-nav">
        <button type="button" onClick={() => setScreen('ask')}>{p.back}</button>
        <span className="phone-dpad" aria-hidden="true" />
        <button type="button" className="phone-end" onClick={() => setScreen('ask')} aria-label={p.back}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
            <path d="M3 15c5-4 13-4 18 0l-2 3-3-1v-3c-2-1-6-1-8 0v3l-3 1z" />
          </svg>
        </button>
      </div>
      <div className="phone-keys">
        {keys.map((k, i) => (
          <button
            key={k}
            type="button"
            className={i < 2 ? 'key key-live' : 'key'}
            onClick={() => press(i)}
            aria-label={i < 2 ? `${k}: ${i === 0 ? p.yes : p.no}` : k}
          >
            {k}
          </button>
        ))}
      </div>
    </div>
  )
}
