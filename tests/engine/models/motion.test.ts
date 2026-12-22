import { describe, expect, it } from 'vitest'
import { approach, crouchAt, gaitMix, glanceToward, steadyTurns, stretchTurns, turnAt, turned, type MoveKey } from '../../../src/engine/models/motion'

const keys: MoveKey[] = [
  { at: 0.5, ease: 'linear', crouch: 40, bones: { arm: [-90, 0, 0] } },
  { at: 0.75, ease: 'linear', crouch: 0, bones: {} },
]

describe('animation blending', () => {
  it('favors a nearby visitor in the forward cone without turning beyond the head overlay', () => {
    expect(glanceToward(-0.5, 0, 1, 0, 2)).toBeGreaterThan(0.8)
    expect(glanceToward(0.5, 0, -1, 0, 2)).toBeLessThan(-0.8)
    expect(glanceToward(0.5, 0, 0, 0, 2)).toBe(0)
    expect(glanceToward(0.5, 0, 0.2, 0, -2)).toBe(0.5)
    expect(glanceToward(0.5, 0, 0.1, 0, 0.1)).toBe(0.5)
    expect(glanceToward(0.5, 0, 0, 2, 2)).toBe(0.5)
    expect(glanceToward(0.5, 0, 1, 0, 5)).toBe(0.5)
    expect(glanceToward(0, Math.PI - 0.2, -0.2, 0, -2)).toBeGreaterThan(0)
    for (let x = -4; x <= 4; x += 0.01) expect(Math.abs(glanceToward(0.4, 0, x, 0, 0.8))).toBeLessThanOrEqual(1)
  })

  it('fades tracking smoothly near the edge of its range', () => {
    const yaw = Math.PI / 6
    const at = (r: number) => glanceToward(0, 0, r * Math.sin(yaw), 0, r * Math.cos(yaw))
    expect(at(3)).toBeCloseTo(1)
    expect(at(4)).toBeCloseTo(0.5)
    expect(at(4.99)).toBeLessThan(0.001)
    expect(at(5.01)).toBe(0)
  })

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

  it('pass a moment on the way without a stop, rest where they turn back, never swing past', () => {
    const at = (t: number, x: number): MoveKey => ({ at: t, ease: 'smooth', crouch: 0, bones: { arm: [x, 0, 0] } })
    const move = [at(0.25, 20), at(0.5, 60), at(0.75, 30)]
    const x = (t: number) => turnAt(move, 'arm', t)[0]
    const rate = (t: number) => (x(t + 1e-4) - x(t - 1e-4)) / 2e-4
    expect(rate(0.25)).toBeGreaterThan(80)
    expect(Math.abs(rate(0.5))).toBeLessThan(1)
    for (const k of move) expect(x(k.at)).toBeCloseTo(k.bones.arm![0])
    let last = rate(0.001)
    for (let t = 0; t <= 1; t += 0.005) {
      expect(x(t)).toBeLessThanOrEqual(60.001)
      expect(x(t)).toBeGreaterThanOrEqual(-0.001)
      if (t > 0.005 && t < 0.99) {
        expect(Math.abs(rate(t) - last)).toBeLessThan(25) // no jolt
        last = rate(t)
      }
    }
  })

  it('turn the short way round', () => {
    expect(turned(3, -3)).toBeCloseTo(Math.PI * 2 - 6)
    expect(turned(0.2, 0.5)).toBeCloseTo(0.3)
  })
})

describe('the shake out of a standing pose', () => {
  it('calms a trembling track, keeps it a turn and closes the loop', () => {
    const times = Array.from({ length: 41 }, (_, i) => i / 20)
    const values = times.flatMap((_, i) => [Math.sin((i % 2 ? 1 : -1) * 0.02), 0, 0, Math.cos(0.02)])
    const out = steadyTurns(times, values, 0.2, true)
    for (let i = 0; i < times.length; i++) {
      expect(Math.abs(out[i * 4]!)).toBeLessThan(0.004)
      expect(Math.hypot(...out.slice(i * 4, i * 4 + 4))).toBeCloseTo(1, 4)
    }
    for (let k = 0; k < 4; k++) expect(out[160 + k]).toBeCloseTo(out[k]!, 5)
  })
})

describe('longer steps', () => {
  it('swing as many times further about the same middle', () => {
    const turn = (deg: number) => [Math.sin((deg * Math.PI) / 360), 0, 0, Math.cos((deg * Math.PI) / 360)]
    const out = stretchTurns([...turn(-10), ...turn(30), ...turn(-10), ...turn(30)], 1.5)
    const degrees = [0, 1].map((i) => (Math.atan2(out[i * 4]!, out[i * 4 + 3]!) * 360) / Math.PI)
    expect(degrees[0]).toBeCloseTo(-20, 3)
    expect(degrees[1]).toBeCloseTo(40, 3)
  })
})
