import { useRef, useState } from 'react'
import { date, digits, num } from './format'
import type { BpReading } from './model'
import { useCopy } from './ui'

/* ------------------------------------------------------------------ *
 *  Systolic and diastolic over the pregnancy, on one mmHg axis, against
 *  the 140/90 line drawn as a stitch. Hover shows the reading.
 *  Series colours validated for CVD separation on the dark surface.
 * ------------------------------------------------------------------ */

const SYS = 'var(--c-sys)'
const DIA = 'var(--c-dia)'
const W = 720
const H = 280
const PAD = { l: 44, r: 64, t: 16, b: 32 }

export function BpChart({ readings, lmp }: { readings: BpReading[]; lmp: string }) {
  const { lang, c } = useCopy()
  const [hover, setHover] = useState<number | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  if (readings.length === 0) return null

  const t0 = new Date(lmp + 'T00:00:00').getTime()
  const wk = (r: BpReading) => (new Date(r.taken_at).getTime() - t0) / (7 * 86_400_000)
  const xs = readings.map(wk)
  const x0 = Math.max(0, Math.floor(Math.min(...xs) / 4) * 4)
  const x1 = Math.max(x0 + 8, Math.ceil((Math.max(...xs) + 1) / 4) * 4)
  const y0 = 50
  const y1 = Math.max(170, Math.ceil(Math.max(...readings.map((r) => r.systolic)) / 10) * 10 + 10)
  const sx = (w: number) => PAD.l + ((w - x0) / (x1 - x0)) * (W - PAD.l - PAD.r)
  const sy = (v: number) => PAD.t + (1 - (v - y0) / (y1 - y0)) * (H - PAD.t - PAD.b)
  const line = (k: 'systolic' | 'diastolic') => readings.map((r, i) => `${i ? 'L' : 'M'}${sx(xs[i]).toFixed(1)} ${sy(r[k]).toFixed(1)}`).join(' ')
  const yTicks: number[] = []
  for (let v = 60; v <= y1; v += 20) yTicks.push(v)
  const xTicks: number[] = []
  for (let w = x0; w <= x1; w += 4) xTicks.push(w)
  const last = readings.length - 1

  const onMove = (e: React.PointerEvent) => {
    const box = svg.current!.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    let best = 0
    xs.forEach((x, i) => {
      if (Math.abs(sx(x) - px) < Math.abs(sx(xs[best]) - px)) best = i
    })
    setHover(best)
  }
  const h = hover === null ? null : readings[hover]

  return (
    <div className="cl-chart">
      <ul className="cl-legend">
        <li><span style={{ background: SYS }} />{c.patient.systolic}</li>
        <li><span style={{ background: DIA }} />{c.patient.diastolic}</li>
      </ul>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={c.patient.bp} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={sy(v)} y2={sy(v)} className="cl-grid-line" />
            <text x={PAD.l - 8} y={sy(v) + 4} textAnchor="end" className="cl-axis">{num(lang, v)}</text>
          </g>
        ))}
        {xTicks.map((w) => (
          <text key={w} x={sx(w)} y={H - 8} textAnchor="middle" className="cl-axis">
            {c.patient.week(num(lang, w))}
          </text>
        ))}
        {/* the thresholds, stitched like the site's marker */}
        <line x1={PAD.l} x2={W - PAD.r} y1={sy(140)} y2={sy(140)} className="cl-threshold" />
        <line x1={PAD.l} x2={W - PAD.r} y1={sy(90)} y2={sy(90)} className="cl-threshold" />
        <text x={W - PAD.r + 6} y={sy(140) + 4} className="cl-axis">{num(lang, 140)}</text>
        <text x={W - PAD.r + 6} y={sy(90) + 4} className="cl-axis">{num(lang, 90)}</text>

        {h && <line x1={sx(xs[hover!])} x2={sx(xs[hover!])} y1={PAD.t} y2={H - PAD.b} className="cl-crosshair" />}
        <path d={line('systolic')} fill="none" style={{ stroke: SYS }} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <path d={line('diastolic')} fill="none" style={{ stroke: DIA }} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {readings.map((r, i) => (
          <g key={i}>
            <circle cx={sx(xs[i])} cy={sy(r.systolic)} r={hover === i || i === last ? 5 : 3.5} style={{ fill: SYS, stroke: 'var(--c-surface)' }} strokeWidth="2" />
            <circle cx={sx(xs[i])} cy={sy(r.diastolic)} r={hover === i || i === last ? 5 : 3.5} style={{ fill: DIA, stroke: 'var(--c-surface)' }} strokeWidth="2" />
          </g>
        ))}
        {/* the latest reading, labelled at the end */}
        <text x={sx(xs[last]) + 10} y={sy(readings[last].systolic) + 4} className="cl-end">{num(lang, readings[last].systolic)}</text>
        <text x={sx(xs[last]) + 10} y={sy(readings[last].diastolic) + 4} className="cl-end">{num(lang, readings[last].diastolic)}</text>
      </svg>
      {h && (
        <div className="cl-tip" style={{ left: `${(sx(xs[hover!]) / W) * 100}%` }}>
          <strong>{digits(lang, `${h.systolic}/${h.diastolic}`)}</strong>
          <span>
            {date(lang, h.taken_at)} · {c.patient.week(num(lang, Math.floor(xs[hover!])))} · {h.source === 'home' ? c.patient.home : c.patient.clinic}
          </span>
        </div>
      )}
    </div>
  )
}
