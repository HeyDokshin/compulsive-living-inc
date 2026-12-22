import { describe, expect, it } from 'vitest'
import { moonlight, seaGlowTonight } from '../../../src/plugins/sky/moon'
import { moonFull } from '../../../src/engine/time/calendar'

const MOON = { dark: 0.55, bright: 1.2, ambient: 0.4 }

describe('moonlight', () => {
  it('a full moon lights the night more than a new one, never so dark that nothing shows', () => {
    const full = moonlight(1, 1, MOON)
    const fresh = moonlight(1, 0, MOON)
    expect(full.sun).toBeGreaterThan(fresh.sun)
    expect(fresh.sun).toBeCloseTo(0.55)
    // what lights the shapes all round keeps most of its light
    expect(fresh.ambient).toBeGreaterThan(0.75)
  })
  it('leaves the day alone', () => {
    expect(moonlight(13, 0, MOON)).toEqual({ sun: 1, ambient: 1 })
  })
  it('comes in with the dusk', () => {
    const dusk = moonlight(19, 0, MOON).sun
    expect(dusk).toBeGreaterThan(0.55)
    expect(dusk).toBeLessThan(1)
  })
})

describe('how full the moon is', () => {
  it('full about half a month after the new moon of 6 January 2000', () => {
    expect(moonFull(Date.UTC(2000, 0, 6, 18))).toBeLessThan(0.02)
    expect(moonFull(Date.UTC(2000, 0, 21, 5))).toBeGreaterThan(0.98)
  })
})

describe('the glowing sea', () => {
  const GLOW = { nights: 0.1, bright: 0.8 }
  it('comes on a few nights in ten, only in the dark', () => {
    expect(seaGlowTonight(0.05, 1, 0, GLOW)).toBeGreaterThan(0.5)
    expect(seaGlowTonight(0.5, 1, 0, GLOW)).toBe(0)
    expect(seaGlowTonight(0.05, 0, 0, GLOW)).toBe(0)
  })
  it('shows less under a full moon', () => {
    expect(seaGlowTonight(0.05, 1, 1, GLOW)).toBeLessThan(seaGlowTonight(0.05, 1, 0, GLOW))
    expect(seaGlowTonight(0.05, 1, 1, GLOW)).toBeGreaterThan(0)
  })
})
