import { describe, expect, it } from 'vitest'
import { TREE_VERTEX } from '../../../src/engine/models/leafShader'
import {
  BOUGH,
  boughLean,
  CROWN_BEND,
  crownLean,
  gustAt,
  gustGain,
  gustWave,
  plantLean,
  WIND_DELAY,
  WIND_GLSL,
  WIND_DIR,
} from '../../../src/engine/render/wind'

describe('the gusts of the wind', () => {
  const wave = gustWave(22, 5, 0.7)
  it('stay within 0…1 everywhere and are not all alike', () => {
    let lo = 1
    let hi = 0
    for (let i = 0; i < 400; i++) {
      const g = gustAt(i * 1.7 - 300, i * -0.9 + 40, i * 0.13, wave)
      expect(g).toBeGreaterThanOrEqual(0)
      expect(g).toBeLessThanOrEqual(1)
      lo = Math.min(lo, g)
      hi = Math.max(hi, g)
    }
    expect(lo).toBeLessThan(0.1)
    expect(hi).toBeGreaterThan(0.9)
  })
  it('travel downwind at their speed: the same gust is 5 blocks on a second later', () => {
    for (const [x, z, t] of [
      [3, 8, 0],
      [-40, 12.5, 7.3],
      [100, -60, 31],
    ] as const) {
      expect(gustAt(x + WIND_DIR[0] * 5 * 2, z + WIND_DIR[1] * 5 * 2, t + 2, wave)).toBeCloseTo(gustAt(x, z, t, wave), 6)
    }
  })
  it('a layer that answers later sees what the first saw then', () => {
    expect(gustAt(10, 4, 9, wave, 0.4)).toBeCloseTo(gustAt(10, 4, 8.6, wave), 9)
  })
  it('a gust swells a sway and a lull calms it, the wind staying what it was on average', () => {
    expect(gustGain(0, 0.7)).toBeCloseTo(0.3)
    expect(gustGain(1, 0.7)).toBeGreaterThan(2)
    expect(gustGain(0.9, 0)).toBe(1)
    let sum = 0
    for (let i = 0; i < 20000; i++) sum += gustGain(gustAt(i * 0.37, i * 0.11, i * 0.071, wave), 0.7)
    expect(sum / 20000).toBeCloseTo(1, 1)
  })
  it('the shader gets its delays as floats (GLSL does not add an int to a float)', () => {
    expect(WIND_GLSL).toContain(`#define WIND_GRASS_DELAY ${WIND_DELAY.grass.toFixed(2)}`)
    expect(WIND_GLSL).not.toMatch(/WIND_GRASS_DELAY \d+\n/)
  })
  it('the wave says how deep the lulls are', () => {
    expect(gustWave(22, 5, 0.7)[3]).toBe(0.7)
    expect(Math.hypot(WIND_DIR[0], WIND_DIR[1])).toBeCloseTo(1)
  })
})

describe('boughs in the wind', () => {
  it('the top of a crown gives more than its lower boughs', () => {
    expect(boughLean(0.8, 0.8, 1)).toBeGreaterThan(boughLean(0.8, 0.8, 0) * 1.5)
  })
  it('swing past their rest as a gust drops away, and lean on before it as it rises', () => {
    // the gust has passed: it was strong a moment ago, now it is calm
    expect(boughLean(0, 0.9, 0.5)).toBeLessThan(0)
    // a gust arriving leans the bough a little further than the gust alone would
    expect(boughLean(0.6, 0.1, 0.5)).toBeGreaterThan(boughLean(0.6, 0.6, 0.5))
  })
  it('is the same in the shaders', () => {
    expect(WIND_GLSL).toContain('float boughLean(float now, float late, float tier)')
    expect(WIND_GLSL).toContain(BOUGH.give.toFixed(3))
  })
})

describe('what hangs on a crown', () => {
  const wave = gustWave(22, 5, 0.7)
  it('goes with the crown: nothing at the foot, more the higher, and only as far as it bends', () => {
    expect(crownLean(3, 4, 0, 7, wave, 1)).toBe(0)
    let most = 0
    for (let t = 0; t < 30; t += 0.2) {
      const low = Math.abs(crownLean(3, 4, 6, t, wave, 1))
      const high = Math.abs(crownLean(3, 4, 16, t, wave, 1))
      if (high > 0.2) expect(high).toBeGreaterThan(low)
      most = Math.max(most, high)
    }
    expect(most).toBeGreaterThan(0.3)
    expect(most).toBeLessThan(1.6)
    expect(crownLean(3, 4, 16, 2, wave, 0)).toBe(0)
  })
  it('its shader bends by the same numbers', () => {
    expect(TREE_VERTEX).toContain(`(${CROWN_BEND.still} + uGust.w * ${CROWN_BEND.gust} * lean`)
  })
})

describe('what sits on a plant', () => {
  const wave = gustWave(14, 5, 0.6)
  const lean = (y: number, rotY = 0, wind = 1, time = 3) => {
    const out = { x: 0, z: 0 }
    plantLean(4.5, 7.5, rotY, y, time, wave, wind, out)
    return out
  }
  it('goes with it: not at its root, the more the higher and the stronger the wind', () => {
    const far = (l: { x: number; z: number }) => Math.hypot(l.x, l.z)
    expect(far(lean(0))).toBe(0)
    expect(far(lean(-1))).toBe(0)
    expect(far(lean(0.8))).toBeCloseTo(far(lean(0.4)) * 2)
    expect(far(lean(0.8, 0, 2))).toBeGreaterThan(far(lean(0.8)))
  })
  it('the way its flower is turned turns the sway with it, as in the shader: it bends the plant before it is placed', () => {
    const [a, b] = [lean(0.8), lean(0.8, Math.PI / 2)]
    expect(b.x).toBeCloseTo(a.z)
    expect(b.z).toBeCloseTo(-a.x)
  })
})
