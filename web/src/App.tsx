import { useCallback, useEffect, useState } from 'react'
import GlimmerVale, { type SceneFrame } from './GlimmerVale'
import { NIGHT } from './scene'
import { LangProvider, useLang } from './i18n'
import { Phone } from './components/Phone'
import { Mother, type FrameBus } from './components/Mother'
import { PilotForm } from './components/PilotForm'
import { ClinicView } from './components/ClinicView'
import { LoginMenu } from './components/LoginMenu'
import { Logo } from './components/Logo'
import { DemoVideo } from './components/DemoVideo'

function Nav() {
  const { t, toggle } = useLang()
  return (
    <header className="nav">
      <a className="brand" href="#top"><Logo size={30} />মাতৃছায়া</a>
      <nav className="nav-links" aria-label="Main">
        <a href="#why">{t.nav.why}</a>
        <a href="#how">{t.nav.how}</a>
        <a href="#clinics">{t.nav.clinics}</a>
      </nav>
      <div className="nav-end">
        <LoginMenu />
        <button type="button" className="lang" onClick={toggle} aria-label={t.nav.switchLabel}>
          {t.nav.switchTo}
        </button>
        <a className="btn btn-nav" href="#apply">{t.nav.cta}</a>
      </div>
    </header>
  )
}

function Hero() {
  const { t } = useLang()
  // the scene hands its camera to the mother every frame, so she walks in its world
  const [bus] = useState<FrameBus>(() => ({ fn: null }))
  const onFrame = useCallback((f: SceneFrame) => bus.fn?.(f), [bus])
  return (
    <section className="hero" id="top">
      <div className="hero-scene" aria-hidden="true">
        <GlimmerVale {...NIGHT} speed={40} style={{ minWidth: 0, minHeight: 0 }} onFrame={onFrame} />
        <Mother bus={bus} />
      </div>
      <Nav />
      <div className="hero-copy">
        <h1>{t.hero.title}</h1>
        <p className="hero-sub">{t.hero.sub}</p>
        <div className="hero-actions">
          <a className="btn btn-primary" href="#apply">{t.hero.primary}</a>
          <a className="btn btn-ghost" href="#how">{t.hero.secondary}</a>
        </div>
      </div>
    </section>
  )
}

function Why() {
  const { t } = useLang()
  const w = t.why
  return (
    <section className="section paper" id="why">
      <div className="wrap split">
        <div className="split-text">
          <h2 className="reveal">{w.title}</h2>
          <p className="lede reveal">{w.body}</p>
          <dl className="facts reveal">
            {w.facts.map((f) => (
              <div key={f.l}>
                <dt>{f.n}</dt>
                <dd>{f.l}</dd>
              </div>
            ))}
          </dl>
          <p className="source">{w.source}</p>
        </div>
        <figure className="story reveal">
          <figcaption>{w.storyLabel}</figcaption>
          <ol className="thread">
            {w.story.map((s) => (
              <li key={s.week} className={'danger' in s && s.danger ? 'knot' : undefined}>
                <span className="week">{s.week}</span>
                <span>{s.text}</span>
              </li>
            ))}
          </ol>
          <p className="source">{w.storyNote}</p>
        </figure>
      </div>
    </section>
  )
}

function How() {
  const { t } = useLang()
  const h = t.how
  return (
    <section className="section paper-2" id="how">
      <div className="wrap split split-rev">
        <div className="phone-stage reveal">
          <Phone />
          <p className="try">{h.tryIt}</p>
        </div>
        <div className="split-text">
          <h2 className="reveal">{h.title}</h2>
          <ul className="roles reveal">
            {h.roles.map((r) => (
              <li key={r.who}>
                <span className="role-who">{r.who}</span>
                <span>{r.what}</span>
              </li>
            ))}
          </ul>
          <div className="reach reveal">
            {h.reach.map((r) => (
              <p key={r.l}>
                <strong>{r.n}</strong> {r.l}
              </p>
            ))}
          </div>
          <p className="source">{h.reachNote}</p>
        </div>
      </div>
    </section>
  )
}

function Video() {
  const { t } = useLang()
  const v = t.video
  return (
    <section className="section paper" id="video">
      <div className="wrap video-wrap">
        <div className="split-text">
          <h2 className="reveal">{v.title}</h2>
          <p className="lede reveal">{v.body}</p>
        </div>
        <div className="reveal">
          <DemoVideo label={v.label} play={v.play} />
        </div>
      </div>
    </section>
  )
}

function Apply() {
  const { t } = useLang()
  const f = t.form
  return (
    <section className="section paper" id="apply">
      <div className="wrap split">
        <div className="split-text">
          <h2 className="reveal">{f.title}</h2>
          <p className="lede reveal">{f.body}</p>
        </div>
        <div className="reveal">
          <PilotForm />
        </div>
      </div>
    </section>
  )
}

function Footer() {
  const { t } = useLang()
  return (
    <footer className="footer">
      <div className="wrap footer-row">
        <span className="brand"><Logo size={26} />মাতৃছায়া</span>
        <span>{t.footer.line}</span>
        <span className="muted">{t.footer.sdg}</span>
      </div>
      <nav className="wrap footer-links" aria-label="Footer">
        <a href="/privacy">{t.footer.privacy}</a>
        <a href="/terms">{t.footer.terms}</a>
        <a href="/clinic/login">{t.footer.clinic}</a>
        <a href="/patient/login">{t.footer.mother}</a>
      </nav>
    </footer>
  )
}

// the home page names itself; other pages set their own titles
function HomeTitle() {
  const { t } = useLang()
  useEffect(() => {
    document.title = t.meta.title
  }, [t])
  return null
}

export default function App() {
  // The page is drawn after the browser looks for #apply in a link like
  // /#apply, so it never scrolls there on its own. Do it once on arrival.
  useEffect(() => {
    let id = window.location.hash.slice(1)
    try {
      id = decodeURIComponent(id)
    } catch {
      // a malformed address such as /#% is left as typed
    }
    if (id) document.getElementById(id)?.scrollIntoView()
  }, [])

  return (
    <LangProvider>
      <HomeTitle />
      <Hero />
      <main>
        <Why />
        <How />
        <Video />
        <ClinicView />
        <Apply />
      </main>
      <Footer />
    </LangProvider>
  )
}
