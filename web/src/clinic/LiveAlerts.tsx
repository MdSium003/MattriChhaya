import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAdminCopy } from './copy-admin'
import { useData } from './data'
import { name } from './format'
import { Icon, ICONS, useCopy } from './ui'

/* A red alert the moment it arrives: a card in the corner, a short tone,
   and a desktop notification when the doctor has allowed them. */

function chime() {
  try {
    const ctx = new AudioContext()
    for (const [i, f] of [880, 1320].entries()) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = f
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18)
      g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + i * 0.18 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.4)
      o.connect(g).connect(ctx.destination)
      o.start(ctx.currentTime + i * 0.18)
      o.stop(ctx.currentTime + i * 0.18 + 0.45)
    }
    setTimeout(() => void ctx.close(), 1200)
  } catch {
    // no sound where audio is not allowed yet
  }
}

export function LiveAlerts() {
  const { lang, c } = useCopy()
  const { a } = useAdminCopy()
  const { store, incoming, dismiss } = useData()
  const nav = useNavigate()
  const seen = useRef(new Set<number>())

  useEffect(() => {
    for (const alert of incoming) {
      if (seen.current.has(alert.id)) continue
      seen.current.add(alert.id)
      chime()
      const p = store?.patients.find((x) => x.id === alert.patient_id)
      if (p && 'Notification' in window && Notification.permission === 'granted') {
        const n = new Notification(`${a.live.title}: ${name(lang, p)}`, { body: c.rule[alert.rule] ?? alert.rule, icon: '/logo-128.png', tag: `alert-${alert.id}` })
        n.onclick = () => { window.focus(); nav(`/clinic/patients/${p.id}`) }
      }
    }
  }, [incoming, store, a.live.title, c.rule, lang, nav])

  if (!incoming.length || !store) return null
  return (
    <div className="cl-toasts" role="region" aria-label={a.live.title} aria-live="assertive">
      {incoming.map((alert) => {
        const p = store.patients.find((x) => x.id === alert.patient_id)
        if (!p) return null
        return (
          <div key={alert.id} className="cl-toast">
            <span className="cl-toast-dot" aria-hidden="true" />
            <p>
              <strong>{a.live.title}</strong>
              <span>{name(lang, p)} · {c.rule[alert.rule] ?? alert.rule}</span>
            </p>
            <button type="button" className="cl-btn cl-btn-sm cl-btn-primary" onClick={() => { dismiss(alert.id); nav(`/clinic/patients/${p.id}`) }}>{a.live.open}</button>
            <button type="button" className="cl-icon-btn" aria-label={a.live.dismiss} onClick={() => dismiss(alert.id)}>
              <Icon d="M6 6l12 12M18 6 6 18" size={16} />
            </button>
          </div>
        )
      })}
    </div>
  )
}

// a bell in the top bar that asks once for desktop notifications
export function NotifyButton() {
  const { a } = useAdminCopy()
  const [state, setState] = useState(() => ('Notification' in window ? Notification.permission : 'denied'))
  if (state !== 'default') return null
  return (
    <button type="button" className="cl-chip cl-theme" title={a.live.enable} aria-label={a.live.enable}
      onClick={async () => setState(await Notification.requestPermission())}>
      <Icon d={ICONS.bell} size={16} />
    </button>
  )
}
