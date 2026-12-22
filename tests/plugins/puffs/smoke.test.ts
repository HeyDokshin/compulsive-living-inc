import { describe, expect, it } from 'vitest'
import { smokeAmount, smokeRise, turnSpot } from '../../../src/plugins/puffs/smoke'

const rule = {
  from: 14,
  full: 0,
  seasons: { spring: 0.35, summer: 0, autumn: 0.55, winter: 1 },
  cooking: 0.35,
  breakfast: 7.5,
  supper: 18.5,
  meal: 1.5,
}

describe('smoke from chimneys', () => {
  it('rises thicker the colder it is, and not at all on a warm afternoon', () => {
    expect(smokeAmount(25, 'summer', 14, rule)).toBe(0)
    expect(smokeAmount(-5, 'winter', 14, rule)).toBe(1)
    const cool = smokeAmount(7, 'autumn', 14, rule)
    expect(cool).toBeGreaterThan(0)
    expect(cool).toBeLessThan(1)
    expect(smokeAmount(2, 'autumn', 14, rule)).toBeGreaterThan(cool)
  })

  it('on the island’s own weather follows the season', () => {
    expect(smokeAmount(null, 'winter', 14, rule)).toBe(1)
    expect(smokeAmount(null, 'summer', 14, rule)).toBe(0)
    expect(smokeAmount(null, 'autumn', 14, rule)).toBeCloseTo(0.55)
  })

  it('shows a little at breakfast and supper even when it is warm', () => {
    expect(smokeAmount(25, 'summer', 7.5, rule)).toBeCloseTo(0.35)
    expect(smokeAmount(25, 'summer', 18.5, rule)).toBeCloseTo(0.35)
    expect(smokeAmount(25, 'summer', 12, rule)).toBe(0)
  })

  it('rises less in a strong wind, which lays it over', () => {
    expect(smokeRise(0.6, 0, 0.7)).toBeCloseTo(0.6)
    expect(smokeRise(0.6, 1, 0.7)).toBeCloseTo(0.18)
    expect(smokeRise(0.6, 3, 0.7)).toBeCloseTo(0.18)
  })

  it('leaves the chimney where it stands as the house is turned', () => {
    const out = { x: 0, y: 0, z: 0 }
    turnSpot({ x: 1, y: 3, z: 0 }, 0, out)
    expect(out).toEqual({ x: 1, y: 3, z: 0 })
    turnSpot({ x: 1, y: 3, z: 0 }, Math.PI / 2, out)
    expect(out.x).toBeCloseTo(0)
    expect(out.z).toBeCloseTo(-1)
  })
})
