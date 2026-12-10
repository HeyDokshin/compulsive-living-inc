import { describe, expect, it } from 'vitest'
import { approach, crouchAt, gaitMix, turnAt, type MoveKey } from '../src/engine/models/motion'

const keys: MoveKey[] = [
  { at: 0.5, ease: 'linear', crouch: 40, bones: { arm: [-90, 0, 0] } },
  { at: 0.75, ease: 'linear', crouch: 0, bones: {} },
]

describe('animation blending', () => {
  it('mixes standing, walking and running without gaps', () => {
    const out = { idle: 0, walk: 0, run: 0 }
    let last = { idle: 1, walk: 0, run: 0 }
    for (let s = 0; s <= 2.5; s += 0.01) {
      gaitMix(s, 1, 1.8, out)
      expect(out.idle + out.walk + out.run).toBeCloseTo(1)
      for (const k of ['idle', 'walk', 'run'] as const) expect(Math.abs(out[k] - last[k])).toBeLessThan(0.08)
      last = { ...out }
    }
    expect(gaitMix(0, 1, 1.8, out)).toEqual({ idle: 1, walk: 0, run: 0 })
    expect(gaitMix(1, 1, 1.8, out)).toEqual({ idle: 0, walk: 1, run: 0 })
    expect(gaitMix(1.8, 1, 1.8, out).run).toBe(1)
    expect(gaitMix(3, 1, Infinity, out).walk).toBe(1)
  })

  it('turns back halfway through a fade without a jump', () => {
    expect(approach(0.4, 1, 0.1)).toBeCloseTo(0.5)
    expect(approach(0.5, 0, 0.1)).toBeCloseTo(0.4)
    expect(approach(0.95, 1, 0.1)).toBe(1)
  })
})

describe('hand-made moves', () => {
  it('start and end standing', () => {
    expect(turnAt(keys, 'arm', 0)[0]).toBeCloseTo(0)
    expect(turnAt(keys, 'arm', 1)[0]).toBeCloseTo(0)
    expect(crouchAt(keys, 1)).toBeCloseTo(0)
  })

  it('go through their moments', () => {
    expect(turnAt(keys, 'arm', 0.25)[0]).toBeCloseTo(-45)
    expect(turnAt(keys, 'arm', 0.5)[0]).toBeCloseTo(-90)
    expect(crouchAt(keys, 0.625)).toBeCloseTo(20)
    expect(turnAt(keys, 'leg', 0.5)).toEqual([0, 0, 0])
  })
})
