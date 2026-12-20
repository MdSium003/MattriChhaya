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
  const [path, setPath] = useState<1 | 2>(1)
  const bn = lang === 'bn'
  const samplePrompt = bn ? 'আজ কি রক্তপাত হচ্ছে?' : 'Are you bleeding today?'
  const keys = lang === 'bn' ? KEYS_BN : KEYS_EN

  // a sketch of the call, on this page only: nothing is sent anywhere
  const press = (i: number) => {
    if (screen !== 'ask' || i > 1) return
    setScreen(i === 0 ? 'yes' : 'no')
  }

  return (
    <div className="phone" aria-label={p.keysLabel}>
      <div className="phone-path" role="group" aria-label={bn ? 'কলের ধরন' : 'Call type'}>
        <button type="button" aria-pressed={path === 1} onClick={() => { setPath(1); setScreen('ask') }}>{bn ? 'সাপ্তাহিক কল' : 'Weekly call'}</button>
        <button type="button" aria-pressed={path === 2} onClick={() => { setPath(2); setScreen('ask') }}>{bn ? 'মিসড কলের পর ফিরতি কল' : 'Missed-call callback'}</button>
      </div>
      <div className="phone-speaker" aria-hidden="true" />
      <div className="phone-screen" role="status" aria-live="polite">
        <div className="phone-head">
          <span>{p.from}</span>
          <span>{p.week}</span>
        </div>
        {screen === 'ask' && (
          <>
            <p className="phone-msg">{samplePrompt}</p>
            <div className="phone-opts">
              <span>{p.yes}</span>
              <span>{p.no}</span>
            </div>
          </>
        )}
        {screen === 'yes' && (
          <>
            <span className="phone-alert">{p.alert}</span>
            <p className="phone-msg">{bn ? 'ডাক্তারের কাছে রক্তপাতের লাল সতর্কতা যায়, আর পরিবারের ফোনে এসএমএস।' : 'The doctor gets a red alert for bleeding, and her family an SMS.'}</p>
          </>
        )}
        {screen === 'no' && <p className="phone-msg">{bn ? 'ধন্যবাদ। পরের সপ্তাহে আবার কল আসবে।' : 'Thank you. The next call comes next week.'}</p>}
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
            disabled={i > 1 || screen !== 'ask'}
            onClick={() => press(i)}
            aria-label={i < 2 ? `${k}: ${i === 0 ? p.yes : p.no}` : k}
          >
            {k}
          </button>
        ))}
      </div>
      <p className="phone-note">{bn ? 'সিমুলেশন। কোনো ফোনকল বা এসএমএস পাঠানো হয় না।' : 'Simulation. Phone calls and SMS delivery are disabled.'}</p>
    </div>
  )
}
