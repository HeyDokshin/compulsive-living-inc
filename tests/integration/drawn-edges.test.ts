/** What stands and lies on the island stands on the ground as it is drawn: on hills, at the edges of terraces, on shores. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Entity } from '../../src/engine/types'
import { drawnLand } from '../helpers/drawnLand'
import { allWith, wholeIsland, type Whole } from '../helpers/wholeIsland'

/** The ground may be drawn this far (blocks) off what stands on it. */
const NEAR = 0.05
/** Half the side of the square round a trunk: its roots reach 0.36 from the middle, the rest of its cell is grass (an old tree fills it). */
const TRUNK = 0.25
/** The ground bends down no further than this at its edges: what is drawn lower is the bank. */
const BRINK = 0.4

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterAll(() => {
  vi.useRealTimers()
})

const wet = (g: Whole, x: number, z: number) => g.world.isLiquid(x, g.world.surfaceY(x, z), z)
const AROUND = [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => [a, b] as const))
const onIsland = (g: Whole, x: number, z: number) => x >= 2 && z >= 2 && x < g.world.island.sizeX - 2 && z < g.world.island.sizeZ - 2

describe.each([7, 2, 14, 42])('the island of seed %i', (seed) => {
  it('is drawn as high as things are put on it, edges and all', async () => {
    const g = await wholeIsland(seed)
    const land = drawnLand(g)
    let asked = 0
    let off = 0
    const most: string[] = []
    for (let z = 2; z < g.world.island.sizeZ - 2; z++)
      for (let x = 2; x < g.world.island.sizeX - 2; x++) {
        if (wet(g, x, z)) continue
        const y = g.world.surfaceY(x, z)
        // an edge: water beside it, or lower ground (at the foot of a bank the bank itself is drawn over the cell)
        const round = AROUND.map(([a, b]) => (wet(g, x + a, z + b) ? 0 : g.world.surfaceY(x + a, z + b)))
        if (round.every((h) => h === y) || round.some((h) => h > y)) continue
        for (const [dx, dz] of [
          [0.5, 0.5],
          [0.15, 0.4],
          [0.85, 0.7],
          [0.3, 0.12],
          [0.6, 0.93],
        ] as const) {
          const drawn = land.top(x + dx, z + dz)
          // (over the brink of a high bank, where its rounded edge draws back from the cell's)
          if (drawn < y - BRINK) continue
          asked++
          const gap = Math.abs(y + land.hills.lift(x + dx, z + dz) - drawn)
          if (gap > NEAR) off++
          if (gap > 0.15) most.push(`${x + dx}, ${z + dz}: ${gap.toFixed(2)}`)
        }
      }
    expect(asked).toBeGreaterThan(1000)
    // where the mesh cuts a corner: a few points, and not by much
    expect(most.length, most.join('; ')).toBeLessThan(4)
    expect(off / asked).toBeLessThan(0.05)
  }, 60_000)

  it('has nothing in the air over it or sunk in it', async () => {
    const g = await wholeIsland(seed)
    const w = g.world.island
    // furniture put down on the very edges of the land too
    let k = 0
    for (let z = 4; z < w.sizeZ - 4; z++)
      for (let x = 4; x < w.sizeX - 4; x++) {
        const y = g.world.surfaceY(x, z)
        if (wet(g, x, z) || !AROUND.some(([a, b]) => wet(g, x + a, z + b) || g.world.surfaceY(x + a, z + b) < y)) continue
        if (k++ % 11 || AROUND.some(([a, b]) => g.blockers.at(x + a, z + b))) continue
        g.entities.spawn({ transform: { x: x + 0.5, y, z: z + 0.5, rotY: 0 }, blocker: { w: 1, d: 1, h: 1 }, name: 'crate' } as Entity)
      }
    const land = drawnLand(g)
    let stood = 0
    for (const e of allWith(g, 'transform')) {
      const { x, y, z } = e.transform
      if (e.biped || !onIsland(g, x, z) || wet(g, Math.floor(x), Math.floor(z)) || y !== g.world.surfaceY(x, z)) continue
      stood++
      const b = e.blocker
      const trunk = e.tree && !(e.tree as { old?: boolean }).old
      const [rx, rz] = trunk ? [TRUNK, TRUNK] : b ? (b.round ? [b.round, b.round] : [(b.w ?? 1) / 2 - 0.08, (b.d ?? 1) / 2 - 0.08]) : [0, 0]
      const base = y + land.hills.lift(x, z)
      for (const [a, c] of AROUND) {
        const top = land.top(x + a * rx, z + c * rz)
        // (at the foot of a bank it stands against that)
        const leans = top > base && AROUND.some(([i, j]) => g.world.surfaceY(x + i * (Math.abs(rx) + 0.6), z + j * (Math.abs(rz) + 0.6)) > y)
        expect(leans ? 0 : Math.abs(base - top), `${String(e.name)} ${e.model?.ref ?? ''} at ${x}, ${z}`).toBeLessThan(NEAR)
      }
    }
    expect(stood).toBeGreaterThan(150)
  }, 60_000)
})
