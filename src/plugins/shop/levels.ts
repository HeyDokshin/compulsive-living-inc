/**
 * The shop's five levels and Тоша walking along (pure, tested in tests/plugins/shop/shop.test.ts).
 */

import { findPath } from '@sdk'

/** How many goods a shelf shows at a level: `levels[level - 1]` (0 = all of them, −1 = no such shelf yet). */
export function shelfCount(shelf: { count: number; levels?: number[] }, level: number): number | null {
  if (!shelf.levels?.length) return shelf.count
  const n = shelf.levels[Math.min(shelf.levels.length, Math.max(1, level)) - 1]!
  return n < 0 ? null : n
}

/** Everything a shelf may show: its list or its tag, without what it never takes. */
export function shelfPool(
  shelf: { tag?: string | string[]; exclude?: string | string[]; items?: string[] },
  items: { has(id: string): boolean; tagged(tag: string): Array<{ id: string }>; isTagged(id: string, tag: string): boolean },
  /** Not sold for now (the `shop:withheld` hook). */
  withheld: (id: string) => boolean = () => false,
): string[] {
  const never = typeof shelf.exclude === 'string' ? [shelf.exclude] : (shelf.exclude ?? [])
  const tags = typeof shelf.tag === 'string' ? [shelf.tag] : (shelf.tag ?? [])
  return [...new Set(shelf.items ?? tags.flatMap((tag) => items.tagged(tag).map((i) => i.id)))]
    .filter((id) => items.has(id) && !never.some((t) => items.isTagged(id, t)) && !withheld(id))
    .sort()
}

/** What the next level asks (null: the shop is as big as it gets). */
export function nextLevel<T extends { level: number }>(levels: readonly T[], level: number): T | null {
  return levels.find((l) => l.level === level + 1) ?? null
}

export interface Spot {
  x: number
  z: number
}

// behind-left, behind-right, left, right, straight behind: [back, side]
const TRIES = [-0.7, 0.7, -0.7, -0.7, 0, 1, 0, -1, -1, 0] as const

/**
 * Where Тоша stands to keep the player company: a little behind and to the side of them (never in
 * front, where they walk), on a free floor cell. `free` says whether a cell can be stood on. Writes
 * the spot into `out` (every frame: nothing allocated); false when there's no free spot around.
 */
export function followSpot(player: Spot & { rotY: number }, free: (x: number, z: number) => boolean, gap: number, out: Spot): boolean {
  // facing: rotY 0 looks to +z
  const fx = Math.sin(player.rotY)
  const fz = Math.cos(player.rotY)
  for (let i = 0; i < TRIES.length; i += 2) {
    const back = TRIES[i]!
    const side = TRIES[i + 1]!
    const x = player.x + (fx * back - fz * side) * gap
    const z = player.z + (fz * back + fx * side) * gap
    if (!free(Math.floor(x), Math.floor(z))) continue
    out.x = x
    out.z = z
    return true
  }
  return false
}

/**
 * The cells Тоша goes by to whoever calls her from across the shop: round the counters, to one beside them that is at
 * least `apart` and at most `near` from where they stand; null when there is no way.
 */
export function wayTo(from: Spot, to: Spot, free: (x: number, z: number) => boolean, apart: number, near: number): Spot[] | null {
  const cell = (s: Spot): Spot => ({ x: Math.floor(s.x), z: Math.floor(s.z) })
  return findPath(cell(from), {
    target: cell(to),
    canStep: (_, c) => free(c.x, c.z),
    isGoal: (c) => {
      const far = Math.hypot(c.x + 0.5 - to.x, c.z + 0.5 - to.z)
      return far >= apart && far <= near
    },
  })
}

/**
 * Two bodies that don't walk through each other: moves `a` away from `b` until they are `gap` apart
 * (`room` says whether `a` fits at a spot; it slides along what's in the way). Returns whether they
 * are apart now.
 */
export function giveWay(a: Spot, b: Spot, gap: number, room: (x: number, z: number) => boolean): boolean {
  let dx = a.x - b.x
  let dz = a.z - b.z
  let d = Math.hypot(dx, dz)
  if (d >= gap) return true
  if (d < 1e-3) {
    dx = 1
    dz = 0
    d = 1
  }
  const x = b.x + (dx / d) * gap
  const z = b.z + (dz / d) * gap
  if (room(x, z)) {
    a.x = x
    a.z = z
  } else if (room(x, a.z)) a.x = x
  else if (room(a.x, z)) a.z = z
  return Math.hypot(a.x - b.x, a.z - b.z) >= gap - 1e-3
}
