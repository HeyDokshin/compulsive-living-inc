/** Places before the lighthouse on its night: a cell for each, none on the ways, and a lane of sea for the boat. */
import { describe, expect, it } from 'vitest'
import { around, berthOf, standing, type Lane, type Spot } from '../../../src/plugins/lighthouse/nightPlaces'

/** A map as it is drawn: `~` sea, `.` ground, `#` nobody can stand there, `^` a step of two up. The door is `D`. */
function cape(rows: string[]) {
  const at = (x: number, z: number) => rows[z]?.[x] ?? '~'
  const z = rows.findIndex((r) => r.includes('D'))
  return {
    door: { x: rows[z]!.indexOf('D'), z },
    stand: (x: number, zz: number) => ({ '~': null, '#': null, '.': 5, D: 5, '^': 7 })[at(x, zz)] ?? null,
    sea: (x: number, zz: number) => at(x, zz) === '~',
  }
}
const WIDE = cape(['~~~~~~~~~~~', '~~~~###~~~~', '~~..###..~~', '~~...D...~~', '~~.......~~', '~~.......~~', '~~...^^..~~', '~~.......~~'])
const NARROW = cape(['~###~', '~###~', '~~D~~', '~~.~~', '~~.~~', '~~.~~', '~~.~~', '~~.~~'])
const LANE: Lane = { length: 24, wide: 2, half: 1.9, sway: 1.2 }
const same = (a: Spot, b: Spot) => a.x === b.x && a.z === b.z

describe('cells round the door', () => {
  it('are those one can walk to, the door first', () => {
    const cells = around(WIDE.door, WIDE.stand, 8)
    expect(cells[0]).toEqual(WIDE.door)
    expect(cells).toHaveLength(4 + 7 * 4 + 5)
    // (up a step of two nobody goes)
    expect(cells.some((c) => c.z === 6 && (c.x === 5 || c.x === 6))).toBe(false)
  })
  it('are no further than asked', () => {
    for (const c of around(WIDE.door, WIDE.stand, 2)) expect(Math.hypot(c.x - WIDE.door.x, c.z - WIDE.door.z)).toBeLessThanOrEqual(2)
  })
})

describe('places to stand', () => {
  const cells = around(WIDE.door, WIDE.stand, 8)
  const hub = { x: 5, z: 4 }
  it('are one for each, not those taken, and off the way while there is room', () => {
    const way = [WIDE.door, hub, { x: 5, z: 5 }]
    const got = standing(cells, hub, [WIDE.door, hub], way, 8)
    expect(got).toHaveLength(8)
    expect(new Set(got.map((c) => `${c.x},${c.z}`)).size).toBe(8)
    for (const c of got) expect(way.some((w) => same(w, c))).toBe(false)
  })
  it('have an arm’s length between them while there is room', () => {
    const got = standing(cells, hub, [WIDE.door, hub], [], 5)
    const apart = got.flatMap((a, i) => got.slice(i + 1).map((b) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z)))
    expect(Math.min(...apart)).toBeGreaterThan(1)
  })
  it('on a cape a cell wide are on its way, and as many as there are', () => {
    const line = around(NARROW.door, NARROW.stand, 8)
    const hub1 = { x: 2, z: 3 }
    expect(standing(line, hub1, [NARROW.door, hub1], line, 10)).toHaveLength(4)
  })
})

describe('the boat’s way in', () => {
  it('is all open sea, and ends at the shore', () => {
    const cells = around(WIDE.door, WIDE.stand, 8)
    const { shore, ride } = berthOf(cells, WIDE.sea, () => true, LANE)!
    expect(cells.some((c) => same(c, shore))).toBe(true)
    expect(Math.hypot(ride.to.x - ride.from.x, ride.to.z - ride.from.z)).toBeCloseTo(24)
    expect(Math.hypot(ride.to.x - shore.x - 0.5, ride.to.z - shore.z - 0.5)).toBeLessThan(4)
    for (let i = 0; i <= 48; i++) {
      const at = (a: number, b: number) => Math.floor(a + ((b - a) * i) / 48)
      expect(WIDE.sea(at(ride.from.x, ride.to.x), at(ride.from.z, ride.to.z))).toBe(true)
    }
  })
  it('is none where the shore is too high, or land lies all round', () => {
    const cells = around(WIDE.door, WIDE.stand, 8)
    expect(berthOf(cells, WIDE.sea, () => false, LANE)).toBeNull()
    expect(
      berthOf(
        cells,
        () => false,
        () => true,
        LANE,
      ),
    ).toBeNull()
  })
})
