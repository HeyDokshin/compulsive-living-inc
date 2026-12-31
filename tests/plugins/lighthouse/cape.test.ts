/** Where the shells along the way to the lighthouse lie. */
import { describe, expect, it } from 'vitest'
import { edges } from '../../../src/plugins/lighthouse/cape'

const cells = (...at: Array<[number, number]>) => at.map(([x, z]) => ({ x, z }))

describe('the shells along the way', () => {
  it('lie at both sides of each cell of it', () => {
    const got = edges(cells([0, 0], [0, 1], [0, 2]), 14, 0.4)
    expect(got).toHaveLength(4)
    expect(got.map((c) => Math.abs(c.x - 0.5).toFixed(2))).toEqual(['0.40', '0.40', '0.40', '0.40'])
    expect(got.map((c) => c.z)).toEqual([0.5, 0.5, 1.5, 1.5])
  })
  it('go as far as they are told', () => {
    expect(edges(cells([0, 0], [1, 0], [2, 0], [3, 0]), 2, 0.4)).toHaveLength(4)
    expect(edges(cells([0, 0], [1, 0]), 0, 0.4)).toEqual([])
  })
  it('leave a turn of the way open', () => {
    const way = cells([0, 0], [0, 1], [1, 1], [2, 1])
    for (const c of edges(way, 14, 0.4)) {
      const [dx, dz] = [c.x - Math.floor(c.x) - 0.5, c.z - Math.floor(c.z) - 0.5]
      const beyond = { x: Math.floor(c.x) + Math.sign(Math.round(dx * 10)), z: Math.floor(c.z) + Math.sign(Math.round(dz * 10)) }
      expect(way).not.toContainEqual(beyond)
    }
  })
  it('stop where the way goes on over a ladder or a ferry', () => {
    expect(edges(cells([0, 0], [0, 1], [5, 9], [5, 10]), 14, 0.4)).toHaveLength(2)
  })
  it('are none without a way', () => {
    expect(edges(cells([0, 0]), 14, 0.4)).toEqual([])
  })
})
