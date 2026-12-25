/**
 * A little plant from its recipe (`plant` on a model): round stalks, whorls of thin leaves or petals, round hearts,
 * fruit, and the earth it stands in. What a flower is made of, where voxels would make bricks of its petals. Pure; tested in tests/engine/models/plant-mesh.test.ts.
 */
import { z } from 'zod'
import { crumbs, fruit, mound, sway, type PlantCorner } from './plantSolids'
import { leafSheet, stalk, type SheetVertex } from './sheet'
import type { GeometryData } from './voxelModel'

const at = z.tuple([z.number(), z.number(), z.number()])
/** How it shines: 0 not at all, 0.2 a waxy leaf, 0.5 a tomato. */
const shine = z.number().min(0).max(1)
/** It lies on the ground, or is what does not give: the wind does not bend it. */
const rests = z.boolean().default(false)

/** Something round by its profile, a smooth curve: a fruit, a root, a cob. */
export const FruitSchema = z.object({
  key: z.string(),
  /** Where its axis starts, and which way it goes. */
  at,
  along: at.default([0, 1, 0]),
  /** [radius, how far along the axis] from one end to the other. */
  profile: z.array(z.tuple([z.number().min(0), z.number()])).min(3),
  /** Wider one way than the other. */
  oval: z.tuple([z.number().positive(), z.number().positive()]).default([1, 1]),
  rows: z.number().int().min(3).max(24).default(8),
  sides: z.number().int().min(5).max(32).default(12),
  /** Grooves from end to end (a pumpkin): how many, how deep (a share of the radius). */
  ribs: z.object({ count: z.number().int().min(3).max(16), depth: z.number().min(0).max(0.5) }).optional(),
  /** Rows of round grains (a cob, a berry): from end to end, around, and how far they stand out (voxels). */
  grains: z.object({ rows: z.number().int().min(2).max(14), around: z.number().int().min(4).max(16), high: z.number().positive() }).optional(),
  /** Pips on its skin, of another colour. */
  seeds: z.object({ key: z.string(), count: z.number().int().min(1).max(60), size: z.number().positive() }).optional(),
  /** Another colour comes in between these shares of its length (the purple top of a turnip). */
  over: z.object({ key: z.string(), from: z.number(), to: z.number() }).optional(),
  /** Streaks of another colour from end to end, ragged (a watermelon). */
  streaks: z.object({ key: z.string(), count: z.number().int().min(2).max(12) }).optional(),
  /** How uneven it grew (a potato). */
  lumpy: z.number().min(0).max(1).default(0),
  /** How bright its colour is at its start and at its end. */
  tone: z.tuple([z.number(), z.number()]).default([0.84, 1.04]),
  shine: shine.default(0.5),
  rests,
})

/** A low heap of loose earth, its edge under the ground; it never bends and never shines. */
export const MoundSchema = z.object({
  key: z.string(),
  at: at.default([0, 0, 0]),
  r: z.number().positive(),
  high: z.number().positive(),
  /** How lumpy it is (1: dug by hand), and how many crumbs lie about its edge. */
  lumps: z.number().min(0).max(2).default(1),
  clods: z.number().int().min(0).max(24).default(6),
})

/** Everything in voxels from where the plant stands; `key`: the palette's character. */
export const PlantSchema = z.object({
  /** It does not move with the wind (a heap of earth, sticks). */
  still: z.boolean().default(false),
  /** Round stalks through points: x, y, z and the radius there. */
  stalks: z
    .array(
      z.object({
        key: z.string(),
        shine: shine.default(0),
        rests,
        through: z.array(z.tuple([z.number(), z.number(), z.number(), z.number().positive()])).min(2),
      }),
    )
    .default([]),
  /** Leaves or petals all round a point. */
  whorls: z
    .array(
      z.object({
        key: z.string(),
        shine: shine.default(0),
        rests,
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
  fruits: z.array(FruitSchema).default([]),
  mounds: z.array(MoundSchema).default([]),
  /** Round hearts and buds: the radius across and up. */
  balls: z.array(z.object({ key: z.string(), at, r: z.tuple([z.number().positive(), z.number().positive()]) })).default([]),
})
export type PlantDef = z.infer<typeof PlantSchema>

export interface PlantGeometry extends GeometryData {
  /** Per vertex: its colour is so many times the palette's. */
  tone: number[]
  /** Per vertex, three numbers (0…1): how it shines, whether it is loose earth (1; a crumb of it: `CRUMB`), whether the wind bends it. */
  living: number[]
}

/** How far a plant's normals turn to the sky: petals and leaves let the light through, they are never black. */
const SOFT = 0.45
/** Loose earth that is a crumb by itself (`living`). */
export const CRUMB = 0.8
/** A stalk nowhere thicker than this (voxels) has four sides. */
const THREAD = 0.15
const BALL = { rows: 4, cols: 10 }
/** How unlike in brightness the leaves of one whorl are. */
const SHADES = 0.05

/** `fine`: 1 close up; less: fewer pieces to a leaf, for a copy seen from far away. */
export function buildPlant(plant: PlantDef, palette: Record<string, string>, fine = 1): PlantGeometry {
  const share: number[] = []
  const mixed: number[] = []
  const out: PlantGeometry = { position: [], normal: [], colorIndex: [], index: [], tone: [], living: [], blend: { with: mixed, share } }
  const chars = Object.keys(palette)
  const few = (n: number, least: number) => Math.max(least, Math.round(n * fine))
  /** How what is added next shines, whether it is earth, whether it bends. */
  let living: [number, number, number] = [0, 0, 1]
  const live = (s: { shine: number; rests: boolean }) => void (living = [s.shine, 0, Number(!s.rests)])
  const corner: PlantCorner = (key, p, n, tone, over) => {
    out.position.push(...p)
    out.normal.push(...n)
    out.colorIndex.push(chars.indexOf(key) + 1)
    out.tone.push(tone)
    out.living.push(...living)
    mixed.push(over ? chars.indexOf(over.key) + 1 : 0)
    share.push(over?.share ?? 0)
    return out.position.length / 3 - 1
  }
  const triangle = (a: number, b: number, c: number) => void out.index.push(a, b, c)
  const add =
    (key: string, tone: (u: number, v: number) => number, soft = SOFT): SheetVertex =>
    (u, v, x, y, z, nx, ny, nz) => {
      const up = ny * (1 - soft) + soft
      const l = Math.hypot(nx * (1 - soft), up, nz * (1 - soft)) || 1
      return corner(key, [x, y, z], [(nx * (1 - soft)) / l, up / l, (nz * (1 - soft)) / l], tone(u, v))
    }
  for (const s of plant.stalks) {
    live(s)
    const thin = Math.max(...s.through.map((p) => p[3])) < THREAD
    stalk(
      s.through,
      few(thin ? 4 : 6, 3),
      add(s.key, (u) => 0.72 + 0.28 * u, 0.3),
      triangle,
    )
  }
  plant.whorls.forEach((w, n) => {
    live(w)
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
          rows: few(w.rows, 2),
          cols: few(w.cols, 1),
        },
        vertex,
        triangle,
      )
    }
  })
  for (const f of plant.fruits) {
    live(f)
    fruit(f, fine, corner, triangle)
  }
  for (const m of plant.mounds) {
    living = [0, 1, 0]
    const high = mound(m, fine, corner, triangle)
    living = [0, CRUMB, 0]
    crumbs(m, high, fine, corner, triangle)
  }
  living = [0, 0, 1]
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
