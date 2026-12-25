/**
 * Where things may be put on the island (pure: no three.js, no entities — tested in
 * tests/engine/world/placement.test.ts). One set of rules for everything that generates or spawns something:
 *
 *  - nothing goes inside anything else (a thing, a building, the player, a resident);
 *  - a building stands on level dry ground with a ring of `clearance` free cells around it, and
 *    nothing goes into another building's ring;
 *  - nothing goes within `edge` cells of a drop: lower ground, or water (`shore` things don't mind
 *    the water).
 *
 * A place that must be found anyway (a small island) is looked for again with rules let go one by
 * one, in the order of `relax`. Buildings and people go where one can walk to (the mainland): that
 * is let go last of all. Never let go: the ground under the thing, and not being inside
 * something else.
 */

/** Not a place to stand: water, or off the island. */
export const NO_GROUND = -1

/** What a cell holds (flags of `SiteMap.use`). */
export const Use = {
  /** Anything standing there: a tree, a rock, an item, a flower, decor. */
  Thing: 1,
  /** Part of a building: its ring is kept free. */
  Building: 2,
  /** The player or a resident stands there. */
  Body: 4,
  /** Something wild (a weed): nothing goes into it, but a building takes its place. */
  Wild: 8,
  /** Part of a building of more than one cell (`Building` is set too). */
  House: 16,
} as const

export interface SiteMap {
  readonly sizeX: number
  readonly sizeZ: number
  /** Per cell (x + z·sizeX): the height one stands at, or `NO_GROUND`. */
  readonly stand: Int16Array
  /** Per cell: `Use` flags. */
  readonly use: Uint8Array
}

/** A rule that may be let go when nothing fits. */
export type Relaxable = 'edge' | 'clearance'

export interface SiteRules {
  /** Free cells around a building. */
  clearance: number
  /** Cells kept between a thing and a drop. */
  edge: number
  /** How high a step one walks up or down (blocks). */
  step: number
  /** Free cells between a house (a plot of more than one cell) and any other building; never let go (but see `SiteShape.stood`). */
  gap?: number
}

export interface SiteShape {
  /** Cells across (x) and deep (z); one by default. */
  w?: number
  d?: number
  /** Free rows needed in front (towards +z) besides: where one stands to come in. */
  front?: number
  /** A building keeps a free ring around it; by default anything bigger than one cell is one. */
  building?: boolean
  /** Belongs on the shore: water nearby is not an edge to it. */
  shore?: boolean
  /** Doesn't mind edges or buildings' rings: people stand anywhere free. */
  anywhere?: boolean
  /** Only at this height. */
  level?: number
  /** At least this many cells from any building (its ring is kept in any case). */
  apart?: number
  /**
   * It stood here already, on a smaller plot: a one-cell building (a notice board, a sell box) may be nearer
   * than `gap` to it, only not in the row right before its front, where one comes in.
   */
  stood?: boolean
}

/** Cell-by-cell questions the map can't answer (which block, holes…); false turns the cell down. */
export type CellTest = (x: number, y: number, z: number) => boolean

const heightAt = (m: SiteMap, x: number, z: number): number => (x < 0 || z < 0 || x >= m.sizeX || z >= m.sizeZ ? NO_GROUND : m.stand[x + z * m.sizeX]!)

const NONE: readonly Relaxable[] = []

/** Why a thing can't go somewhere. */
export type Fault = 'ground' | 'uneven' | 'taken' | 'crowded' | 'edge'

/** Is this shape a building (with a ring of its own)? */
export const isBuilding = (s: SiteShape): boolean => s.building ?? (s.w ?? 1) * (s.d ?? 1) > 1

/**
 * What is wrong with putting a thing with its back left cell at (x0, z0); null — nothing.
 * `cell` is asked about the thing's cells (and `ringCell` about a building's ring) last, as they may
 * cost more. Allocates nothing.
 */
export function faultAt(
  m: SiteMap,
  x0: number,
  z0: number,
  shape: SiteShape,
  rules: SiteRules,
  relaxed: readonly Relaxable[] = NONE,
  cell?: CellTest,
  ringCell?: CellTest,
): Fault | null {
  const w = shape.w ?? 1
  const deep = shape.d ?? 1
  const d = deep + (shape.front ?? 0)
  const building = isBuilding(shape)
  const y = heightAt(m, x0, z0)
  if (y === NO_GROUND || (shape.level !== undefined && y !== shape.level)) return 'ground'
  // someone may stand in front of the door, not where the walls go up
  const inFront = Use.Thing | Use.Building
  const under = inFront | Use.Body | (building ? 0 : Use.Wild)
  for (let z = z0; z < z0 + d; z++)
    for (let x = x0; x < x0 + w; x++) {
      const o = heightAt(m, x, z)
      if (o === NO_GROUND) return 'ground'
      if (o !== y) return 'uneven'
      if (m.use[x + z * m.sizeX]! & (z < z0 + deep ? under : inFront)) return 'taken'
    }
  const clear = !shape.anywhere && !relaxed.includes('clearance') ? rules.clearance : 0
  const edge = !shape.anywhere && !relaxed.includes('edge') ? rules.edge : 0
  const big = (shape.w ?? 1) * (shape.d ?? 1) > 1
  const apart = Math.max(clear, shape.apart ?? 0, big && !shape.anywhere ? (rules.gap ?? 0) : 0)
  const r = Math.max(apart, edge)
  for (let z = z0 - r; z < z0 + d + r; z++)
    for (let x = x0 - r; x < x0 + w + r; x++) {
      const off = Math.max(x0 - x, x - (x0 + w - 1), z0 - z, z - (z0 + d - 1))
      if (off <= 0) continue
      const inside = x >= 0 && z >= 0 && x < m.sizeX && z < m.sizeZ
      const use = inside ? m.use[x + z * m.sizeX]! : 0
      if (off <= apart && use & Use.Building) {
        const beforeFront = z === z0 + d && x >= x0 && x < x0 + w
        if (!shape.stood || off <= clear || use & Use.House || beforeFront) return 'crowded'
      }
      if (building && off <= clear && use & Use.Thing) return 'crowded'
      const o = heightAt(m, x, z)
      if (shape.shore && o === NO_GROUND) continue
      if (off <= edge && o < y) return 'edge'
      // a building's ring is level with it: a step up is as much in the way as a step down
      if (building && edge > 0 && off <= clear && o !== y) return 'edge'
    }
  if (cell) for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) if (!cell(x, y, z)) return 'taken'
  if (ringCell && building)
    for (let z = z0 - clear; z < z0 + d + clear; z++)
      for (let x = x0 - clear; x < x0 + w + clear; x++) {
        if (x >= x0 && x < x0 + w && z >= z0 && z < z0 + d) continue
        const o = heightAt(m, x, z)
        if (o !== NO_GROUND && !ringCell(x, o, z)) return 'crowded'
      }
  return null
}

/**
 * The cells one can walk between — the biggest such part of the island: neighbours at most `step`
 * apart in height. 1 per cell of it.
 */
export function mainland(m: Pick<SiteMap, 'sizeX' | 'sizeZ' | 'stand'>, step: number): Uint8Array {
  const n = m.sizeX * m.sizeZ
  const label = new Int32Array(n)
  const queue = new Int32Array(n)
  let best = 0
  let most = 0
  let next = 0
  for (let i = 0; i < n; i++) {
    if (label[i] || m.stand[i] === NO_GROUND) continue
    label[i] = ++next
    queue[0] = i
    let tail = 1
    for (let head = 0; head < tail; head++) {
      const c = queue[head]!
      const x = c % m.sizeX
      for (let k = 0; k < 4; k++) {
        if ((k === 0 && x === m.sizeX - 1) || (k === 1 && x === 0)) continue
        const o = k === 0 ? c + 1 : k === 1 ? c - 1 : k === 2 ? c + m.sizeX : c - m.sizeX
        if (o < 0 || o >= n || label[o] || m.stand[o] === NO_GROUND || Math.abs(m.stand[o]! - m.stand[c]!) > step) continue
        label[o] = next
        queue[tail++] = o
      }
    }
    if (tail > most) [most, best] = [tail, next]
  }
  const out = new Uint8Array(n)
  for (let i = 0; i < n; i++) if (best && label[i] === best) out[i] = 1
  return out
}

/** Is (x, z) within `r` cells of lower ground (or water)? `height` is negative where there's no ground. */
export function nearDrop(height: (x: number, z: number) => number, x: number, z: number, r: number): boolean {
  const y = height(x, z)
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (height(x + dx, z + dz) < y) return true
  return false
}

/** The rules let go of at each try: none, then one more each time. */
export function relaxSteps(order: readonly Relaxable[]): Relaxable[][] {
  const out: Relaxable[][] = [[]]
  for (let n = 1; n <= order.length; n++) out.push(order.slice(0, n))
  return out
}

/** The cells in square rings around (cx, cz), from `from` to `to` away: the first `ok` one, nearest first. */
export function ringSearch(cx: number, cz: number, from: number, to: number, ok: (x: number, z: number) => boolean): { x: number; z: number } | null {
  for (let r = from; r <= to; r++)
    for (let dz = -r; dz <= r; dz++) {
      // along the top and bottom rows every cell, on the rows between only the two ends
      const step = Math.abs(dz) === r ? 1 : 2 * r
      for (let dx = -r; dx <= r; dx += Math.max(1, step)) if (ok(cx + dx, cz + dz)) return { x: cx + dx, z: cz + dz }
    }
  return null
}
