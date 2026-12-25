import { describe, expect, it } from 'vitest'
import { breathAmount, breathed, PuffPool, scatter, steamAmount } from '../../../src/plugins/puffs/pool'

describe('puffs', () => {
  it('never hold more than their pool, and are all gone once they have lived', () => {
    const p = new PuffPool(16)
    for (let i = 0; i < 100; i++) p.spawn(0, 0, 0, 0, 0.3, 0, 1 + (i % 3) * 0.2, 0.3)
    expect(p.alive).toBe(16)
    for (let i = 0; i < 30; i++) p.step(0.1, 0, 0, 1, 0)
    expect(p.alive).toBe(0)
  })

  it('rise, drift with the wind and slow down', () => {
    const p = new PuffPool(4)
    p.spawn(0, 1, 0, 0, 0.5, 0, 10, 0.2)
    p.step(1, 0.4, 0, 0.5, 0.2)
    expect(p.y[0]).toBeGreaterThan(1)
    expect(p.x[0]).toBeGreaterThan(0)
    const v = p.vy[0]!
    p.step(1, 0, 0, 0.5, 0)
    expect(p.vy[0]).toBeLessThan(v)
  })

  it('breath shows only in the cold', () => {
    expect(breathAmount(15, 'summer', 0, 5, -3)).toBe(0)
    expect(breathAmount(-6, 'winter', 0, 5, -3)).toBe(1)
    expect(breathAmount(1, 'autumn', 0, 5, -3)).toBeGreaterThan(0)
    // the island's own weather (no thermometer): winter and rime say it is cold
    expect(breathAmount(null, 'summer', 0, 5, -3)).toBe(0)
    expect(breathAmount(null, 'winter', 0, 5, -3)).toBeGreaterThan(0)
    expect(breathAmount(null, 'autumn', 1, 5, -3)).toBeGreaterThan(0)
  })

  it('steam rises from wet ground in the sun, not while it rains', () => {
    expect(steamAmount(0.8, 1, false)).toBeGreaterThan(0.5)
    expect(steamAmount(0.8, 1, true)).toBe(0)
    expect(steamAmount(0, 1, false)).toBe(0)
    expect(steamAmount(0.8, 0, false)).toBe(0)
  })
})

describe('a breath', () => {
  it('is let out little by little, whole by its end, whatever the frames are', () => {
    for (const dt of [1 / 144, 1 / 60, 0.1, 0.4]) {
      let out = 0
      let most = 0
      for (let at = 0; at < 3.2; at += dt) {
        const now = breathed(at, 0.5, 7) - breathed(at - dt, 0.5, 7)
        most = Math.max(most, now)
        out += now
      }
      expect(out, `${dt}`).toBe(7)
      if (dt < 0.05) expect(most).toBe(1)
    }
  })
})

describe('the scatter of puffs', () => {
  it('spreads evenly over [0, 1) and repeats from the same seed', () => {
    const a = scatter(7)
    const b = scatter(7)
    let sum = 0
    for (let i = 0; i < 4000; i++) {
      const v = a()
      expect(v).toBe(b())
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
      sum += v
    }
    expect(sum / 4000).toBeCloseTo(0.5, 1)
  })
})

describe('the kinds of puffs', () => {
  it('keep what they are when others in the pool are gone', () => {
    const p = new PuffPool(4)
    p.spawn(0, 0, 0, 0, 0, 0, 0.5, 0.2, 0)
    p.spawn(1, 0, 0, 0, 0, 0, 5, 0.2, 2)
    p.step(1, 0, 0, 1, 0)
    expect(p.alive).toBe(1)
    expect(p.x[0]).toBe(1)
    expect(p.kind[0]).toBe(2)
  })
})

describe('rising puffs', () => {
  it('keep rising however the air slows them, while plain ones settle', () => {
    const p = new PuffPool(4)
    p.spawn(0, 0, 0, 0, 0.5, 0, 20, 0.2, 0, 0)
    p.spawn(0, 0, 0, 0, 0.5, 0, 20, 0.2, 2, 0.4)
    for (let i = 0; i < 100; i++) p.step(0.1, 0, 0, 1.6, 0)
    expect(p.y[0]).toBeLessThan(0.4)
    expect(p.y[1]).toBeGreaterThan(3.5)
  })
})
