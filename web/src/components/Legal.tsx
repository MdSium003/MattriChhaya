import { useEffect } from 'react'
import { Link } from 'react-router'
import { useLang } from '../i18n'
import { privacy, terms } from '../legal'
import { Logo } from './Logo'

export function Legal({ doc }: { doc: 'privacy' | 'terms' }) {
  const { lang, toggle, t } = useLang()
  const d = (doc === 'privacy' ? privacy : terms)[lang]
  useEffect(() => {
    document.title = `${d.title} · মাতৃছায়া`
    window.scrollTo(0, 0)
  }, [d.title])
  return (
    <div className="legal">
      <header className="legal-top">
        <Link className="brand" to="/"><Logo size={28} />মাতৃছায়া</Link>
        <button type="button" className="lang" onClick={toggle}>{t.nav.switchTo}</button>
      </header>
      <main className="legal-body">
        <h1>{d.title}</h1>
        <p className="legal-updated">{d.updated}</p>
        <p className="legal-intro">{d.intro}</p>
        {d.sections.map((s) => (
          <section key={s.h}>
            <h2>{s.h}</h2>
            {s.p.map((p) => <p key={p.slice(0, 24)}>{p}</p>)}
          </section>
        ))}
        <p className="legal-foot">
          <Link to={doc === 'privacy' ? '/terms' : '/privacy'}>{(doc === 'privacy' ? terms : privacy)[lang].title}</Link>
          {' · '}
          <Link to="/#apply">{t.nav.cta}</Link>
        </p>
      </main>
    </div>
  )
}
