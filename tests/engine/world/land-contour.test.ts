import { describe, expect, it } from 'vitest'
import { cornerMask, edgeAt, OFFSET_MAX, onLand, segmentsOf, type Edge } from '../../../src/engine/world/land/contour'

const e: Edge = { d: 0, nx: 0, nz: 0 }

describe('the outline of the land', () => {
  it('crosses a corner square only in the middles of its sides', () => {
    for (let m = 1; m < 15; m++) {
      const s = segmentsOf(m)
      expect(s.length).toBeGreaterThan(0)
      for (let i = 0; i < s.length; i += 2) {
        expect(Math.abs(s[i]!)).toBeLessThanOrEqual(0.5 + 1e-6)
        expect(Math.abs(s[i + 1]!)).toBeLessThanOrEqual(0.5 + 1e-6)
        // on the outline the measure is 0
        expect(Math.abs(edgeAt(m, s[i]!, s[i + 1]!, e).d)).toBeLessThan(1e-5)
      }
    }
  })

  it('stays close to the cells, whatever they are', () => {
    let off = 0
    for (let seed = 1; seed < 6; seed++) {
      const solid = (x: number, z: number) => ((Math.imul(x * 73856093 + seed, 19349663) ^ Math.imul(z, 83492791)) >>> 7) % 3 > 0
      for (let x = 0; x < 12; x += 0.13)
        for (let z = 0; z < 12; z += 0.13) {
          const land = onLand(solid, x, z)
          if (land === solid(Math.floor(x), Math.floor(z))) continue
          // off its own cell only right by a cell of the other kind
          let near = Infinity
          for (let dx = -1; dx <= 1; dx++)
            for (let dz = -1; dz <= 1; dz++) {
              const cx = Math.floor(x) + dx
              const cz = Math.floor(z) + dz
              if (solid(cx, cz) === land) near = Math.min(near, Math.hypot(Math.max(cx - x, 0, x - cx - 1), Math.max(cz - z, 0, z - cz - 1)))
            }
          expect(near).toBeLessThanOrEqual(OFFSET_MAX + 1e-6)
          off++
        }
    }
    // the outline does leave the cells somewhere: the rule above was put to the test
    expect(off).toBeGreaterThan(0)
  })

  it('is the same from any cell: a corner decides it alone', () => {
    const solid = (x: number, z: number) => x + z < 5
    // of the four cells round the corner (3, 3) only (2, 2) is land
    expect(cornerMask(solid, 3, 3)).toBe(1)
    // …and land further off changes nothing
    expect(cornerMask((x, z) => solid(x, z) || x > 4 || z > 4, 3, 3)).toBe(1)
    expect(edgeAt(1, -0.5, -0.5, e).d).toBeGreaterThan(0)
    expect(edgeAt(1, 0.5, 0.5, e).d).toBeLessThan(0)
  })
})
