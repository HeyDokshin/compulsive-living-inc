import { describe, expect, it } from 'vitest'
import { LampList } from '../../../src/engine/render/lamps'

describe('lamps', () => {
  it('chooses the brightest, nearest lamps, best first', () => {
    const l = new LampList()
    l.add(0, 1, 0, 1, 1, 1, 1, 2) // 0: here
    l.add(20, 1, 0, 1, 1, 1, 1, 2) // 1: far away
    l.add(1, 1, 0, 1, 1, 1, 3, 2) // 2: near and bright
    l.add(0, 1, 2, 1, 1, 1, 1, 2) // 3: a little further
    const out = new Int32Array(8)
    const s = new Float32Array(8)
    expect(l.choose(0, 1, 0, 2, out, s)).toBe(2)
    expect([...out.slice(0, 2)]).toEqual([2, 0])
    expect(l.choose(0, 1, 0, 8, out, s)).toBe(4)
    expect([...out.slice(0, 4)]).toEqual([2, 0, 3, 1])
  })

  it('skips lamps that are off, grows past its first slots and forgets each frame', () => {
    const l = new LampList()
    l.add(0, 0, 0, 1, 1, 1, 0, 2)
    l.add(0, 0, 0, 1, 1, 1, 1, 0)
    expect(l.count).toBe(0)
    for (let i = 0; i < 40; i++) l.add(i, 0, 0, 1, 1, 1, 1, 2)
    expect(l.count).toBe(40)
    const out = new Int32Array(3)
    expect(l.choose(39, 0, 0, 3, out, new Float32Array(3))).toBe(3)
    expect([...out]).toEqual([39, 38, 37])
    l.clear()
    expect(l.choose(0, 0, 0, 3, out, new Float32Array(3))).toBe(0)
  })
})
