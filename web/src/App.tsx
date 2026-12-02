import { useCallback, useState } from 'react'
import GlimmerVale, { type SceneFrame } from './GlimmerVale'
import { LangProvider, useLang } from './i18n'
import { Phone } from './components/Phone'
import { Mother, type FrameBus } from './components/Mother'
import { PilotForm } from './components/PilotForm'

// The hero scene, retuned from lavender to a village night: indigo sky,
// lamp-amber crests, warm cream flowers.
const NIGHT = {
  background: '#07080d',
  skyTop: '#0a0e1c',
  skyHorizon: '#3a3550',
  advanced: {
    skyMid: '#171c33',
    horizonGlow: '#f3c98f',
    horizonGlowStrength: 34,
    crestColor: '#ffe6bd',
    slopeColor: '#a98a6a',
    slopeDeep: '#5a4636',
    hillShadow: '#15110e',
    glowColor: '#ffd9a6',
    glowStrength: 42,
    petalColor: '#f4ece0',
    petalTip: '#d9c6a6',
    flowerCore: '#c8562a',
    prismShare: 25,
    bokehCount: 40,
    glintCount: 10,
    grain: 0,
    hotspotX: 70,
  },
}

// The signature: a short run of kantha stitches before each section label
function Marker({ children }: { children: string }) {
  return (
    <p className="marker">
      <svg width="40" height="8" viewBox="0 0 40 8" aria-hidden="true">
        <path d="M1 4h7M13 4h7M25 4h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      {children}
    </p>
  )
}

function Nav() {
  const { t, toggle } = useLang()
  return (
    <header className="nav">
      <a className="brand" href="#top">মাতৃছায়া</a>
      <nav className="nav-links" aria-label="Main">
        <a href="#why">{t.nav.why}</a>
        <a href="#how">{t.nav.how}</a>
        <a href="#clinics">{t.nav.clinics}</a>
        <a href="#safety">{t.nav.safety}</a>
      </nav>
      <div className="nav-end">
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
      <p className="hero-note">
        <span className="dot" aria-hidden="true" />
        {t.hero.note}
      </p>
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
          <Marker>{w.marker}</Marker>
          <h2>{w.title}</h2>
          <p className="lede">{w.body}</p>
          <dl className="facts">
            {w.facts.map((f) => (
              <div key={f.l}>
                <dt>{f.n}</dt>
                <dd>{f.l}</dd>
              </div>
            ))}
          </dl>
          <p className="source">{w.source}</p>
        </div>
        <figure className="story">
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
        <div className="phone-stage">
          <Phone />
          <p className="try">{h.tryIt}</p>
        </div>
        <div className="split-text">
          <Marker>{h.marker}</Marker>
          <h2>{h.title}</h2>
          <ul className="roles">
            {h.roles.map((r) => (
              <li key={r.who}>
                <span className="role-who">{r.who}</span>
                <span>{r.what}</span>
              </li>
            ))}
          </ul>
          <div className="reach">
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

function Clinics() {
  const { t } = useLang()
  const c = t.clinics
  return (
    <section className="section paper" id="clinics">
      <div className="wrap">
        <Marker>{c.marker}</Marker>
        <h2 className="wide">{c.title}</h2>
        <div className="clinic-grid">
          <ul className="gets">
            {c.gets.map((g) => (
              <li key={g.t}>
                <h3>{g.t}</h3>
                <p>{g.d}</p>
              </li>
            ))}
          </ul>
          <aside className="price-card">
            <p className="price">
              <strong>{c.price}</strong> <span>{c.priceLabel}</span>
            </p>
            <p className="price-alt">{c.priceAlt}</p>
            <h3>{c.pilotTitle}</h3>
            <ol className="steps">
              {c.steps.map((s) => (
                <li key={s.when}>
                  <span className="week">{s.when}</span>
                  <span>{s.what}</span>
                </li>
              ))}
            </ol>
            <a className="btn btn-primary" href="#apply">{t.hero.primary}</a>
          </aside>
        </div>
      </div>
    </section>
  )
}

function Safety() {
  const { t } = useLang()
  const s = t.safety
  return (
    <section className="section night" id="safety">
      <div className="wrap">
        <Marker>{s.marker}</Marker>
        <h2 className="wide">{s.title}</h2>
        <ul className="safety">
          {s.items.map((i) => (
            <li key={i.t}>
              <h3>{i.t}</h3>
              <p>{i.d}</p>
            </li>
          ))}
        </ul>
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
          <Marker>{f.marker}</Marker>
          <h2>{f.title}</h2>
          <p className="lede">{f.body}</p>
        </div>
        <PilotForm />
      </div>
    </section>
  )
}

function Footer() {
  const { t } = useLang()
  return (
    <footer className="footer">
      <div className="wrap footer-row">
        <span className="brand">মাতৃছায়া</span>
        <span>{t.footer.line}</span>
        <span className="muted">{t.footer.sdg}</span>
      </div>
    </footer>
  )
}

export default function App() {
  return (
    <LangProvider>
      <Hero />
      <main>
        <Why />
        <How />
        <Clinics />
        <Safety />
        <Apply />
      </main>
      <Footer />
    </LangProvider>
  )
}
