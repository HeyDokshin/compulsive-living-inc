/** Stones by the places of a new island: loose groups on open rocky ground, one still gets round them; without places the stones are as ever. */
import { describe, expect, it } from 'vitest'
import { Config } from '../../../src/plugins/boulders/config'
import { emptyGround } from '../../../src/plugins/boulders/ground'
import { placeBoulders } from '../../../src/plugins/boulders/place'
import { LOOSE, stonesOf } from '../../../src/plugins/boulders/places'
import { PER_CELL, type Ground } from '../../../src/plugins/boulders/sites'
import { layOf } from './islands'

const N = 64
const cfg = Config.parse({})
/** A flat land with a wall across it, a path of sand, and something standing here and there; west of x = 32 are the heights. */
function land(zoned: boolean): Ground {
  const g = emptyGround(N, N)
  g.land.fill(9)
  for (let x = 0; x < N; x++) for (let z = 40; z < 48; z++) g.land[x + z * N] = 12
  for (let z = 0; z < N; z++) g.sand[10 + z * N] = 1
  for (let k = 0; k < 60; k++) g.blocked[((k * 37) % N) + ((k * 23) % 38) * N] = 1
  const zoneAt = (x: number) => (zoned ? (x < 32 ? 'heights' : 'green') : null)
  g.place = stonesOf(N, N, { zoneAt, landmarks: () => [] }, { at: () => false, more: 1 }, cfg.places, cfg.about)
  return g
}
const loose = (g: Ground) => placeBoulders(g, layOf(3)).filter((r) => r.id % PER_CELL >= LOOSE)

describe('stones by places', () => {
  it('an island without places has the stones it had, and none lying loose', () => {
    const g = land(false)
    expect(g.place).toBeUndefined()
    expect(loose(g)).toEqual([])
  })

  it('groups lie on the open ground of the heights, on nothing and on no path', () => {
    const g = land(true)
    const stones = loose(g)
    expect(stones.filter((r) => r.bars).length).toBeGreaterThan(12)
    for (const r of stones) {
      const x = Math.floor(r.x)
      const z = Math.floor(r.z)
      expect(x).toBeLessThan(33)
      expect(g.land[x + z * N]).toBe(g.land[Math.floor((r.id / PER_CELL) % N) + Math.floor(r.id / PER_CELL / N) * N])
      expect(g.blocked[x + z * N]! + g.sand[x + z * N]!).toBe(0)
      // sunk in the ground, not on it
      expect(r.y).toBeLessThan(g.land[x + z * N]!)
    }
  })

  it('no two big ones side by side: one always gets through', () => {
    const big = loose(land(true)).filter((r) => r.bars)
    expect(big.length).toBeGreaterThan(12)
    for (const a of big)
      for (const b of big)
        if (a !== b) expect(Math.max(Math.abs(Math.floor(a.x) - Math.floor(b.x)), Math.abs(Math.floor(a.z) - Math.floor(b.z)))).toBeGreaterThan(1)
  })
})
