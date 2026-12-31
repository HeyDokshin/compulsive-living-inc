/**
 * What can be drawn on a face: a blush, freckles, a heart. Each is a few dots, strokes and patches in data
 * (`content/<pack>/marks.json5`), measured by the face it will lie on (`marks.ts`). Pure: what they are written as, and
 * the sheet of each, which knows how deep in it every spot is (so its edge is sharp in a picture of any size).
 */
import { z } from 'zod'
import { Dye as DyeColor } from '../items/finish'

const Point = z.tuple([z.number(), z.number()])
const Shape = z.union([
  /** A spot: its middle, how far it goes to the sides and up, degrees it is turned. */
  z.object({ dot: Point, r: z.tuple([z.number().positive(), z.number().positive()]), turn: z.number().default(0) }),
  /** A stroke through some points, half as wide as `wide` says at its start and its end. */
  z.object({ line: z.array(Point).min(2), wide: z.tuple([z.number().nonnegative(), z.number().nonnegative()]) }),
  /** A patch with these corners, rounded by so much. */
  z.object({ area: z.array(Point).min(3), round: z.number().nonnegative().default(0) }),
])
export const MarkDefSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  /** Where it lies: on both cheeks (the other one turned round), or on the one to the character's own left. */
  on: z.enum(['cheeks', 'cheek']).default('cheeks'),
  /** From there, and its shape from there on: x to the character's own left (outwards on both cheeks), y up; 1 is from the middle of the face to an eye. */
  at: Point.default([0, 0]),
  shape: z.array(Shape).min(1),
  /** Its edge fades over so much inwards (0: a clear edge). */
  soft: z.number().min(0).max(1).default(0),
  /** `skin`: that of the skin or fur it lies on, whatever its dye; it takes away what is in the picture there. */
  color: z.union([DyeColor, z.literal('skin')]),
  strength: z.number().min(0).max(1).default(1),
  /**
   * In its own colour it is so much darker than what it lies on at least (OKLab: black is 0, white 1), or lighter on what is
   * dark already: freckles are seen on any skin and in any fur.
   */
  stands: z.number().min(0).max(1).default(0),
  /** What players call it; one without a name is not offered to them. */
  name: z.string().optional(),
})
export type MarkDef = z.infer<typeof MarkDefSchema>

/** Texels of a mark's own sheet. */
export const MARK_TILE = 128
/** Room round a shape in its sheet. */
const ROOM = 0.06

/** How far inside of its nearest edge a point is (outside: less than 0). */
export function depthIn(shapes: MarkDef['shape'], x: number, y: number): number {
  let most = -Infinity
  for (const s of shapes) most = Math.max(most, 'dot' in s ? inDot(s, x, y) : 'line' in s ? inLine(s, x, y) : inArea(s, x, y))
  return most
}

type Of<K extends string> = Extract<MarkDef['shape'][number], Record<K, unknown>>

function inDot({ dot, r, turn }: Of<'dot'>, x: number, y: number): number {
  const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)]
  const [px, py] = [(x - dot[0]) * c + (y - dot[1]) * s, (y - dot[1]) * c - (x - dot[0]) * s]
  const far = Math.hypot(px / r[0], py / r[1])
  // (the distance to an ellipse, near enough: exact on a circle and at the edge)
  const steep = Math.hypot(px / r[0] ** 2, py / r[1] ** 2)
  return steep > 1e-6 ? (far * (1 - far)) / steep : Math.min(...r)
}

function inLine({ line, wide }: Of<'line'>, x: number, y: number): number {
  let most = -Infinity
  const ends = line.length - 1
  for (let i = 0; i < ends; i++) {
    const { off, along } = toStretch(line[i]!, line[i + 1]!, x, y)
    most = Math.max(most, wide[0] + ((wide[1] - wide[0]) * (i + along)) / ends - off)
  }
  return most
}

function inArea({ area, round }: Of<'area'>, x: number, y: number): number {
  let least = Infinity
  let inside = false
  for (let i = 0; i < area.length; i++) {
    const [a, b] = [area[i]!, area[(i + 1) % area.length]!]
    least = Math.min(least, toStretch(a, b, x, y).off)
    if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) inside = !inside
  }
  return (inside ? least : -least) + round
}

/** How far a point is from a straight stretch, and how far along it the nearest spot is (0…1). */
function toStretch(a: readonly [number, number], b: readonly [number, number], x: number, y: number): { off: number; along: number } {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const along = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return { off: Math.hypot(x - a[0] - dx * along, y - a[1] - dy * along), along }
}

/** The sheet of a mark: how deep inside it every spot of its box is. */
interface MarkTile {
  middle: readonly [number, number]
  half: readonly [number, number]
  /** 0 is so far outside, 255 so far inside. */
  reach: number
  pixels: Uint8Array
}

const tiles = new WeakMap<MarkDef['shape'], MarkTile>()

export function tileOf(def: Pick<MarkDef, 'shape' | 'soft'>): MarkTile {
  const known = tiles.get(def.shape)
  if (known) return known
  let [left, right, low, high] = [Infinity, -Infinity, Infinity, -Infinity]
  const take = ([x, y]: readonly [number, number], by: number) => {
    left = Math.min(left, x - by)
    right = Math.max(right, x + by)
    low = Math.min(low, y - by)
    high = Math.max(high, y + by)
  }
  for (const s of def.shape)
    if ('dot' in s) take(s.dot, Math.max(...s.r))
    else if ('line' in s) for (const p of s.line) take(p, Math.max(...s.wide))
    else for (const p of s.area) take(p, s.round)
  const middle = [(left + right) / 2, (low + high) / 2] as const
  const half = [(right - left) / 2 + ROOM, (high - low) / 2 + ROOM] as const
  const reach = Math.max(ROOM * 2, def.soft)
  const pixels = new Uint8Array(MARK_TILE ** 2)
  for (let j = 0; j < MARK_TILE; j++)
    for (let i = 0; i < MARK_TILE; i++) {
      const at = (k: number, n: number) => middle[k]! + (((n + 0.5) / MARK_TILE) * 2 - 1) * half[k]!
      pixels[j * MARK_TILE + i] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + depthIn(def.shape, at(0, i), at(1, j)) / (2 * reach))))
    }
  const tile = { middle, half, reach, pixels }
  tiles.set(def.shape, tile)
  return tile
}
