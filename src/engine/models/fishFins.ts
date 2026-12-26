/**
 * The fins of a fish (pure, no three.js): thin sheets stretched between rays, darker along them, drawn in a little between
 * their tips; seen from both sides.
 */
import { z } from 'zod'
import { clamp, curve, CurveSchema, Key, smooth } from './fishPaint'
import { add, cross, mix, unit, type FishSheets, type P3, type Point } from './fishSheet'
import type { FishSkin } from './fishSkin'

/** What every fin is made of. */
const Membrane = {
  key: Key,
  /** The colour it passes into towards its edge, from this share of the way out. */
  edge: z.object({ key: Key, from: z.number().default(0.4), full: z.number().default(1) }).optional(),
  /** Bars across its rays: by the share of the way out. */
  bars: z.array(z.object({ key: Key, from: z.number(), to: z.number() })).default([]),
  rays: z.number().int().min(2).max(40).default(9),
  /** How far it is cut in between the rays (0: whole, 1: free spines), over which part of the fin (0…1, all of it). */
  notch: z.number().min(0).max(1).default(0.1),
  spiny: z.tuple([z.number(), z.number()]).default([0, 1]),
  /** How far the tips of its rays trail back (of their length). */
  curl: z.number().default(0.12),
}

export const FinSchema = z.discriminatedUnion('is', [
  /** Along the back (0°), the belly (180°) or both edges of a flat one (90°), from the head (`from`) back (`to`). */
  z.object({
    is: z.literal('edge'),
    side: z.number().default(0),
    from: z.number(),
    to: z.number(),
    /** How high it is, front to back (0…1), voxels. */
    high: CurveSchema,
    /** How far its first and its last ray lean back (degrees). */
    lean: z.tuple([z.number(), z.number()]).default([25, 45]),
    ...Membrane,
  }),
  /** The tail: how long its rays are, from the lowest (0) to the highest (1), and the angles of those two. */
  z.object({
    is: z.literal('tail'),
    long: CurveSchema,
    spread: z.tuple([z.number(), z.number()]).default([-38, 38]),
    /** Half as high at its root (voxels). */
    root: z.number().positive(),
    /** Where the root is, by the length of the body, and whether it lies flat. */
    at: z.number().default(0.03),
    flat: z.boolean().default(false),
    ...Membrane,
  }),
  /** A pair standing out from the sides. */
  z.object({
    is: z.literal('pair'),
    /** Where: the share of the length, degrees from the top. */
    at: z.tuple([z.number(), z.number()]),
    long: CurveSchema,
    /** How far it stands off the body (0 along it, 90 straight out) and hangs down; how wide it opens; how it is turned about its middle (0 upright, 90 lying). */
    out: z.number().default(40),
    drop: z.number().default(15),
    open: z.number().default(50),
    turn: z.number().default(20),
    /** As wide at its root (voxels). */
    root: z.number().positive().default(1),
    /** Only one of them, on the right (the upper side of one that lies on its flank). */
    one: z.boolean().default(false),
    ...Membrane,
  }),
])
export type Fin = z.infer<typeof FinSchema>

const RAD = Math.PI / 180
/** A ray and the skin between two of them against the fin's colour. */
const RAY = 0.76
const WEB = 1.1
/** How deep its root is sunk in the body (voxels). */
const SUNK = 0.5

interface Shape {
  root(t: number): P3
  way(t: number): P3
  long(t: number): number
  /** Where the tips trail to. */
  back: P3
}

function shapes(f: Fin, body: FishSkin): Shape[] {
  if (f.is === 'edge') {
    const high = curve(f.high)
    return (f.side % 180 ? [1, -1] : [1]).map((side) => {
      const up: P3 = f.side % 180 ? [0, 0, side] : [0, f.side ? -1 : 1, 0]
      return {
        root: (t) => add(body.point(f.from + (f.to - f.from) * t, f.side * side), up, -SUNK),
        way: (t) => {
          const lean = (f.lean[0] + (f.lean[1] - f.lean[0]) * t) * RAD
          return add([-Math.sin(lean), 0, 0], up, Math.cos(lean))
        },
        long: (t) => high(t) + SUNK,
        back: [-1, 0, 0],
      }
    })
  }
  if (f.is === 'tail') {
    const long = curve(f.long)
    const lie = (y: number): readonly [number, number] => (f.flat ? [0, y] : [y, 0])
    const [low, high] = [body.point(f.at, 180), body.point(f.at, 0)]
    const middle = mix(low, high, 0.5)
    return [
      {
        root: (t) => add(middle, [0, ...lie((t * 2 - 1) * f.root)]),
        way: (t) => {
          const a = (f.spread[0] + (f.spread[1] - f.spread[0]) * t) * RAD
          return [-Math.cos(a), ...lie(Math.sin(a))]
        },
        long,
        back: [-1, 0, 0],
      },
    ]
  }
  const long = curve(f.long)
  return (f.one ? [1] : [1, -1]).map((side) => {
    const [out, drop, turn] = [f.out * RAD, f.drop * RAD, f.turn * RAD]
    const way: P3 = [-Math.cos(out) * Math.cos(drop), -Math.sin(drop), Math.sin(out) * Math.cos(drop)]
    const up = unit(add([0, 1, 0], way, -way[1]))
    const aside = cross(way, up)
    const wide = add([up[0] * Math.cos(turn), up[1] * Math.cos(turn), up[2] * Math.cos(turn)], aside, Math.sin(turn))
    const flip = (p: P3): P3 => [p[0], p[1], p[2] * side]
    const { p, n } = body.on(f.at[0], f.at[1])
    const root = add(p, n, -SUNK * 0.6)
    return {
      root: (t) => flip(add(root, wide, (t - 0.5) * f.root)),
      way: (t) => {
        const a = (t - 0.5) * f.open * RAD
        return flip(add([way[0] * Math.cos(a), way[1] * Math.cos(a), way[2] * Math.cos(a)], wide, Math.sin(a)))
      },
      long,
      back: [-1, 0, 0],
    }
  })
}

export function buildFin(f: Fin, body: FishSkin, out: FishSheets, colorOf: (key: string) => number, fine: number): void {
  const rays = Math.max(3, Math.round(f.rays * Math.min(1, fine * 1.15)))
  const columns = 2 * rays - 1
  // rows run where a bar begins too, and closer to the ragged edge
  const steps = new Set(fine < 0.8 ? [0, 0.55, 1] : [0, 0.3, 0.62, 0.86, 1])
  for (const b of f.bars) for (const q of [b.from, b.to]) if (q > 0 && q < 1) steps.add(q)
  const rows = [...steps].sort((a, b) => a - b)
  const edge = f.edge ? { up: colorOf(f.edge.key) } : {}
  // (each strip between two rows is of one colour: a bar begins and ends with a row)
  const dyes = rows.slice(1).map((q, i) => {
    const bar = f.bars.find((b) => (q + rows[i]!) / 2 > b.from && (q + rows[i]!) / 2 < b.to)
    return bar ? { own: colorOf(bar.key) } : { own: colorOf(f.key), ...edge }
  })
  for (const shape of shapes(f, body)) {
    const place = (t: number, q: number, less = 1): P3 => {
      const long = shape.long(t) * q * less
      return add(add(shape.root(t), shape.way(t), long), shape.back, long * q * f.curl)
    }
    const grid = rows.map((q) =>
      Array.from({ length: columns }, (_, i): Point => {
        const t = i / (columns - 1)
        const ray = i % 2 === 0
        const cut = !ray && t >= f.spiny[0] && t <= f.spiny[1] ? 1 - f.notch : ray ? 1 : 0.94
        const p = place(t, q, cut)
        const n = cross(add(place(Math.min(1, t + 0.02), q), place(Math.max(0, t - 0.02), q), -1), shape.way(t))
        const tone = (ray ? RAY + 0.12 * q : WEB) * (0.86 + 0.14 * smooth(0, 0.3, q))
        const up = f.edge ? clamp((q - f.edge.from) / (f.edge.full - f.edge.from), 0, 1) : 0
        return { p, n: unit(n), s: t, v: q, x: t, y: q, round: 0, side: 1, tone, up, down: 0 }
      }),
    )
    for (const face of [1, -1]) {
      const sheet = face > 0 ? grid : grid.map((row) => row.map((v) => ({ ...v, n: [-v.n[0], -v.n[1], -v.n[2]] as P3 })))
      for (let i = 0, from = 0; i < dyes.length; i++) {
        if (i + 1 < dyes.length && dyes[i + 1]!.own === dyes[i]!.own) continue
        out.stretch(sheet.slice(from, i + 2), dyes[i]!, null, (_, k) => k % 2 === 0)
        from = i + 1
      }
    }
  }
}
