import { describe, expect, it } from 'vitest'
import { lanternSpots, perVoxel, snowSpot } from '../../../src/plugins/festivals/lights'

const grid = Array.from({ length: 64 }, (_, i) => ({ x: (i % 8) * 6, z: Math.floor(i / 8) * 6 }))
const apartOf = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

describe('lanterns across the island', () => {
  it('stand in the same places for the same seed, and elsewhere for another', () => {
    const a = lanternSpots(grid, 5, 12, 7)
    expect(a).toHaveLength(5)
    expect(lanternSpots([...grid].reverse(), 5, 12, 7)).toEqual(a) // whatever order the places were found in
    expect(lanternSpots(grid, 5, 12, 8)).not.toEqual(a)
  })

  it('keep apart', () => {
    for (const seed of [1, 2, 3, 99]) {
      const spots = lanternSpots(grid, 5, 12, seed)
      for (let i = 0; i < spots.length; i++) for (let k = i + 1; k < spots.length; k++) expect(apartOf(spots[i]!, spots[k]!)).toBeGreaterThanOrEqual(12)
    }
  })

  it('are fewer when there is no room for more', () => {
    const far = [
      { x: 0, z: 0 },
      { x: 40, z: 0 },
      { x: 0, z: 40 },
    ]
    expect(lanternSpots(far, 5, 12, 7)).toHaveLength(3)
    expect(
      lanternSpots(
        [
          { x: 0, z: 0 },
          { x: 3, z: 0 },
          { x: 0, z: 3 },
        ],
        5,
        12,
        7,
      ),
    ).toHaveLength(1)
    expect(lanternSpots([], 5, 12, 7)).toEqual([])
    expect(lanternSpots(grid, 0, 12, 7)).toEqual([])
  })
})

describe('snow lights', () => {
  it('fly around a point, within reach of a net, written into the same record', () => {
    const out = { x: 0, y: 0, z: 0 }
    let n = 0
    const rnd = () => ((n = (n * 9301 + 49297) % 233280), n / 233280)
    for (let i = 0; i < 200; i++) {
      snowSpot(out, 30, 40, 14, [1.2, 2.2], rnd)
      expect(Math.hypot(out.x - 30, out.z - 40)).toBeLessThanOrEqual(14)
      expect(out.y).toBeGreaterThanOrEqual(1.2)
      expect(out.y).toBeLessThanOrEqual(2.2)
    }
  })
})

describe('the size a festival thing is set out at', () => {
  it('is given per voxel of a model drawn 16 to a block, and holds for a model drawn finer', () => {
    expect(perVoxel(0.11, 1 / 16)).toBeCloseTo(0.11)
    expect(perVoxel(0.11, 1 / 32)).toBeCloseTo(0.055)
    // a lantern 7 voxels across then, 14 now: as wide as it was
    expect(14 * perVoxel(0.11, 1 / 32)).toBeCloseTo(7 * 0.11)
  })
  it('takes a model it does not know for one drawn 16 to a block', () => {
    expect(perVoxel(0.11, undefined)).toBeCloseTo(0.11)
  })
})
