import { useRef, useState } from 'react'
import { date, pct } from './format'
import { useCopy } from './ui'

/* One series over time: a smooth rose line on a faint wash, hover for the week. */

const W = 760
const H = 240
const PAD = { l: 40, r: 16, t: 12, b: 28 }
const ROSE = 'var(--c-trend)'

export type Point = { at: string; v: number; n: number }

// a gentle curve through the points (monotone enough for weekly shares)
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return ''
  let d = `M${pts[0][0]} ${pts[0][1]}`
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]
    const [x1, y1] = pts[i]
    const mx = (x0 + x1) / 2
    d += ` C${mx} ${y0} ${mx} ${y1} ${x1} ${y1}`
  }
  return d
}

export function TrendChart({ points, label }: { points: Point[]; label: string }) {
  const { lang, c } = useCopy()
  const [hover, setHover] = useState<number | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  if (points.length < 2) return null

  const sx = (i: number) => PAD.l + (i / (points.length - 1)) * (W - PAD.l - PAD.r)
  const sy = (v: number) => PAD.t + (1 - v) * (H - PAD.t - PAD.b)
  const xy = points.map((p, i) => [sx(i), sy(p.v)] as [number, number])
  const line = smooth(xy)
  const area = `${line} L${sx(points.length - 1)} ${sy(0)} L${sx(0)} ${sy(0)} Z`
  const last = points.length - 1

  const onMove = (e: React.PointerEvent) => {
    const box = svg.current!.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    setHover(Math.max(0, Math.min(last, Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * last))))
  }
  const h = hover === null ? null : points[hover]

  return (
    <div className="cl-chart">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="cl-wash" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: ROSE, stopOpacity: 0.18 }} />
            <stop offset="1" style={{ stopColor: ROSE, stopOpacity: 0 }} />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={sy(v)} y2={sy(v)} className="cl-grid-line" />
            <text x={PAD.l - 10} y={sy(v) + 4} textAnchor="end" className="cl-axis">{pct(lang, v)}</text>
          </g>
        ))}
        {points.map((p, i) =>
          i % 2 === last % 2 ? (
            <text key={p.at} x={sx(i)} y={H - 6} textAnchor="middle" className="cl-axis">{date(lang, p.at)}</text>
          ) : null,
        )}
        <path d={area} fill="url(#cl-wash)" />
        <path d={line} fill="none" style={{ stroke: ROSE }} strokeWidth="2" strokeLinecap="round" />
        {h && <line x1={sx(hover!)} x2={sx(hover!)} y1={PAD.t} y2={H - PAD.b} className="cl-crosshair" />}
        {(h ? [hover!] : [last]).map((i) => (
          <circle key={i} cx={sx(i)} cy={sy(points[i].v)} r="5" style={{ fill: ROSE, stroke: 'var(--c-surface)' }} strokeWidth="2" />
        ))}
      </svg>
      {h && (
        <div className="cl-tip" style={{ left: `${(sx(hover!) / W) * 100}%` }}>
          <strong>{pct(lang, h.v)}</strong>
          <span>
            {c.dash.answered} · {date(lang, h.at)}
          </span>
        </div>
      )}
    </div>
  )
}
