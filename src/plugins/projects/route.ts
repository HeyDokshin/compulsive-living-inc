/**
 * Where a trail goes (pure, tested in tests/plugins/projects/projects.test.ts): cells side by side on the chosen ground of
 * one beach, level all the way. The same island always gives the same trail; with little beach it is short.
 */
import type { Cell } from './logic'

export interface Shore {
  /** Height one stands at; null: water or off the island. */
  land(x: number, z: number): number | null
  suitable(x: number, z: number): boolean
  free(x: number, z: number): boolean
}

const AROUND = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

const key = (x: number, z: number) => `${x},${z}`
const open = (shore: Shore, x: number, z: number) => shore.land(x, z) !== null && shore.suitable(x, z) && shore.free(x, z)

/** The way from `start` to the furthest cell of its beach, at most `length` cells. `seen` collects the beach. */
function wayFrom(shore: Shore, start: Cell, length: number, seen: Set<string>): Cell[] {
  const level = shore.land(start.x, start.z)
  const found: Array<{ x: number; z: number; from: number; n: number }> = [{ x: start.x, z: start.z, from: -1, n: 1 }]
  const mine = new Set([key(start.x, start.z)])
  let last = 0
  for (let i = 0; i < found.length; i++) {
    const c = found[i]!
    if (c.n > found[last]!.n) last = i
    if (c.n >= length) break
    for (const [dx, dz] of AROUND) {
      const x = c.x + dx
      const z = c.z + dz
      if (mine.has(key(x, z)) || !open(shore, x, z) || shore.land(x, z) !== level) continue
      mine.add(key(x, z))
      found.push({ x, z, from: i, n: c.n + 1 })
    }
  }
  for (const k of mine) seen.add(k)
  const out: Cell[] = []
  for (let i = last; i >= 0; i = found[i]!.from) out.push({ x: found[i]!.x, z: found[i]!.z })
  return out.reverse()
}

/** Cells side by side along the beach, at one height. Empty: no beach at all. */
export function planRoute(shore: Shore, starts: Iterable<Cell>, length: number): Cell[] {
  let best: Cell[] = []
  // a beach looked over from one cell is hardly better from the next: each is tried once
  const seen = new Set<string>()
  for (const s of starts) {
    if (seen.has(key(s.x, s.z)) || !open(shore, s.x, s.z)) continue
    const way = wayFrom(shore, s, length, seen)
    if (way.length > best.length) best = way
    if (best.length >= length) break
  }
  return best
}

/** Free cells beside the route, not on it, for what stands along it. */
export function besides(route: readonly Cell[], shore: Shore): Cell[] {
  const taken = new Set(route.map((c) => key(c.x, c.z)))
  const out: Cell[] = []
  for (const c of route)
    for (const [dx, dz] of AROUND) {
      const x = c.x + dx
      const z = c.z + dz
      if (taken.has(key(x, z)) || !shore.free(x, z) || shore.land(x, z) !== shore.land(c.x, c.z)) continue
      taken.add(key(x, z))
      out.push({ x, z })
    }
  return out
}

/** The cells round one, in a circle; every other one is right beside it. */
const RING = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const

/**
 * Would a thing in this cell leave the way open? Those who could walk over it must get round it through
 * the cells next to it, going up or down `step` blocks at most: never in a passage one cell wide.
 */
export function keepsWay(c: Cell, shore: Shore, step: number): boolean {
  const here = shore.land(c.x, c.z)
  if (here === null) return true
  const round = RING.map(([dx, dz]) => {
    const y = shore.land(c.x + dx, c.z + dz)
    return y !== null && Math.abs(y - here) <= step && shore.free(c.x + dx, c.z + dz) ? y : null
  })
  const linked = (i: number) => {
    const [a, b] = [round[i % 8]!, round[(i + 1) % 8]!]
    return a !== null && b !== null && Math.abs(a - b) <= step
  }
  // each side one can come from, less those joined to the next one: the ways that would be cut apart
  let apart = 0
  for (let i = 0; i < 8; i += 2) if (round[i] !== null && !(linked(i) && linked(i + 1))) apart++
  return apart <= 1
}

/** The route's cells and one more to a side: one row alone can't be seen, as the ground is drawn softly. */
export function widen(route: readonly Cell[]): Cell[] {
  const seen = new Set<string>()
  return route
    .flatMap(({ x, z }) => [
      { x, z },
      { x: x + 1, z },
      { x, z: z + 1 },
    ])
    .filter((c) => !seen.has(key(c.x, c.z)) && seen.add(key(c.x, c.z)))
}

/** The height most of the cells lie at: one dug up or raised doesn't change it. */
function levelOf(cells: readonly Cell[], shore: Shore): number | null {
  const votes = new Map<number, number>()
  let best: number | null = null
  for (const c of cells) {
    const y = shore.land(c.x, c.z)
    if (y === null) continue
    votes.set(y, (votes.get(y) ?? 0) + 1)
    if (best === null || votes.get(y)! > votes.get(best)!) best = y
  }
  return best
}

/** Cells that can be laid now: still suitable, at the trail's level, nothing put on them since. */
export const layable = (cells: readonly Cell[], shore: Shore): Cell[] => {
  const level = levelOf(cells, shore)
  return cells.filter((c) => open(shore, c.x, c.z) && shore.land(c.x, c.z) === level)
}
