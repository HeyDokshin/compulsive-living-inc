/**
 * A little plant from its recipe (`plant` on a model): round stalks, whorls of thin leaves or petals, round hearts.
 * What a flower is made of, where voxels would make bricks of its petals. Pure; tested in tests/engine/models/plant-mesh.test.ts.
 */
import { z } from 'zod'
import { leafSheet, stalk, type SheetVertex } from './sheet'
import type { GeometryData } from './voxelModel'

const at = z.tuple([z.number(), z.number(), z.number()])

/** Everything in voxels from where the plant stands; `key`: the palette's character. */
export const PlantSchema = z.object({
  /** It does not move with the wind (a heap of earth, sticks). */
  still: z.boolean().default(false),
  /** Round stalks through points: x, y, z and the radius there. */
  stalks: z.array(z.object({ key: z.string(), through: z.array(z.tuple([z.number(), z.number(), z.number(), z.number().positive()])).min(2) })).default([]),
  /** Leaves or petals all round a point. */
  whorls: z
    .array(
      z.object({
        key: z.string(),
        at,
        count: z.number().int().min(1).max(40),
        /** How far from that point they start, and how far round the first one is turned (radians). */
        out: z.number().min(0).default(0),
        turn: z.number().default(0),
        /** Each one's own shape: see `SheetSpec`. */
        rise: z.number(),
        curl: z.number().default(0),
        length: z.number().positive(),
        width: z.number().positive(),
        cup: z.number().default(0.4),
        outline: z.enum(['blade', 'leaf', 'petal', 'heart']).default('petal'),
        rows: z.number().int().min(1).max(10).default(5),
        cols: z.number().int().min(1).max(6).default(2),
        /** How bright its colour is at the root and at the end (1: as the palette has it). */
        root: z.number().min(0).max(2).default(0.7),
        tip: z.number().min(0).max(2).default(1),
        /** How unlike they are (0…1): their length, their lift. */
        vary: z.number().min(0).max(1).default(0.12),
      }),
    )
    .default([]),
  /** Round hearts and buds: the radius across and up. */
  balls: z.array(z.object({ key: z.string(), at, r: z.tuple([z.number().positive(), z.number().positive()]) })).default([]),
})
export type PlantDef = z.infer<typeof PlantSchema>

export interface PlantGeometry extends GeometryData {
  /** Per vertex: its colour is so many times the palette's. */
  tone: number[]
}

/** A steady −1…1 from two numbers. */
function sway(a: number, b: number): number {
  const n = Math.sin(a * 12.9898 + b * 78.233 + 0.5) * 43758.5453
  return (n - Math.floor(n)) * 2 - 1
}
/** How far a plant's normals turn to the sky: petals and leaves let the light through, they are never black. */
const SOFT = 0.45
const BALL = { rows: 4, cols: 10 }
/** How unlike in brightness the leaves of one whorl are. */
const SHADES = 0.05

export function buildPlant(plant: PlantDef, palette: Record<string, string>): PlantGeometry {
  const out: PlantGeometry = { position: [], normal: [], colorIndex: [], index: [], tone: [] }
  const chars = Object.keys(palette)
  const triangle = (a: number, b: number, c: number) => void out.index.push(a, b, c)
  const add =
    (key: string, tone: (u: number, v: number) => number, soft = SOFT): SheetVertex =>
    (u, v, x, y, z, nx, ny, nz) => {
      const up = ny * (1 - soft) + soft
      const l = Math.hypot(nx * (1 - soft), up, nz * (1 - soft)) || 1
      out.position.push(x, y, z)
      out.normal.push((nx * (1 - soft)) / l, up / l, (nz * (1 - soft)) / l)
      out.colorIndex.push(chars.indexOf(key) + 1)
      out.tone.push(tone(u, v))
      return out.position.length / 3 - 1
    }
  for (const s of plant.stalks)
    stalk(
      s.through,
      6,
      add(s.key, (u) => 0.72 + 0.28 * u, 0.3),
      triangle,
    )
  plant.whorls.forEach((w, n) => {
    // (a vein or a fold down the middle, a shade darker; the very edge a shade lighter)
    let own = 1
    const vertex = add(w.key, (u, v) => own * (w.root + (w.tip - w.root) * Math.min(1, u * 1.4)) * (0.87 + 0.13 * Math.abs(v)))
    for (let k = 0; k < w.count; k++) {
      own = 1 + sway(k, n * 7 + 5) * SHADES
      const yaw = w.turn + (k / w.count) * Math.PI * 2 + sway(k, n * 7 + 1) * w.vary * 0.5
      leafSheet(
        {
          x: w.at[0] + Math.cos(yaw) * w.out,
          y: w.at[1],
          z: w.at[2] + Math.sin(yaw) * w.out,
          yaw,
          rise: w.rise + sway(k, n * 7 + 2) * w.vary,
          curl: w.curl + sway(k, n * 7 + 3) * w.vary,
          length: w.length * (1 + sway(k, n * 7 + 4) * w.vary),
          width: w.width,
          cup: w.cup,
          outline: w.outline,
          rows: w.rows,
          cols: w.cols,
        },
        vertex,
        triangle,
      )
    }
  })
  for (const b of plant.balls) {
    const vertex = add(b.key, (u) => 1.08 - 0.45 * u, 0.2)
    let before = -1
    for (let r = 0; r <= BALL.rows; r++) {
      const down = (r / BALL.rows) * Math.PI
      let first = -1
      for (let c = 0; c < BALL.cols; c++) {
        const a = (c / BALL.cols) * Math.PI * 2
        const x = Math.sin(down) * Math.cos(a)
        const z = Math.sin(down) * Math.sin(a)
        const i = vertex(r / BALL.rows, 0, b.at[0] + x * b.r[0], b.at[1] + Math.cos(down) * b.r[1], b.at[2] + z * b.r[0], x, Math.cos(down), z)
        if (c === 0) first = i
      }
      if (before >= 0)
        for (let c = 0; c < BALL.cols; c++) {
          const n = (c + 1) % BALL.cols
          triangle(before + c, before + n, first + n)
          triangle(before + c, first + n, first + c)
        }
      before = first
    }
  }
  return out
}
