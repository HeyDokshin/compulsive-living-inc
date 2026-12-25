import { describe, expect, it } from 'vitest'
import { Config } from '../../../src/plugins/trails'
import { decodeRuns, encodeRuns } from '../../../src/shared/runs'
import { createWear, findPath, layTrails, regrow, stamp, trailNetwork, type Ground } from '../../../src/plugins/trails/wear'

/** Open ground, with walls where `wall` says so and a cliff (no stepping across) where `cliff` says so. */
function ground(sizeX: number, sizeZ: number, wall: (x: number, z: number) => boolean = () => false, cliff?: (a: number, b: number) => boolean): Ground {
  return {
    sizeX,
    sizeZ,
    cost: (i) => (wall(i % sizeX, Math.floor(i / sizeX)) ? Infinity : 1),
    step: (a, b) => !cliff?.(a, b),
  }
}
const at = (x: number, z: number, sizeX = 32) => x + z * sizeX

describe('worn ground', () => {
  it('a footstep wears a soft patch, strongest in the middle', () => {
    const g = createWear(16, 16)
    const crossed = stamp(g, 8, 8, 200, 1.5)
    expect(g.data[at(7, 7, 16)]).toBeGreaterThan(g.data[at(6, 7, 16)]!)
    expect(g.data[at(0, 0, 16)]).toBe(0)
    expect(crossed).toBeGreaterThan(0)
    // saturates
    for (let k = 0; k < 10; k++) stamp(g, 8, 8, 200, 1.5)
    expect(g.data[at(7, 7, 16)]).toBe(255)
  })

  it('grass grows back, but never over a laid trail', () => {
    const g = createWear(16, 16)
    layTrails(g, [[at(2, 2, 16), at(3, 2, 16), at(4, 2, 16)]], 1, 1)
    stamp(g, 10, 10, 200, 1)
    for (let k = 0; k < 20; k++) regrow(g, 20)
    expect(g.data[at(10, 10, 16)]).toBe(0)
    expect(g.data[at(3, 2, 16)]).toBeGreaterThan(128)
  })

  it('finds the way round a wall and not up a cliff', () => {
    // a wall across x = 10 with a gap at z = 20
    const g = ground(32, 32, (x, z) => x === 10 && z !== 20)
    const p = findPath(g, [at(2, 5)], [at(20, 5)])!
    expect(p[0]).toBe(at(2, 5))
    expect(p.at(-1)).toBe(at(20, 5))
    expect(p).toContain(at(10, 20))
    const blocked = ground(32, 32, undefined, (a, b) => a % 32 < 10 !== b % 32 < 10)
    expect(findPath(blocked, [at(2, 5)], [at(20, 5)])).toBeNull()
  })

  it('steps one cell at a time, never through a corner', () => {
    const g = ground(32, 32, (x, z) => (x === 5 && z === 6) || (x === 6 && z === 5))
    const p = findPath(g, [at(5, 5)], [at(6, 6)])!
    for (let k = 1; k < p.length; k++) {
      const dx = Math.abs((p[k]! % 32) - (p[k - 1]! % 32))
      const dz = Math.abs(Math.floor(p[k]! / 32) - Math.floor(p[k - 1]! / 32))
      expect(Math.max(dx, dz)).toBe(1)
    }
    expect(p.length).toBeGreaterThan(2)
  })

  it('joins every door into one network, later trails merging into earlier ones', () => {
    const g = ground(48, 48)
    const doors = [[at(5, 5, 48)], [at(40, 6, 48)], [at(22, 40, 48)], [at(24, 8, 48)]]
    const trails = trailNetwork(g, doors)
    expect(trails).toHaveLength(3)
    // connected: flood over the trails' cells from the first door reaches all doors
    const cells = new Set(trails.flat())
    for (const d of doors) expect(cells.has(d[0]!)).toBe(true)
    const seen = new Set([doors[0]![0]!])
    const queue = [doors[0]![0]!]
    while (queue.length) {
      const i = queue.pop()!
      for (const dz of [-1, 0, 1])
        for (const dx of [-1, 0, 1]) {
          const j = i + dx + dz * 48
          if (cells.has(j) && !seen.has(j)) (seen.add(j), queue.push(j))
        }
    }
    for (const d of doors) expect(seen.has(d[0]!)).toBe(true)
  })

  it('lays the same trails for the same island', () => {
    const g = ground(48, 48, (x, z) => x > 20 && x < 26 && z > 10 && z < 30)
    const doors = [[at(5, 20, 48)], [at(40, 20, 48)], [at(22, 40, 48)]]
    const a = createWear(48, 48)
    const b = createWear(48, 48)
    layTrails(a, trailNetwork(g, doors), 1.2, 7)
    layTrails(b, trailNetwork(g, doors), 1.2, 7)
    expect(a.data).toEqual(b.data)
    expect(a.data.some((v) => v > 128)).toBe(true)
  })

  it('saves and loads as runs', () => {
    const g = createWear(40, 30)
    stamp(g, 12, 9, 180, 3)
    stamp(g, 30, 20, 90, 2)
    const s = encodeRuns(g.data)
    expect(s.length).toBeLessThan(g.data.length)
    expect(decodeRuns(s, g.data.length)).toEqual(g.data)
    expect(decodeRuns(s, g.data.length + 1)).toBeNull()
    expect(decodeRuns('zz:1', 1)).toBeNull()
    expect(decodeRuns('', 0)).toEqual(new Uint8Array(0))
  })
})

describe('where somebody works', () => {
  // the plugin's own settings: a deed's wear and reach, how far deeds wear the ground, a day's regrowth
  const { work: WORK, workRadius: REACH, workMost: MOST, regrow: REGROW } = Config.parse({})

  it('a tree felled blow by blow leaves a bare patch underfoot', () => {
    const g = createWear(9, 9)
    let bared = 0
    for (let blow = 0; blow < 6; blow++) bared += stamp(g, 4.5, 4.5, WORK, REACH, 128, g.data, MOST)
    expect(bared).toBeGreaterThan(0)
    expect(g.data[4 + 4 * 9]).toBeGreaterThanOrEqual(128)
    // and none a few steps off
    expect(g.data[7 + 4 * 9]).toBe(0)
  })

  it('one deed alone does not show', () => {
    const g = createWear(9, 9)
    expect(stamp(g, 4.5, 4.5, WORK, REACH, 128, g.data, MOST)).toBe(0)
  })

  it('however long the work, grass is back within a week of rest', () => {
    const g = createWear(9, 9)
    for (let blow = 0; blow < 100; blow++) stamp(g, 4.5, 4.5, WORK, REACH, 128, g.data, MOST)
    expect(g.data[4 + 4 * 9]).toBe(MOST)
    for (let day = 0; day < 7 && g.data[4 + 4 * 9]! >= 128; day++) regrow(g, REGROW, 128)
    expect(g.data[4 + 4 * 9]).toBeLessThan(128)
  })

  it('work does not grow grass over a well-trodden trail', () => {
    const g = createWear(9, 9)
    g.data[4 + 4 * 9] = 240
    stamp(g, 4.5, 4.5, WORK, REACH, 128, g.data, MOST)
    expect(g.data[4 + 4 * 9]).toBe(240)
  })
})
