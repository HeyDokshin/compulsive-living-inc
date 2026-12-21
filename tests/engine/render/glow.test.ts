import { describe, expect, it } from 'vitest'
import { gloomLights, lightsOn } from '../../../src/engine/render/glow'

describe('windows light up at dusk', () => {
  const at = (h: number) => lightsOn(h, 17.6, 6.4, 0.9, 0.4)
  it('dark by day, full in the evening', () => {
    expect(at(12)).toBe(0)
    expect(at(17)).toBe(0)
    expect(at(17.6 + 0.45)).toBeCloseTo(0.5, 5)
    expect(at(20)).toBe(1)
  })
  it('dims to a night-light after midnight and goes out at dawn', () => {
    expect(at(22.5)).toBe(1)
    expect(at(23.5)).toBeGreaterThan(0.4)
    expect(at(23.5)).toBeLessThan(1)
    expect(at(2)).toBeCloseTo(0.4, 5)
    expect(at(6.4 - 0.45)).toBeCloseTo(0.2, 5)
    expect(at(6.5)).toBe(0)
  })
  it('comes on in gloomy weather, bit by bit', () => {
    expect(gloomLights(0.1, 0.25, 0.55)).toBe(0)
    expect(gloomLights(0.4, 0.25, 0.55)).toBeCloseTo(0.5, 5)
    expect(gloomLights(0.9, 0.25, 0.55)).toBe(1)
  })
})
