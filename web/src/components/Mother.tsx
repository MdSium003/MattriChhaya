import { useEffect, useRef } from 'react'
import type { SceneFrame } from '../GlimmerVale'

/* ------------------------------------------------------------------ *
 *  A mother walking through the field, rocking the baby in her arms.
 *
 *  She lives in the scene's world, not on top of it: every frame the
 *  scene hands over its camera, and she is placed at a real point on the
 *  ground. So she moves with the hills when the pointer tilts the view,
 *  rides the waves that roll through them, and is hidden by any ground
 *  in front of her.
 *
 *  Her path runs through the flowers, a little in front of the near
 *  ridge's lit crest, from the middle of the frame to the right, trimmed
 *  so she never walks under the text. She is drawn the way the hills are:
 *  a dark shape picked out in twinkling glitter, brightest along her edge
 *  where the glow behind catches her, with the odd glint flaring.
 *
 *  Shapes are in a 110 × 190 unit box, facing right, feet at y 184.
 * ------------------------------------------------------------------ */

// head in profile under the sari's ghomta, bowed toward the baby at runtime
const HEAD =
  'M56.3 9.5 C50.3 9.5 45.1 13.8 44.2 20.7 C43.4 27.5 44.2 32.7 46 36.1 L59.7 37 C61.4 35.3 63.2 34.4 64 32.7 C65.3 32.3 66.2 31 65.7 29.7 C66.6 29.3 66.8 28.4 66.3 27.9 C67.1 27.2 68 26.5 67.8 25.8 C67.1 24.1 66.1 22.7 65.4 21.2 C65.2 19.4 64 17.6 62.7 16.4 C62.3 12.9 59.7 9.5 56.3 9.5 Z'
// shoulders, waist and the sari falling to a forward step
const BODY =
  'M44 34 C50 37 58 38 62 39 C66 41 68 45 68 50 C68 58 66 64 66 70 C66 82 65 92 66 100 C69 112 72 140 76 160 C79 170 82 177 86 182 L86 184 L32 184 C33 176 35 168 37 158 C38 140 40 120 41 108 C44 96 44 84 43 72 C42 60 40 48 41 40 C41 37 42 35 44 34 Z'
// the pallu hanging down her back
const PALLU = 'M42 38 C37 52 31 70 25 90 C30 94 37 95 43 96 C44 80 44 60 45 44 Z'
// upper arm down to the elbow, forearm under the baby
const ARM =
  'M58 44 C56 58 57 68 62 73 C70 77 80 74 88 67 L86 63 C79 68 70 70 65 67 C62 62 62 54 63 44 Z'

const FEET_X = 58
const FEET_Y = 184
// glitter stops at HEM_Y, fading in over HEM_FADE units above it
const HEM_Y = 150
const HEM_FADE = 26
const ROCK_PIVOT = [60, 44] as const
const HEAD_PIVOT = [58, 37] as const

// her height and walking pace, in the scene's world units
const FIG_H = 1.15
const PACE = 0.22
// the stretch of field she may use, as shares of the frame width
const PATH_FX0 = 0.6
const PATH_FX1 = 0.95
// how far in front of the near crest she walks, among the flowers
const IN_FRONT = 1
// her feet sink into the grass by this share of her height
const SINK = 0.05

// warm glitter, as on the crests, then the scene's few prism colours and
// the white of a glint
const PALETTE = ['#ffe6bd', '#ffd08a', '#f6c27a', '#ffb877', '#ffd6e4', '#cfe8ff', '#ffffff']

type Pt = { x: number; y: number; ph: number; sp: number; c: number; s: number; a: number; g: number }
type Part = { path: Path2D; pts: Pt[] }
type Node = { x: number; d: number; s: number }

function cradlePath() {
  const p = new Path2D(ARM)
  p.ellipse(75, 60, 15, 8, -0.22, 0, Math.PI * 2) // the wrapped baby
  p.moveTo(95.8, 53)
  p.arc(89, 53, 6.8, 0, Math.PI * 2) // the baby's head
  p.moveTo(76, 51)
  p.ellipse(72, 51, 4, 2.4, -0.2, 0, Math.PI * 2) // her other hand, on the baby
  return p
}

// Scatter points inside each part, keeping every point on the outline and
// a sparse share of the inside, so the edge reads bright and the body dark.
function sample(parts: Path2D[]): Part[] {
  const ctx = document.createElement('canvas').getContext('2d')!
  const inside = (x: number, y: number) => parts.some((p) => ctx.isPointInPath(p, x, y))
  const R = 2
  const ring = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * R, Math.sin((i * Math.PI) / 4) * R])
  return parts.map((path) => {
    const pts: Pt[] = []
    for (let i = 0; i < 9000; i++) {
      const x = Math.random() * 110
      const y = Math.random() * 190
      if (!ctx.isPointInPath(path, x, y)) continue
      const rim = ring.some(([dx, dy]) => !inside(x + dx, y + dy))
      if (!rim && Math.random() > 0.14) continue
      // the lower skirt carries no glitter: it fades out above the grass
      const low = Math.min(1, Math.max(0, (HEM_Y - y) / HEM_FADE))
      if (low <= 0) continue
      const top = 1 - y / 190 // the head and shoulders sit against the bright crest
      const r = Math.random()
      pts.push({
        x,
        y,
        ph: Math.random() * Math.PI * 2,
        sp: 1.5 + Math.random() * 3.5,
        c: r < 0.05 ? 6 : r < 0.13 ? 4 + Math.floor(Math.random() * 2) : Math.floor(Math.random() * 4),
        s: rim ? 1 + Math.random() * 1.2 : 0.7 + Math.random() * 0.6,
        a: (rim ? 0.75 + 0.25 * top : 0.18 + 0.24 * top) * low,
        // one rim point in nine flares now and then, as the crests do
        g: rim && low === 1 && Math.random() < 0.11 ? 0.25 + Math.random() * 0.5 : 0,
      })
    }
    // grouped by colour, so the fill only changes a few times a frame
    pts.sort((a, b) => a.c - b.c)
    return { path, pts }
  })
}

// a soft warm spot, stamped for halos and glints
function glowSprite() {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16)
  r.addColorStop(0, 'rgba(255,246,228,1)')
  r.addColorStop(0.25, 'rgba(255,214,150,0.55)')
  r.addColorStop(1, 'rgba(255,190,110,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 32, 32)
  return c
}

export type FrameBus = { fn: ((f: SceneFrame) => void) | null }

export function Mother({ bus }: { bus: FrameBus }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const scene = canvas?.parentElement
    const ctx = canvas?.getContext('2d')
    if (!canvas || !scene || !ctx) return

    const [pallu, body, cradle, head] = sample([
      new Path2D(PALLU),
      new Path2D(BODY),
      cradlePath(),
      new Path2D(HEAD),
    ])
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const glow = glowSprite()

    let path: Node[] = []
    let sMin = 0
    let sMax = 0
    let s = -1
    let dir = 1
    let facing = 1
    let pause = 0
    let stepT = 0
    let last = -1
    let sizeKey = ''
    let dpr = 1
    let box: number[] | null = null // the area drawn last frame, in canvas pixels
    let dirty = true // rebuild the path: first frame, resize, fonts loaded

    const markDirty = () => (dirty = true)
    document.fonts?.ready.then(markDirty)
    const ro = new ResizeObserver(markDirty)
    ro.observe(scene)

    // text she must keep clear of, in the scene's coordinates
    const textRects = () => {
      const o = scene.getBoundingClientRect()
      const hero = scene.closest('.hero')
      const out: DOMRect[] = []
      hero?.querySelectorAll('.hero-copy > *, .hero-note').forEach((el) => {
        const r = document.createRange()
        r.selectNodeContents(el)
        const b = r.getBoundingClientRect()
        out.push(new DOMRect(b.left - o.left - 24, b.top - o.top - 24, b.width + 48, b.height + 48))
      })
      return out
    }

    const at = (sv: number) => {
      let i = 0
      while (i < path.length - 2 && path[i + 1].s < sv) i++
      const a = path[i], b = path[i + 1]
      const k = b.s > a.s ? (sv - a.s) / (b.s - a.s) : 0
      return { x: a.x + (b.x - a.x) * k, d: a.d + (b.d - a.d) * k }
    }

    const footprint = (f: SceneFrame, x: number, d: number) => {
      const g = f.ground(x, d)
      const [fx, fy, depth] = f.project(x, g, d)
      const [, hy] = f.project(x, g + FIG_H, d)
      const h = fy - hy
      return { fx, fy, h, depth }
    }

    // a line through the flowers just in front of the near ridge's crest,
    // from the middle of the frame to the right, densified so her steps
    // stay even
    const build = (f: SceneFrame) => {
      const raw: { x: number; d: number }[] = []
      for (let fx = PATH_FX0; fx <= PATH_FX1 + 1e-6; fx += 0.01) {
        const c = f.ridgeCrest(fx)
        const d = c.d - IN_FRONT
        raw.push({ x: (c.x * d) / c.d, d }) // the same screen column, nearer
      }
      const nodes: Node[] = []
      for (let i = 0; i < raw.length; i++) {
        const a = raw[i]
        if (i > 0) {
          const p = raw[i - 1]
          const n = Math.ceil(Math.max(Math.abs(a.x - p.x), Math.abs(a.d - p.d)) / 0.15)
          for (let j = 1; j < n; j++) nodes.push({ x: p.x + ((a.x - p.x) * j) / n, d: p.d + ((a.d - p.d) * j) / n, s: 0 })
        }
        nodes.push({ ...a, s: 0 })
      }
      for (let i = 1; i < nodes.length; i++) {
        const a = nodes[i - 1], b = nodes[i]
        b.s = a.s + Math.hypot(b.x - a.x, b.d - a.d)
      }
      path = nodes

      // trim both ends so she never stands under the text or off the edge
      const rects = textRects()
      const clear = (n: Node) => {
        const { fx, fy, h } = footprint(f, n.x, n.d)
        const w = h * 0.35
        if (fx - w < 16 || fx + w > f.W - 16) return false
        return !rects.some((r) => fx + w > r.left && fx - w < r.right && fy > r.top && fy - h < r.bottom)
      }
      let i0 = 0
      while (i0 < nodes.length - 1 && !clear(nodes[i0])) i0++
      let i1 = nodes.length - 1
      while (i1 > i0 && !clear(nodes[i1])) i1--
      sMin = nodes[i0].s
      sMax = nodes[i1].s
      if (s < 0) s = sMin + (sMax - sMin) * 0.3
      s = Math.min(Math.max(s, sMin), sMax)
      if (reduced || f.still) s = (sMin + sMax) / 2
    }

    const local = (px: number, py: number, angle: number) =>
      new DOMMatrix().translate(px, py).rotate((angle * 180) / Math.PI).translate(-px, -py)

    const drawPart = (part: Part, m: DOMMatrix, t: number, still: boolean) => {
      // the dark shape first, so the hills don't show through her
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.setTransform(new DOMMatrix().scale(dpr, dpr).multiply(m))
      ctx.fillStyle = 'rgba(9, 8, 13, 0.92)'
      ctx.fill(part.path)
      // then the glitter
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.globalCompositeOperation = 'lighter'
      const k = Math.min(1.4, Math.max(0.8, Math.hypot(m.a, m.b) * 1.6)) // points grow a little as she nears
      let c = -1
      for (const p of part.pts) {
        const sx = m.a * p.x + m.c * p.y + m.e
        const sy = m.b * p.x + m.d * p.y + m.f
        // a twinkle: mostly low, briefly bright, like the crests
        const w = 0.5 + 0.5 * Math.sin(t * p.sp + p.ph)
        const tw = still ? 0.8 : 0.3 + 0.7 * w * w
        if (p.c !== c) {
          c = p.c
          ctx.fillStyle = PALETTE[c]
        }
        const sz = p.s * k
        ctx.globalAlpha = Math.min(1, p.a * tw * 1.15)
        ctx.fillRect(sx - sz / 2, sy - sz / 2, sz, sz)
        if (p.g === 0) continue
        // a soft halo that now and then swells into a round glow and fades
        const flare = still ? 0 : Math.pow(Math.max(0, Math.sin(t * p.g + p.ph * 3)), 14)
        const r = sz * (2.2 + 4.5 * flare)
        ctx.globalAlpha = 0.18 * tw + 0.8 * flare
        ctx.drawImage(glow, sx - r, sy - r, r * 2, r * 2)
      }
    }

    bus.fn = (f: SceneFrame) => {
      const now = performance.now()
      const t = now / 1000
      const dt = last < 0 ? 0 : Math.min((now - last) / 1000, 0.05)
      last = now
      const still = reduced || f.still

      const key = `${f.W}x${f.H}`
      if (key !== sizeKey) {
        sizeKey = key
        dpr = Math.min(1.5, window.devicePixelRatio || 1)
        canvas.width = Math.round(f.W * dpr)
        canvas.height = Math.round(f.H * dpr)
        box = null
        dirty = true
      }
      if (dirty) {
        build(f)
        dirty = false
      }
      if (path.length < 2) return

      // walk the field, and turn at each end after a short pause
      let walking = false
      if (!still && sMax > sMin) {
        if (pause > 0) pause -= dt
        else {
          walking = true
          s += dir * PACE * dt
          stepT += dt
          if (s >= sMax) { s = sMax; dir = -1; pause = 1.8 }
          if (s <= sMin) { s = sMin; dir = 1; pause = 1.8 }
        }
      }

      const pos = at(s)
      const { fx, fy, h, depth } = footprint(f, pos.x, pos.d)
      if (h <= 2 || depth <= 0) return
      // face the way she moves on screen
      const ahead = at(Math.min(Math.max(s + dir * 0.05, sMin), sMax))
      const dx = footprint(f, ahead.x, ahead.d).fx - fx
      if (Math.abs(dx) > 0.05) facing = Math.sign(dx)

      const u = h / 190
      const step = Math.sin(stepT * Math.PI * 1.5)
      const bob = walking ? -Math.abs(step) * 1.2 : 0
      const sway = walking ? step * 0.02 : 0
      // a slow cradle rock, about one swing every 2.4 seconds
      const rock = still ? 0 : Math.sin((t * Math.PI * 2) / 2.4) * 0.09
      const tilt = 0.16 + rock * 0.3

      // stand her a little into the grass, so her feet are lost in it
      const sink = h * SINK
      const base = new DOMMatrix()
        .translate(fx, fy + sink)
        .scale(u * facing, u)
        .translate(0, bob)
        .rotate((sway * 180) / Math.PI)
        .translate(-FEET_X, -FEET_Y)

      // clear only where she was, and remember where she is now
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      if (box) ctx.clearRect(box[0], box[1], box[2], box[3])
      else ctx.clearRect(0, 0, canvas.width, canvas.height)
      box = [(fx - h) * dpr - 8, (fy - h * 1.3) * dpr - 8, h * 2 * dpr + 16, h * 1.6 * dpr + 16]

      // any ground nearer than her hides her: clip to the sky above it
      ctx.save()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const half = h * 0.7
      const clip = new Path2D()
      clip.moveTo(fx - half, -10)
      for (let k = 0; k <= 8; k++) {
        const cx = fx - half + (2 * half * k) / 8
        clip.lineTo(cx, f.skyline(cx, pos.d - 0.6))
      }
      clip.lineTo(fx + half, -10)
      clip.closePath()
      ctx.clip(clip)

      drawPart(pallu, base, t, still)
      drawPart(body, base, t, still)
      drawPart(cradle, base.multiply(local(ROCK_PIVOT[0], ROCK_PIVOT[1], rock)), t, still)
      drawPart(head, base.multiply(local(HEAD_PIVOT[0], HEAD_PIVOT[1], tilt + rock * 0.4)), t, still)

      // her hem and feet are lost in the grass
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'destination-out'
      const top = fy - h * 0.22
      const gone = fy - h * 0.08
      const g = ctx.createLinearGradient(0, top, 0, gone)
      g.addColorStop(0, 'rgba(0,0,0,0)')
      g.addColorStop(1, 'rgba(0,0,0,1)')
      ctx.fillStyle = g
      ctx.fillRect(fx - h, top, h * 2, gone - top)
      ctx.fillStyle = '#000'
      ctx.fillRect(fx - h, gone - 0.5, h * 2, sink + h * 0.2)
      ctx.restore()
      ctx.globalCompositeOperation = 'source-over'
    }

    return () => {
      bus.fn = null
      ro.disconnect()
    }
  }, [bus])

  return <canvas ref={ref} className="mother" aria-hidden="true" />
}
