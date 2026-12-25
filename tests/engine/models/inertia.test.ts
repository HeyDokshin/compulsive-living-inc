import { describe, expect, it } from 'vitest'
import { bounce, ease, reachFor, type Off } from '../../../src/engine/models/inertia'
import { BodyLife } from '../../../src/engine/models/bodyLife'

const after = (step: (o: Off, dt: number) => void, seconds: number, dt: number) => {
  const o = { x: 1, v: 3 }
  for (let i = 0; i < Math.round(seconds / dt); i++) step(o, dt)
  return o
}

describe('what is left of the way', () => {
  it.each([
    ['ease', (o: Off, dt: number): void => void ease(o, 12, dt)],
    ['bounce', (o: Off, dt: number): void => void bounce(o, 12, 0.5, dt)],
  ] as const)('%s is the same path at 30, 60 and 144 frames a second', (_name, step) => {
    const fine = after(step, 0.5, 1 / 480)
    for (const rate of [30, 60, 144]) {
      const o = after(step, 0.5, 1 / rate)
      expect(o.x).toBeCloseTo(fine.x, 9)
      expect(o.v).toBeCloseTo(fine.v, 9)
    }
  })

  it('eases home without passing it, bounces a little past', () => {
    const e = { x: 1, v: 0 }
    const b = { x: 1, v: 0 }
    let least = 1
    let past = 0
    for (let i = 0; i < 120; i++) {
      least = Math.min(least, ease(e, 10, 1 / 60))
      past = Math.min(past, bounce(b, 10, 0.4, 1 / 60))
    }
    expect(least).toBeGreaterThanOrEqual(0)
    expect(Math.abs(e.x)).toBeLessThan(1e-6)
    expect(past).toBeLessThan(-0.1)
    expect(Math.abs(b.x)).toBeLessThan(0.01)
  })

  it('reaches as far as asked while that is near, and never the whole length', () => {
    expect(reachFor(0.5, 1, 0.1)).toBe(0.5)
    expect(reachFor(0.95, 1, 0.1)).toBeGreaterThan(0.9)
    expect(reachFor(5, 1, 0.1)).toBeLessThanOrEqual(1)
  })
})

describe('the body by itself', () => {
  const life = (run: number, still: number, seconds: number) => {
    let seed = 1
    const l = new BodyLife(() => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    })
    let jerk = 0
    let deepest = 0
    let was = 0
    const legs = new Set<number>()
    for (let i = 0; i < seconds * 60; i++) {
      l.update(1 / 60, still, run, 0, 4, null)
      jerk = Math.max(jerk, Math.abs(l.weight - was))
      was = l.weight
      deepest = Math.max(deepest, Math.abs(l.breath))
      if (Math.abs(l.weight) > 0.4) legs.add(Math.sign(l.weight))
    }
    return { l, jerk, deepest, legs }
  }

  it('goes from one leg to the other, slowly', () => {
    const { legs, jerk } = life(0, 1, 40)
    expect(legs.size).toBe(2)
    expect(jerk).toBeLessThan(0.05)
  })

  it('stands on neither while it goes', () => {
    expect(Math.abs(life(0, 0, 10).l.weight)).toBeLessThan(1e-3)
  })

  it('breathes deeper after a run and calms down', () => {
    const { l, deepest } = life(1, 0, 15)
    expect(deepest).toBeGreaterThan(1.8)
    let calm = 0
    for (let i = 0; i < 60 * 20; i++) {
      l.update(1 / 60, 1, 0, 0, 4, null)
      if (i > 60 * 15) calm = Math.max(calm, Math.abs(l.breath))
    }
    expect(calm).toBeLessThan(1.1)
  })
})
