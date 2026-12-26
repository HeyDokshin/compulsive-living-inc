/**
 * Things as a joiner, a turner and an upholsterer would make them (pure, no three.js; tests in
 * tests/engine/models/made.test.ts): boards with their edges taken off, turned legs and pots, bent wire, cushions with
 * piping, cloth, paper and leaves, cut-out panels with a picture on them. Every shape is one piece of one material.
 * How to write one: docs/06-modding.md.
 *
 * Lengths are the model's voxels; x and z are counted from the middle of the thing, y from the ground it stands on.
 */
import { z } from 'zod'
import { HARD_SURFACES } from '../render/hardSurfaces'
import { SheetFields } from './canvas'
import { SHAPES } from './madeShapes'
import { chance, frameAt, Solid, turned, within, WORLD, type Frame, type P3, type SolidData } from './solid'

const Point = z.tuple([z.number(), z.number(), z.number()])
const Flat = z.tuple([z.number(), z.number()])
const Key = z.string().length(1)

/** What it can be made of → the surface drawn on it, or the finish it is drawn with (render/opticalFinish.ts). */
export const MATERIALS = {
  wood: 'wood-x',
  painted: 'painted',
  bark: 'bark',
  stone: 'stone',
  brick: 'brick',
  plaster: 'plaster',
  clay: 'clay',
  cloth: 'cloth',
  linen: 'linen',
  leather: 'leather',
  wicker: 'wicker',
  paper: 'paper',
  wax: 'wax',
  peel: 'peel',
  iron: 'iron',
  enamel: 'enamel',
  flame: 'flame',
  plain: 'plain',
  brass: 'metal!',
  steel: 'metal!',
  glaze: 'glaze!',
  glass: 'glass!',
} as const
export type MadeOf = keyof typeof MATERIALS
/** How a group of pieces is drawn: most in one draw, metal, glaze and glass by materials of their own. */
export type MadeFinish = 'hard' | 'metal' | 'glaze' | 'glass'
export const finishOf = (of: MadeOf): MadeFinish => (MATERIALS[of].endsWith('!') ? (MATERIALS[of].slice(0, -1) as MadeFinish) : 'hard')
export const kindOf = (of: MadeOf): number => (finishOf(of) === 'hard' ? HARD_SURFACES[MATERIALS[of] as keyof typeof HARD_SURFACES] : 0)

/**
 * Any shape can be made again: on the other side (`x`: left and right, `z`: front and back, `xz`: all four), and in a row
 * or a ring. `needs`: the picture it comes with; an entity whose palette has '' in the place of that one goes without it.
 */
const Again = {
  needs: z.string().optional(),
  mirror: z.enum(['x', 'z', 'xz']).optional(),
  repeat: z
    .object({
      count: z.number().int().min(1).max(64),
      /** Each one this far from the last (voxels), turned by so many degrees round the upright through `about` (x, z). */
      step: Point.default([0, 0, 0]),
      turn: z.number().default(0),
      about: Flat.default([0, 0]),
    })
    .optional(),
}
const Common = {
  key: Key,
  /** How much lighter or darker than its colour (1: as it is). */
  tone: z.number().min(0.2).max(2).default(1),
  ...Again,
}

/**
 * A second colour that comes in along a shape: none of it at `from`, nothing else at `to` (shares of the way from its one end
 * to the other; either may be the greater, or lie beyond the ends). `side`: on this side of it alone (degrees round: 0 is
 * the front of an upright one, 90 its right), like the cheek of a peach the sun has reddened.
 */
const Over = z.object({ key: Key, from: z.number().default(-1), to: z.number().default(0), side: z.number().optional() })
export type Over = z.infer<typeof Over>

/** A board, a beam, a leg: straight or bent, from one end to the other, the grain along it. */
const Board = z.object({
  is: z.literal('board'),
  ...Common,
  from: Point,
  to: Point,
  /** Its width (level across it; along x for an upright one) and its thickness. `end`: the same at `to`, for one that tapers. */
  size: Flat,
  end: Flat.optional(),
  /** Degrees it is turned round its own length. */
  roll: z.number().default(0),
  /** How far its middle is bent out of the straight line (voxels). */
  bend: Point.default([0, 0, 0]),
  /** How much of its edges is taken off (voxels; by default as suits its thickness). */
  edge: z.number().min(0).max(4).optional(),
  /** How unlike its neighbours it is, in size, place and tone (0: a machine's). */
  uneven: z.number().min(0).max(4).default(1),
})

/** Anything round: turned on a lathe by its profile. */
const Turned = z.object({
  is: z.literal('turned'),
  ...Common,
  at: Point,
  /** The way its axis points. */
  along: Point.default([0, 1, 0]),
  /** [radius, how far along the axis], from one end to the other: up the outside and down the inside. Ends off the axis are closed flat. */
  profile: z.array(Flat).min(2).max(64),
  /** The profile is a curve through its points. */
  smooth: z.boolean().default(false),
  /** How much of its sharp corners is taken off (voxels). */
  edge: z.number().min(0).max(4).default(0.25),
  sides: z.number().int().min(3).max(48).optional(),
  /** Flat sides with edges between them (a lantern, a square leg). */
  flat: z.boolean().default(false),
  /** Wider one way than the other: its breadth across (level) and up, times the radius. */
  oval: Flat.default([1, 1]),
  /** Grooves along it, all round: how many (one: down its front), how deep (a share of the radius): a pumpkin, the staves of a barrel, a peach. */
  ribs: z.object({ count: z.number().int().min(1).max(40), depth: z.number().min(-0.5).max(0.5) }).optional(),
  over: Over.optional(),
})

/** Something thin and round bent along a path: a handle, a wire, a branch, a rim. */
const Tube = z.object({
  is: z.literal('tube'),
  ...Common,
  path: z.array(Point).min(2).max(64),
  /** Its radius: one, at both ends, or at every point. */
  r: z.union([z.number().positive(), z.array(z.number().positive()).min(2)]),
  /** A curve through the points (else straight pieces). */
  smooth: z.boolean().default(true),
  closed: z.boolean().default(false),
  sides: z.number().int().min(3).max(24).optional(),
  over: Over.optional(),
})

/** A cushion, a mattress: soft on top, sewn round the edge. */
const Cushion = z.object({
  is: z.literal('cushion'),
  ...Common,
  /** The middle of its underside. */
  at: Point,
  turn: Point.optional(),
  size: Point,
  /** How round its corners are, seen from above (voxels). */
  corner: z.number().positive().default(1.2),
  /** How far its top swells in the middle, and how far someone has sat it in there (shares of its height). */
  puff: z.number().min(0).max(1).default(0.35),
  dent: z.number().min(0).max(1).default(0.25),
  /** Piping round its edges, of this palette character. */
  piping: Key.optional(),
})

/** Cloth or paper hung between four corners, sewn of strips of different colours (all of them drawn on: no metal, no glass). */
const Sheet = z.object({
  is: z.literal('sheet'),
  tone: Common.tone,
  ...Again,
  ...SheetFields,
  rows: SheetFields.rows.default(4),
  /** The picture on its outside, all over it (as a panel's). */
  face: z.string().optional(),
})

/** One leaf, petal or blade of grass (see sheet.ts), both its sides. */
const Leaf = z.object({
  is: z.literal('leaf'),
  ...Common,
  at: Point,
  outline: z.enum(['blade', 'leaf', 'petal', 'heart']).default('leaf'),
  length: z.number().positive(),
  width: z.number().positive(),
  /** Degrees: which way it grows (0: +x, 90: +z), how steeply it leaves the stalk, how much that turns by its tip. */
  yaw: z.number().default(0),
  rise: z.number().default(30),
  curl: z.number().default(-50),
  /** How far its edges stand over its middle (a share of its half width). */
  cup: z.number().default(0.25),
  over: Over.optional(),
})

/** A flat piece cut to an outline: a sign, a plate, a gable, the side of a box. A picture can be on its front (+z). */
const Panel = z.object({
  is: z.literal('panel'),
  ...Common,
  /** Where the outline's (0, 0) is, in the middle of the thickness. */
  at: Point,
  turn: Point.optional(),
  /** Its outline: a width and a height, its corners rounded by `round` (bottom left, bottom right, top right, top left), standing on (0, 0)… */
  size: Flat.optional(),
  round: z.union([z.number().min(0), z.tuple([z.number(), z.number(), z.number(), z.number()])]).default(0),
  /** …or any, point by point, counterclockwise. */
  outline: z.array(Flat).min(3).max(64).optional(),
  smooth: z.boolean().default(false),
  thick: z.number().positive().default(1),
  edge: z.number().min(0).max(4).optional(),
  /** Which way the grain runs in it. */
  grain: z.enum(['x', 'y']).default('x'),
  /** The picture on its front (`drawings`); an entity's palette may name another in its place. `margin`: how far it keeps from the outline's box. */
  face: z.string().optional(),
  margin: z.number().default(0),
})

const Single = z.discriminatedUnion('is', [Board, Turned, Tube, Cushion, Sheet, Leaf, Panel])
export type Single = z.infer<typeof Single>
/** Shapes put, turned and repeated as one. */
export interface Group {
  is: 'group'
  at: [number, number, number]
  turn: [number, number, number]
  shapes: Shape[]
  needs?: string
  mirror?: 'x' | 'z' | 'xz'
  repeat?: { count: number; step: [number, number, number]; turn: number; about: [number, number] }
}
export type Shape = Single | Group
export type ShapeOf<K extends Single['is']> = Extract<Single, { is: K }>
const Shapes: z.ZodType<Shape> = z.lazy(() =>
  z.union([z.object({ is: z.literal('group'), at: Point.default([0, 0, 0]), turn: Point.default([0, 0, 0]), ...Again, shapes: z.array(Shapes) }), Single]),
)

export const MadeSchema = z
  .object({
    /** Palette character → what it is made of. Every character the shapes use is here. */
    of: z.record(Key, z.enum(Object.keys(MATERIALS) as [MadeOf, ...MadeOf[]])),
    shapes: z.array(Shapes).default([]),
    /**
     * Named groups that can turn (`api.render.views.turn`) round their own middle: `at` it is on the thing (or on the part
     * it hangs `on`), `turn`ed so at rest; its shapes are counted from there.
     */
    parts: z.record(z.string(), z.object({ at: Point, turn: Point.default([0, 0, 0]), on: z.string().optional(), shapes: z.array(Shapes) })).default({}),
    /** The palette characters a dye or a rare pattern takes to (by default all but metal and glass). */
    dye: z.string().optional(),
  })
  .superRefine((made, ctx) => {
    const named = new Set(Object.keys(made.of))
    for (const key of [...keysOf(made), ...(made.dye ?? '')])
      if (!named.has(key)) ctx.addIssue({ code: 'custom', path: ['of'], message: `what is "${key}" made of?` })
    // (a part hangs on one written before it: so they go round in no circle)
    const before = new Set<string>()
    for (const [name, p] of Object.entries(made.parts)) {
      if (p.on !== undefined && !before.has(p.on)) ctx.addIssue({ code: 'custom', path: ['parts', name, 'on'], message: `no part "${p.on}" before it` })
      before.add(name)
    }
  })
export type Made = z.infer<typeof MadeSchema>

const eachSingle = (shapes: readonly Shape[], fn: (s: Single) => void): void => {
  for (const s of shapes) {
    if (s.is === 'group') eachSingle(s.shapes, fn)
    else fn(s)
  }
}
const allShapes = (made: Pick<Made, 'shapes' | 'parts'>): Shape[] => [...made.shapes, ...Object.values(made.parts).flatMap((p) => p.shapes)]

/** The palette characters its shapes are painted with. */
export function keysOf(made: Pick<Made, 'shapes' | 'parts'>): Set<string> {
  const keys = new Set<string>()
  eachSingle(allShapes(made), (s) => {
    for (const k of s.is === 'sheet' ? s.strips : s.key) keys.add(k)
    if (s.is === 'cushion' && s.piping) keys.add(s.piping)
    if ('over' in s && s.over) keys.add(s.over.key)
  })
  return keys
}
/** The pictures on it. */
export function facesOf(made: Pick<Made, 'shapes' | 'parts'>): Set<string> {
  const faces = new Set<string>()
  eachSingle(allShapes(made), (s) => void ((s.is === 'panel' || s.is === 'sheet') && s.face && faces.add(s.face)))
  return faces
}

/** Where a picture is in the shared one (pixels: x, y of its top left corner, width, height). */
export type FaceRect = readonly [number, number, number, number]

export interface MadeBuild {
  /** The palette's characters in order. */
  chars: readonly string[]
  /** 1: close up; less: fewer sides, plain edges, nothing tiny. */
  fine?: number
  /** Everything but glass in one group, whatever it is made of (quick graphics). */
  merged?: boolean
  /** Each part apart, as it is about its own middle; else all of it as it stands at rest. */
  parts?: boolean
  face?: (id: string) => FaceRect | null
  /** The pictures this one is without, and what comes with them (`needs`). */
  without?: (id: string) => boolean
}

/** What is drawn in one go: the pieces of one part with one finish. */
export interface MadeGroup {
  /** The part it is of ('' for what never moves). */
  part: string
  finish: MadeFinish
  data: SolidData
}

/** Handed to a shape as it is built. */
export interface Making {
  fine: number
  /** 0…1, the same every time: by the shape and by what is asked. */
  chance: (n: number) => number
  face: (id: string) => FaceRect | null
  /** Take up another palette character, for a detail of the same piece (piping). */
  paint: (key: string) => Solid
  /** A palette character as corners name it. */
  color: (key: string) => number
}

/** Wood is moved about in all three ways (another plank of the tree), the rest only along it (threads stay on their lines). */
const WOOD = new Set<MadeOf>(['wood', 'painted', 'bark'])

export function buildMade(made: Made, b: MadeBuild): MadeGroup[] {
  const groups = new Map<string, { part: string; finish: MadeFinish; solid: Solid }>()
  const fine = b.fine ?? 1
  const color = (key: string) => b.chars.indexOf(key) + 1
  let seed = 0
  let gone = false
  const bare = (s: Shape) => gone || (s.needs !== undefined && !!b.without?.(s.needs))
  const put = (shapes: readonly Shape[], part: string, frame: Frame) => {
    for (const s of shapes)
      for (const at of copies(s, frame)) {
        if (s.is === 'group') {
          const was = gone
          gone = bare(s)
          put(s.shapes, part, within(at, frameAt(s.at, s.turn)))
          gone = was
          continue
        }
        // (counted all the same: what is left has the grain it had)
        const n = seed++
        if (bare(s)) continue
        const roll = (k: number) => chance(n, k)
        const paint = (key: string, tone = s.tone): Solid => {
          const of = made.of[key] ?? 'plain'
          const own = finishOf(of)
          const finish = b.merged && own !== 'glass' ? 'hard' : own
          const name = `${part}|${finish}`
          let group = groups.get(name)
          if (!group) groups.set(name, (group = { part, finish, solid: new Solid() }))
          const { solid } = group
          solid.frame = at
          solid.color = color(key)
          solid.kind = kindOf(of)
          solid.tone = tone
          solid.shift = WOOD.has(of) ? [roll(90) * 60, (roll(91) - 0.5) * 6, (roll(92) - 0.5) * 6] : [Math.floor(roll(90) * 30) * 2, 0, 0]
          return solid
        }
        const build = SHAPES[s.is] as (s: Single, paint: Solid, make: Making) => void
        const key = s.is === 'sheet' ? s.strips[0]! : s.key
        build(s, paint(key), { fine, chance: roll, face: b.face ?? (() => null), paint, color })
      }
  }
  put(made.shapes, '', WORLD)
  const frames = new Map<string, Frame>()
  for (const [name, p] of Object.entries(made.parts)) {
    const frame = within(frames.get(p.on ?? '') ?? WORLD, frameAt(p.at, p.turn))
    frames.set(name, frame)
    if (b.parts) put(p.shapes, name, WORLD)
    else put(p.shapes, '', frame)
  }
  return [...groups.values()].filter((g) => g.solid.data.index.length > 0).map(({ part, finish, solid }) => ({ part, finish, data: solid.data }))
}

/** Where a shape is made: once, or again on the other side, in a row, in a ring. */
function copies(s: Pick<Shape, 'mirror' | 'repeat'>, frame: Frame): Frame[] {
  const sides: Array<[number, number]> = [[1, 1]]
  if (s.mirror?.includes('x')) sides.push([-1, 1])
  if (s.mirror?.includes('z')) sides.push(...sides.map(([x, z]): [number, number] => [x, -z]))
  const row: Frame[] = [WORLD]
  if (s.repeat) {
    const { count, step, turn, about } = s.repeat
    const middle: P3 = [about[0], 0, about[1]]
    row.length = 0
    for (let i = 0; i < count; i++) {
      const f = frameAt([0, 0, 0], [0, turn * i, 0])
      const back = turned(f, middle)
      row.push({ ...f, at: [middle[0] - back[0] + step[0] * i, step[1] * i, middle[2] - back[2] + step[2] * i] })
    }
  }
  return sides.flatMap(([x, z]) => row.map((f) => within(within(frame, { at: [0, 0, 0], x: [x, 0, 0], y: [0, 1, 0], z: [0, 0, z] }), f)))
}

/** The box round it, as it stands at rest. */
export function boundsOf(groups: readonly MadeGroup[]): { min: [number, number, number]; max: [number, number, number] } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity]
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity]
  for (const { data } of groups)
    data.position.forEach((v, i) => {
      const k = i % 3
      if (v < min[k]!) min[k] = v
      if (v > max[k]!) max[k] = v
    })
  return { min, max }
}
