/**
 * What is painted on a fish (pure, no three.js): bands, stripes, patches and dapples are cut out of its skin along their own
 * edges, so they are clean however coarse the skin; dots and thin lines are laid over it. Lengths are in voxels, places
 * along the body are shares of it (0 the root of the tail, 1 the tip of the snout), across it −1 the belly … 1 the back.
 */
import { z } from 'zod'

export const Key = z.string().length(1)
/** A line through points, smooth and never overshooting them. */
export const CurveSchema = z.array(z.tuple([z.number(), z.number()])).min(1)
export type Curve = (at: number) => number

/** The part of the skin a mark keeps to. */
const Where = {
  from: z.number().default(-1),
  to: z.number().default(1.2),
  low: z.number().default(-1.01),
  high: z.number().default(1.01),
}

export const MarkSchema = z.discriminatedUnion('is', [
  /** Bands across it: `count` of them, `step` of its length apart, each leaning by so many voxels a voxel up, wavering, and narrowing downwards. */
  z.object({
    is: z.literal('band'),
    key: Key,
    at: z.number(),
    half: z.number().positive(),
    count: z.number().int().min(1).max(40).default(1),
    step: z.number().default(0.1),
    lean: z.number().default(0),
    bow: z.number().default(0),
    wave: z.number().default(0),
    waves: z.number().default(0.6),
    taper: z.number().min(0).max(1).default(0),
    ...Where,
  }),
  /** One along it, through these places, so wide on either side (both in heights, as everything across it is). */
  z.object({ is: z.literal('stripe'), key: Key, line: CurveSchema, half: CurveSchema, ...Where }),
  /** One patch, round or ragged, so far each way (voxels along, heights across); `side`: on one side only. */
  z.object({
    is: z.literal('patch'),
    key: Key,
    at: z.tuple([z.number(), z.number()]),
    r: z.tuple([z.number().positive(), z.number().positive()]),
    rough: z.number().min(0).max(0.6).default(0),
    seed: z.number().default(1),
    side: z.union([z.literal(1), z.literal(-1)]).optional(),
  }),
  /** Marbling: blots of about this size, `long` times longer than high, covering the more the lower `over` is. */
  z.object({
    is: z.literal('dapple'),
    key: Key,
    size: z.number().positive(),
    long: z.number().positive().default(1),
    over: z.number().min(0).max(1).default(0.58),
    seed: z.number().default(1),
    ...Where,
  }),
  /** Small round spots strewn evenly; `ring`: each in a ring of another colour. */
  z.object({
    is: z.literal('dots'),
    key: Key,
    count: z.number().int().min(1).max(160),
    r: z.tuple([z.number().positive(), z.number().positive()]),
    ring: Key.optional(),
    seed: z.number().default(1),
    ...Where,
  }),
  /** A thin line on it (the mouth, the side line): so wide at its middle, thinning to its ends. */
  z.object({ is: z.literal('line'), key: Key, line: CurveSchema, half: z.number().positive(), tone: z.number().default(1) }),
])
export type Mark = z.infer<typeof MarkSchema>
/** Those cut out of the skin. */
type Cut = Exclude<Mark, { is: 'dots' | 'line' }>
export const isCut = (m: Mark): m is Cut => m.is !== 'dots' && m.is !== 'line'

/** Where a point of the skin is, as marks ask: share of the length, share of the height, voxels along and across, voxels round it from the top (left of it below 0), which side. */
export interface Spot {
  s: number
  v: number
  x: number
  y: number
  round: number
  side: number
}

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
export const hash = (x: number, y: number, seed: number) => {
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453
  return h - Math.floor(h)
}
/** Round blots about a unit across, none of them in line with the others: −0.7…0.7. */
function noise(x: number, y: number, seed: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)]
  const [a, b] = [x - i, y - j]
  const [u, v] = [smooth(0, 1, a), smooth(0, 1, b)]
  const slope = (k: number, l: number) => {
    const turn = hash(i + k, j + l, seed) * 2 * Math.PI
    return Math.cos(turn) * (a - k) + Math.sin(turn) * (b - l)
  }
  const low = slope(0, 0) * (1 - u) + slope(1, 0) * u
  const high = slope(0, 1) * (1 - u) + slope(1, 1) * u
  return low * (1 - v) + high * v
}

/** Through the points (sorted by the first number) without overshooting (Fritsch–Carlson); level past the ends. */
export function curve(points: ReadonlyArray<readonly [number, number]>): Curve {
  const n = points.length
  if (n === 1) return () => points[0]![1]
  const slope = points.slice(1).map(([x, y], i) => (y - points[i]![1]) / Math.max(1e-6, x - points[i]![0]))
  const m = points.map((_, i) => {
    const [a, b] = [slope[i - 1], slope[i]]
    if (a === undefined) return b!
    if (b === undefined) return a
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  return (at) => {
    if (at <= points[0]![0]) return points[0]![1]
    if (at >= points[n - 1]![0]) return points[n - 1]![1]
    let i = 0
    while (at > points[i + 1]![0]) i++
    const [x0, y0] = points[i]!
    const [x1, y1] = points[i + 1]!
    const h = x1 - x0
    const t = (at - x0) / h
    const [t2, t3] = [t * t, t * t * t]
    return y0 * (2 * t3 - 3 * t2 + 1) + m[i]! * h * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + m[i + 1]! * h * (t3 - t2)
  }
}

/** Over how much of the body a stripe rounds off at either end. */
const ROUND_END = 0.022
/** How near the edge of its place marbling thins out: in heights, and along. */
const FADE = [0.35, 0.07] as const

/** Whether a point is on a mark of a body so `long` (voxels). */
function covers(mark: Cut, long: number): (at: Spot) => boolean {
  const inside = 'from' in mark ? (p: Spot) => p.s >= mark.from && p.s <= mark.to && p.v >= mark.low && p.v <= mark.high : () => true
  switch (mark.is) {
    case 'band':
      return (p) => {
        if (!inside(p)) return false
        const x = p.x - mark.at * long - mark.lean * p.y - mark.bow * p.v * p.v + mark.wave * Math.sin(p.y * mark.waves + mark.at * 9)
        const n = clamp(Math.round(x / (mark.step * long)), 0, mark.count - 1)
        const share = (p.v - Math.max(-1, mark.low)) / (Math.min(1, mark.high) - Math.max(-1, mark.low))
        return Math.abs(x - n * mark.step * long) < mark.half * (1 - mark.taper * (1 - clamp(share, 0, 1)))
      }
    case 'stripe': {
      const [line, half] = [curve(mark.line), curve(mark.half)]
      const [a, b] = [mark.line[0]![0], mark.line.at(-1)![0]]
      // (measured in heights of the body there, so it runs with it; its ends are round)
      return (p) => {
        if (p.s < a || p.s > b || !inside(p)) return false
        const end = 1 - clamp(Math.min(p.s - a, b - p.s) / ROUND_END, 0, 1)
        return Math.abs(p.v - line(p.s)) < half(p.s) * Math.sqrt(1 - end * end)
      }
    }
    case 'patch':
      return (p) => {
        if (mark.side && mark.side !== p.side) return false
        const x = (p.x - mark.at[0] * long) / mark.r[0]
        const y = (p.v - mark.at[1]) / mark.r[1]
        const turn = Math.atan2(y, x)
        const edge = 1 + mark.rough * (Math.sin(turn * 3 + mark.seed) * 0.6 + Math.sin(turn * 5 + mark.seed * 2.3) * 0.4)
        return Math.hypot(x, y) < edge
      }
    case 'dapple':
      return (p) => {
        if (!inside(p)) return false
        const [x, y] = [p.x / (mark.size * mark.long), p.round / mark.size]
        // (blots close before the edge of where they may be, not cut off by it)
        const near = Math.min((p.v - mark.low) / FADE[0], (p.s - mark.from) / FADE[1], (mark.to - p.s) / FADE[1])
        const over = mark.over + (1 - clamp(near, 0, 1)) * 0.35
        // (evenly about a half, whatever share is asked for)
        return 0.5 + 0.8 * (noise(x * 0.72, y * 0.72, mark.seed) + 0.3 * noise(x * 1.5 + 7, y * 1.5, mark.seed + 5)) > over
      }
  }
}

/** The colour of a mark at a point, the last of them that is there; null: the skin's own. */
export function painter(marks: readonly Mark[], long: number): (at: Spot) => string | null {
  const cuts = marks.filter(isCut).map((m) => ({ key: m.key, on: covers(m, long) }))
  return (at) => {
    for (let i = cuts.length - 1; i >= 0; i--) if (cuts[i]!.on(at)) return cuts[i]!.key
    return null
  }
}

const TRIES = 24
/** Places for `count` dots (shares along and across), each as far from the others as the best of `TRIES` gets. */
export function strew(m: Extract<Mark, { is: 'dots' }>, long: number, high: number): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (let i = 0; i < m.count; i++) {
    let best: [number, number] = [0, 0]
    let far = -1
    for (let k = 0; k < TRIES; k++) {
      const s = m.from + (Math.min(1, m.to) - m.from) * hash(i, k, m.seed)
      const v = Math.max(-0.95, m.low) + (Math.min(0.95, m.high) - Math.max(-0.95, m.low)) * hash(k, i, m.seed + 3)
      const d = Math.min(9e9, ...out.map(([a, b]) => Math.hypot((a - s) * long, (b - v) * high)))
      if (d > far) [best, far] = [[s, v], d]
    }
    out.push(best)
  }
  return out
}
