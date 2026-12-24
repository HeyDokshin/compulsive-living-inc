import { describe, expect, it } from 'vitest'
import { surfaceQuad } from '../../../src/engine/render/surfaceGrid'
import { seaEdges, tileRects } from '../../../src/plugins/terrain/gen'

describe('sea tiles', () => {
  it('cover exactly the same ground', () => {
    const area = (r: readonly (readonly number[])[]) => r.reduce((s, [x0, z0, x1, z1]) => s + (x1! - x0!) * (z1! - z0!), 0)
    const rects: Array<[number, number, number, number, number]> = [
      [-24, -24, 152, 0, 1],
      [0, 0, 100, 50, 4],
    ]
    const tiles = tileRects(rects, 16)
    expect(area(tiles)).toBe(area(rects))
    // no tile is wider or longer than 16 of its own cells
    expect(tiles.filter(([x0, z0, x1, z1, c]) => x1 - x0 > 16 * c! || z1 - z0 > 16 * c!)).toEqual([])
  })

  it('stitches the coarser sea grid to every fine sample along a curved edge', () => {
    for (const [radius, cell, fine] of [
      [1, 1, 1 / 3],
      [24, 2, 1],
      [64, 4, 2],
      [160, 16, 4],
    ] as const) {
      const off = 1 / 6
      const edge = seaEdges(128, 128, off, 1 / 3)
      const pos: number[] = [],
        uv: number[] = [],
        indices: number[] = []
      surfaceQuad(pos, uv, indices, off, off - radius - cell, off + cell, off - radius, 0, edge)
      const xs = uv.filter((_, i) => i % 2 === 0 && uv[i + 1] === off - radius).sort((a, b) => a - b)
      expect(xs).toHaveLength(cell / fine + 1)
      xs.forEach((x, i) => expect(x).toBeCloseTo(off + i * fine))
      expect(Math.max(...indices)).toBeLessThan(pos.length / 3)
    }
  })
})
