import { describe, expect, it } from 'vitest'
import { addLeaves } from '../../../src/engine/models/leaves'
import type { SmoothGeometry } from '../../../src/engine/models/smoothMesh'

describe('leaves on a crown', () => {
  it('face outwards, wherever they grow', () => {
    for (const n of [
      [0, 1, 0],
      [1, 0, 0],
      [0, 0, -1],
      [0.6, -0.64, 0.48],
    ]) {
      const g = { position: [0, 0, 0], normal: [...n], colorIndex: [2], index: [] } as unknown as SmoothGeometry
      addLeaves(g, { count: 1, size: 1, stand: 0.5 })
      expect(g.index.length).toBeGreaterThan(0)
      const p = (i: number, c: number) => g.position[g.index[i]! * 3 + c]!
      for (let t = 0; t < g.index.length; t += 3) {
        const [ax, ay, az] = [0, 1, 2].map((c) => p(t + 1, c) - p(t, c)) as [number, number, number]
        const [bx, by, bz] = [0, 1, 2].map((c) => p(t + 2, c) - p(t, c)) as [number, number, number]
        const out = (ay * bz - az * by) * n[0]! + (az * bx - ax * bz) * n[1]! + (ax * by - ay * bx) * n[2]!
        expect(out).toBeGreaterThan(0)
      }
    }
  })
})
