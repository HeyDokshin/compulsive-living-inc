import { describe, expect, it } from 'vitest'
import { Shoes } from '../../../src/plugins/player/shoes'

describe('wet shoes', () => {
  it('are dry until they step in a puddle, then leave fainter and fainter prints', () => {
    const s = new Shoes()
    expect(s.step(0, false, 4)).toBe(0)
    expect(s.step(1, false, 4)).toBe(0) // no print under the water
    expect([1, 2, 3, 4, 5].map(() => s.step(0, false, 4))).toEqual([1, 0.75, 0.5, 0.25, 0])
  })
  it('get wet again at the next puddle, and are wiped by snow', () => {
    const s = new Shoes()
    s.step(1, false, 4)
    s.step(0, false, 4)
    s.step(0.9, false, 4)
    expect(s.step(0.1, false, 4)).toBe(1) // the rim of a puddle wets nothing
    expect(s.step(0, true, 4)).toBe(0)
    expect(s.step(0, false, 4)).toBe(0)
  })
  it('may be told to dry, or never to get wet', () => {
    const s = new Shoes()
    s.step(1, false, 4)
    s.dry()
    expect(s.step(0, false, 4)).toBe(0)
    s.step(1, false, 0)
    expect(s.step(0, false, 0)).toBe(0)
  })
})
