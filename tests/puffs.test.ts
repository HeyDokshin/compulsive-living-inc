import { describe, expect, it } from 'vitest'
import { breathAmount, PuffPool, steamAmount } from '../src/plugins/puffs/pool'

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
