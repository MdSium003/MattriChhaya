import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useLang } from '../i18n'

/* One "Log in" in the header that opens two doors: the clinic's and the mother's. */
export function LoginMenu() {
  const { t } = useLang()
  const l = t.nav.login
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  return (
    <div className="login" ref={box}>
      <button type="button" className="lang" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)}>
        {l.label}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="login-menu" role="menu">
          <Link role="menuitem" to="/patient" onClick={() => setOpen(false)}>
            <strong>{l.mother}</strong>
            <span>{l.motherSub}</span>
          </Link>
          <Link role="menuitem" to="/clinic/login" onClick={() => setOpen(false)}>
            <strong>{l.clinic}</strong>
            <span>{l.clinicSub}</span>
          </Link>
        </div>
      )}
    </div>
  )
}
