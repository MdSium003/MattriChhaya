import { useEffect } from 'react'
import { Link } from 'react-router'
import { useLang } from '../i18n'

// Shown for any address outside the landing page, /clinic and /patient,
// which used to render an empty page.
export function NotFound() {
  const { t, toggle } = useLang()
  const n = t.notFound
  useEffect(() => {
    document.title = `${n.title} · মাতৃছায়া`
  }, [n.title])
  return (
    <div className="nf">
      <header className="nav">
        <Link className="brand" to="/">মাতৃছায়া</Link>
        <button type="button" className="lang" onClick={toggle} aria-label={t.nav.switchLabel}>
          {t.nav.switchTo}
        </button>
      </header>
      <main className="nf-main">
        <p className="nf-code" aria-hidden="true">{n.code}</p>
        <h1>{n.title}</h1>
        <p className="nf-body">{n.body}</p>
        <div className="nf-actions">
          <Link className="btn btn-primary" to="/">{n.home}</Link>
          <Link className="btn btn-ghost" to="/#apply">{n.apply}</Link>
        </div>
      </main>
    </div>
  )
}
