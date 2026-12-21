import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useLang } from '../i18n'
import type { Lang } from '../content'

/* ------------------------------------------------------------------ *
 *  "What the clinic sees": three steps of copy on the left, one app
 *  window on the right that stays put while you scroll and switches to
 *  the screen the step talks about. On narrow screens each step shows
 *  its own window instead.
 * ------------------------------------------------------------------ */

const BN = '০১২৩৪৫৬৭৮৯'
const dg = (lang: Lang, s: string | number) => (lang === 'bn' ? String(s).replace(/\d/g, (d) => BN[+d]) : String(s))

const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter() : null
const first = (w: string) => (seg ? [...seg.segment(w)][0]?.segment ?? '' : w[0] ?? '')
const initials = (name: string) => name.split(/\s+/).slice(0, 2).map(first).join('')

const Avatar = ({ name }: { name: string }) => <span className="mv-av">{initials(name)}</span>
const row = (i: number) => ({ '--i': i }) as CSSProperties

// Shahana's blood pressure over the pregnancy
const WEEKS = [12, 16, 20, 24, 28, 30, 32]
const SYS = [116, 118, 122, 126, 132, 138, 148]
const DIA = [74, 76, 78, 82, 86, 90, 96]
const W = 420
const H = 230
const x = (i: number) => 28 + (i / (WEEKS.length - 1)) * (W - 72)
const y = (v: number) => 12 + ((160 - v) / 100) * (H - 36)
const line = (vs: number[]) => vs.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')

function Alerts() {
  const { t } = useLang()
  const s = t.see
  return (
    <>
      <div className="mv-kpis">
        {s.kpis.map((k, i) => (
          <div key={k.l} className="mv-kpi" style={row(i)}>
            <span>{k.l}</span>
            <strong className={'red' in k && k.red ? 'is-red' : undefined}>{k.v}</strong>
          </div>
        ))}
      </div>
      <ul className="mv-list">
        {s.alerts.map((a, i) => (
          <li key={a.n} className="mv-row" style={row(i + 3)}>
            <Avatar name={a.n} />
            <span className="mv-who">
              {a.n}
              <small>{a.w}</small>
            </span>
            <span className={'mv-pill ' + (a.red ? 'red' : 'amber')}>{a.red ? s.red : s.amber}</span>
            <span className="mv-said">
              {a.said}
              {a.bp && <small>BP {a.bp}</small>}
            </span>
            <span className="mv-at">{a.at}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

function Mother() {
  const { lang, t } = useLang()
  const p = t.see.patient
  return (
    <>
      <div className="mv-head" style={row(0)}>
        <Avatar name={p.n} />
        <span className="mv-who">
          {p.n}
          <small>{p.meta}</small>
        </span>
        <span className="mv-pill red">{p.risk}</span>
        <span className="mv-call">{p.call}</span>
      </div>
      <div className="mv-cols">
        <figure className="mv-chart" style={row(1)}>
          <figcaption>
            {p.chart}
            <span className="mv-key sys">{p.sys}</span>
            <span className="mv-key dia">{p.dia}</span>
          </figcaption>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={p.chart}>
            {[140, 90].map((v) => (
              <g key={v}>
                <line x1={28} x2={W - 44} y1={y(v)} y2={y(v)} className="mv-limit" />
                <text x={W - 40} y={y(v) + 4} className="mv-tick">{dg(lang, v)}</text>
              </g>
            ))}
            <path d={line(SYS)} className="mv-line sys" pathLength={1} />
            <path d={line(DIA)} className="mv-line dia" pathLength={1} />
            <circle cx={x(WEEKS.length - 1)} cy={y(SYS.at(-1)!)} r={4} className="mv-end sys" />
            <circle cx={x(WEEKS.length - 1)} cy={y(DIA.at(-1)!)} r={4} className="mv-end dia" />
            {WEEKS.map((w, i) => (i % 2 === 0 || i === WEEKS.length - 1) && (
              <text key={w} x={x(i)} y={H - 4} textAnchor="middle" className="mv-tick">{dg(lang, w)}</text>
            ))}
          </svg>
        </figure>
        <div className="mv-why" style={row(2)}>
          <p>{p.why}</p>
          <ul>
            {p.rules.map((r, i) => (
              <li key={r} style={row(i + 3)}>{r}</li>
            ))}
          </ul>
        </div>
      </div>
    </>
  )
}

function Calls() {
  const { lang, t } = useLang()
  const s = t.see
  return (
    <ul className="mv-list">
      {s.calls.map((c, i) => (
        <li key={c.n} className="mv-row mv-row-call" style={row(i)}>
          <Avatar name={c.n} />
          <span className="mv-who">
            {c.n}
            <small>{c.v}</small>
          </span>
          <span className="mv-chance">
            <span className="mv-bar"><span style={{ width: `${c.p * 100}%` }} /></span>
            {dg(lang, Math.round(c.p * 100))}%
          </span>
          <span className="mv-said">{c.why}</span>
          <span className="mv-call">{s.callBtn}</span>
        </li>
      ))}
    </ul>
  )
}

const SCREENS = [Alerts, Mother, Calls]

function Window({ on, only }: { on: number; only?: number }) {
  const { t } = useLang()
  const s = t.see
  return (
    <div className="mv" aria-hidden="true">
      <div className="mv-bar-top">
        <span className="mv-brand">{s.app}</span>
        <span className="mv-tabs">
          {s.screens.map((n, i) => (
            <span key={n} className={i === on ? 'on' : undefined}>{n}</span>
          ))}
        </span>
      </div>
      <div className="mv-body">
        {SCREENS.map((Screen, i) =>
          only !== undefined && only !== i ? null : (
            <div key={i} className="mv-pane" data-on={i === on ? '' : undefined}>
              <Screen />
            </div>
          ),
        )}
      </div>
    </div>
  )
}

export function ClinicView() {
  const { lang, t } = useLang()
  const s = t.see
  const [on, setOn] = useState(0)
  const steps = useRef<(HTMLLIElement | null)[]>([])

  useEffect(() => {
    // a step is current while it crosses the middle of the viewport
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && setOn(Number((e.target as HTMLElement).dataset.i))),
      { rootMargin: '-50% 0px -50% 0px' },
    )
    steps.current.forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [lang])

  return (
    <section className="section night see" id="clinics">
      <div className="wrap">
        <h2 className="wide reveal">{s.title}</h2>
        <p className="lede reveal">{s.body}</p>
        <div className="see-grid">
          <ol className="see-steps" style={{ '--on': on } as CSSProperties}>
            {s.steps.map((st, i) => (
              <li
                key={i}
                ref={(el) => { steps.current[i] = el }}
                data-i={i}
                className={i === on ? 'on' : undefined}
              >
                <h3>{st.t}</h3>
                <p>{st.d}</p>
                <div className="see-inline">
                  <Window on={i} only={i} />
                </div>
              </li>
            ))}
          </ol>
          <div className="see-stage">
            <Window on={on} />
          </div>
        </div>
      </div>
    </section>
  )
}
