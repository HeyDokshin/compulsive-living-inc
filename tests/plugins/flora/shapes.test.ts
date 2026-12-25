import { describe, expect, it } from 'vitest'
import { blossom, greenery, STEM } from '../../../src/plugins/flora/shapes'

describe('a flower of the lawn', () => {
  it.each([
    ['its greenery', greenery('#7cc35c')],
    ['its head', blossom()],
  ])('%s is sound, light and lit from above', (_name, p) => {
    const n = p.position.length / 3
    expect(p.color.length).toBe(n)
    expect(p.index.length / 3).toBeLessThan(240)
    for (const i of p.index) expect(i).toBeLessThan(n)
    for (let v = 0; v < n; v++) expect(p.normal[v * 3 + 1]).toBeGreaterThan(0)
  })
  it('carries its head on the stalk', () => {
    const ys = (p: { position: number[] }) => p.position.filter((_, i) => i % 3 === 1)
    expect(Math.min(...ys(blossom()))).toBeGreaterThan(STEM - 0.02)
    expect(Math.min(...ys(greenery('#7cc35c')))).toBeLessThan(0)
  })
})
