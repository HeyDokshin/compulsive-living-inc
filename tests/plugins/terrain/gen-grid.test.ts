/** Grids of the island's cells: how far each is from the sea, what a flood reaches, where one stands on a level. */
import { describe, expect, it } from 'vitest'
import type { TerrainData } from '../../../src/plugins/terrain/genConfig'
import { calm, computeOceanDistance, Counts, distanceTo, flood, groundOfTier, pieces, trimmed } from '../../../src/plugins/terrain/genGrid'

/** A map drawn with `#` for land, 5 cells across. */
const map = (rows: string[]) => Uint8Array.from(rows.join(''), (c) => (c === '#' ? 1 : 0))

describe('distance to the sea', () => {
  it('is 0 in the sea and counts cells inland, going round what is in the way', () => {
    const land = map(['.....', '.###.', '.###.', '.###.', '.....'])
    const t = { land, oceanDistance: new Int16Array(25) } as unknown as TerrainData
    const d = computeOceanDistance(t, 5, 5)
    expect(d).toBe(t.oceanDistance)
    expect([...d]).toEqual([0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 2, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0])
  })

  it('is −1 everywhere on a map with no sea', () => {
    const t = { land: new Uint8Array(9).fill(1), oceanDistance: new Int16Array(9) } as unknown as TerrainData
    expect([...computeOceanDistance(t, 3, 3)]).toEqual(Array.from({ length: 9 }, () => -1))
  })
})

describe('a flood', () => {
  it('reaches what is joined by a side, not by a corner, and not what it may not pass', () => {
    const land = map(['##...', '##...', '..#..', '...##', '...##'])
    const seen = flood(5, 5, [0], (i) => land[i] === 1)
    expect([...seen]).toEqual([1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  })

  it('starts nowhere it may not pass', () => {
    const land = map(['.#...'])
    expect([...flood(5, 1, [0], (i) => land[i] === 1)]).toEqual([0, 0, 0, 0, 0])
  })
})

describe('where one stands on a level', () => {
  it('is the ground, or the height of a terrace above it — never more than one', () => {
    expect(groundOfTier(10, 0, 2)).toBe(10)
    expect(groundOfTier(10, 1, 2)).toBe(12)
    expect(groundOfTier(10, 3, 2)).toBe(12)
    expect(groundOfTier(10, -1, 2)).toBe(10)
  })
})

describe('shapes of land', () => {
  it('is told apart into pieces, joined by a side only', () => {
    const { label, sizes } = pieces(map(['##...', '#....', '..##.', '..#..', '....#']), 5, 5)
    expect(sizes).toEqual([3, 3, 1])
    expect([label[0], label[12], label[24], label[4]]).toEqual([0, 1, 2, -1])
  })

  it('how far a cell is from it: nothing on it, about as the crow flies off it', () => {
    const d = distanceTo(map(['#....', '.....', '.....', '.....', '.....']), 5, 5)
    expect(d[0]).toBe(0)
    expect(d[3]).toBeCloseTo(3, 5)
    expect(Math.abs(d[18]! - Math.hypot(3, 3))).toBeLessThan(0.4)
  })

  it('counted in any square of it', () => {
    const c = new Counts(map(['##...', '##...', '.....', '...##', '...##']), 5, 5)
    expect(c.in(0, 0, 4, 4)).toBe(8)
    expect(c.in(1, 1, 3, 3)).toBe(2)
    expect(c.in(-3, -3, 0, 0)).toBe(1)
  })

  it('narrower than so many cells goes, wider stays', () => {
    const wide = trimmed(map(['.....', '.###.', '.###.', '.#...', '.#...']), 5, 5, 2)
    expect([...wide]).toEqual([...map(['.....', '.###.', '.###.', '.....', '.....'])])
    const cells = Array.from({ length: 144 }, (_, i) => (i % 12 > 2 && i % 12 < 9 && i > 24 && i < 108 ? 1 : 0))
    cells[3 * 12 + 9] = 1 // a tooth a cell wide
    const smooth = calm(Uint8Array.from(cells), 12, 12, 3)
    expect(smooth[3 * 12 + 9]).toBe(0)
    expect(smooth[5 * 12 + 5]).toBe(1)
  })
})
