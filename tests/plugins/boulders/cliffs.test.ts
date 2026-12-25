/** The groups of stones under the cliffs, and what a change of the ground does to the rocks round it. */
import { clearOfLand } from '@sdk'
import { describe, expect, it } from 'vitest'
import { BoulderField } from '../../../src/plugins/boulders/field'
import { cellHash, SIDES } from '../../../src/plugins/boulders/hash'
import { placeBoulders } from '../../../src/plugins/boulders/place'
import { PER_CELL, type Ground, type RockSite } from '../../../src/plugins/boulders/sites'
import { islandGround, layOf } from './islands'

const SEEDS = [2, 7, 14, 42]
const cellOf = (r: RockSite) => Math.floor(r.id / PER_CELL)
/** Those of the dry land: the groups under the cliffs. */
const under = (g: Ground, rocks: readonly RockSite[]) => rocks.filter((r) => g.water[cellOf(r)] === 0)
const copy = (g: Ground): Ground => ({
  ...g,
  land: g.land.slice(),
  water: g.water.slice(),
  sand: g.sand.slice(),
  blocked: g.blocked.slice(),
  kept: g.kept.slice(),
  made: g.made.slice(),
})
/** Cells at the foot of a cliff too high to climb. */
function feet(g: Ground): number[] {
  const out: number[] = []
  for (let z = 1; z < g.sizeZ - 1; z++)
    for (let x = 1; x < g.sizeX - 1; x++) {
      const i = x + z * g.sizeX
      if (g.water[i] === 0 && SIDES.some(([a, b]) => g.water[i + a + b * g.sizeX] === 0 && g.land[i + a + b * g.sizeX]! - g.land[i]! >= 2)) out.push(i)
    }
  return out
}

/** Which place one can walk to which from: cells joined by steps of a block at most, none of `shut`. */
function places(g: Ground, shut: ReadonlySet<number>): Int32Array {
  const at = new Int32Array(g.land.length).fill(-1)
  const open = (i: number) => g.water[i] === 0 && !shut.has(i)
  for (let start = 0; start < at.length; start++) {
    if (at[start] !== -1 || !open(start)) continue
    const queue = [start]
    at[start] = start
    for (const i of queue) {
      const x = i % g.sizeX
      const z = (i - x) / g.sizeX
      for (const [dx, dz] of SIDES) {
        if (x + dx < 0 || z + dz < 0 || x + dx >= g.sizeX || z + dz >= g.sizeZ) continue
        const j = i + dx + dz * g.sizeX
        if (at[j] !== -1 || !open(j) || Math.abs(g.land[j]! - g.land[i]!) > 1) continue
        at[j] = start
        queue.push(j)
      }
    }
  }
  return at
}

describe.each(SEEDS)('under the cliffs of the island of seed %i', async (seed) => {
  const g = await islandGround(seed)
  const lay = layOf(seed)
  const rocks = under(g, placeBoulders(g, lay))

  it('lie groups of stones, big and small, with bare bank between them', () => {
    const groups = new Set(rocks.map(cellOf))
    expect(groups.size).toBeGreaterThan(feet(g).length / 10)
    expect(groups.size).toBeLessThan(feet(g).length / 3)
    expect(rocks.length).toBeGreaterThan(groups.size * 1.5)
    const sizes = rocks.map((r) => r.size)
    expect(Math.max(...sizes)).toBeGreaterThan(0.9)
    expect(Math.min(...sizes)).toBeLessThan(0.4)
  })

  it('none in the wall or in the air: each sunk a little, its middle before the bank', () => {
    const cells = { solid: (x: number, y: number, z: number) => y < (g.land[x + z * g.sizeX] ?? 0), liquid: () => false }
    for (const r of rocks) {
      const low = g.land[Math.floor(r.x) + Math.floor(r.z) * g.sizeX]!
      expect(clearOfLand(cells, 64, lay.bank, r.x, low + 0.12, r.z)).toBeGreaterThan(0)
      expect((low - r.y) / r.size).toBeGreaterThan(0.1)
      expect((low - r.y) / r.size).toBeLessThan(0.3)
    }
  })

  it('cut nobody off: one gets wherever one got, and to the foot of every terrace', () => {
    const shut = new Set(rocks.filter((r) => r.bars).map(cellOf))
    expect(shut.size).toBeGreaterThan(5)
    const before = places(g, new Set())
    const after = places(g, shut)
    // every place is still one place
    const now = new Map<number, number>()
    for (let i = 0; i < before.length; i++) {
      if (before[i] === -1 || shut.has(i)) continue
      if (!now.has(before[i]!)) now.set(before[i]!, after[i]!)
      expect(after[i]).toBe(now.get(before[i]!))
    }
    // a ladder can be put to every terrace it could be put to
    const reached = (closed: ReadonlySet<number>) =>
      new Set(
        feet(g)
          .filter((i) => !closed.has(i))
          .flatMap((i) => SIDES.map(([a, b]) => i + a + b * g.sizeX).filter((j) => g.land[j]! - g.land[i]! >= 2))
          .map((j) => before[j]),
      )
    expect(reached(shut)).toEqual(reached(new Set()))
  })

  it('none where one walks to a door, on a path or by a thing, and none out of a wall someone built', () => {
    const busy = copy(g)
    for (const i of rocks.map(cellOf)) busy.kept[i] = 1
    for (const r of placeBoulders(busy, lay))
      for (const [dx, dz] of [
        [0, 0],
        [0.3, 0],
        [-0.3, 0],
        [0, 0.3],
        [0, -0.3],
      ] as const)
        expect(busy.kept[Math.floor(r.x + dx * r.size) + Math.floor(r.z + dz * r.size) * g.sizeX]).toBe(0)
    const built = copy(g)
    built.made.fill(1)
    expect(under(built, placeBoulders(built, lay))).toEqual([])
  })
})

describe('a change of the ground', () => {
  it('leaves the same rocks as placing them all anew, and tells which pieces look different', async () => {
    const g = await islandGround(7)
    const lay = layOf(7)
    const field = new BoulderField(g, lay, 24)
    const pick = (n: number, k: number, below: number) => Math.floor(cellHash(n, 0, k, 99) * below)
    let redrawn = 0
    for (let n = 0; n < 200; n++) {
      const foot = feet(g)
      // by the cliffs mostly, where it matters
      const i = n % 4 ? foot[pick(n, 1, foot.length)]! : pick(n, 1, g.land.length)
      const x = Math.min(g.sizeX - 2, (i % g.sizeX) + pick(n, 2, 2))
      const z = Math.floor(i / g.sizeX)
      const j = x + z * g.sizeX
      const what = pick(n, 3, 5)
      if (what < 2) g.land[j] = Math.max(1, g.land[j]! + (what ? 1 : -1))
      else if (what === 2) g.blocked[j] = 1 - g.blocked[j]!
      else if (what === 3) g.kept[j] = 1 - g.kept[j]!
      else g.made[j] = 1 - g.made[j]!
      const before = new Map([...field.pieces].map(([key, rocks]) => [key, JSON.stringify(rocks)]))
      const touched = field.change({ x0: x, z0: z, x1: x + 1, z1: z + 1 })
      redrawn += touched.size
      const whole = new BoulderField(g, lay, 24)
      expect([...field.pieces].sort(([a], [b]) => a - b)).toEqual([...whole.pieces].sort(([a], [b]) => a - b))
      for (const key of new Set([...before.keys(), ...field.pieces.keys()]))
        if (!touched.has(key)) expect(JSON.stringify(field.pieces.get(key))).toBe(before.get(key))
    }
    expect(redrawn / 200).toBeLessThan(3)
  }, 30_000)
})
