import { describe, expect, it } from 'vitest'
import { clothShare, fuzz, glazeShare, highlight, SHEEN_GLSL } from '../src/engine/render/sheen'

const CLOTH = 0
const WOOD = 0.4
const GLAZE = 0.9
/** The sun square on, the eye a little off the mirror direction: n·h. */
const ON = 0.997
const NEAR = 0.975
const OFF = 0.9

describe('how a thing answers the light', () => {
  it('glaze: a bright highlight with a clean edge', () => {
    expect(highlight(GLAZE, ON, 1)).toBeGreaterThan(0.8)
    expect(highlight(GLAZE, NEAR, 1)).toBeLessThan(0.25 * highlight(GLAZE, ON, 1))
  })

  it('wood: a soft one, wide and weak', () => {
    const peak = highlight(WOOD, ON, 1)
    expect(peak).toBeGreaterThan(0.05)
    expect(peak).toBeLessThan(0.5)
    expect(highlight(WOOD, NEAR, 1)).toBeGreaterThan(0.4 * peak)
    expect(highlight(WOOD, OFF, 1)).toBeLessThan(peak)
  })

  it('cloth: none at all, but a wide nap towards the edges', () => {
    expect(highlight(CLOTH, ON, 1)).toBe(0)
    expect(fuzz(CLOTH, 0.2, 1)).toBeGreaterThan(2 * fuzz(WOOD, 0.2, 1))
    // (it faces the eye: no nap)
    expect(fuzz(CLOTH, 1, 1)).toBe(0)
  })

  it('nothing shines on the side turned from the sun', () => {
    for (const g of [CLOTH, WOOD, GLAZE]) expect(highlight(g, ON, -0.3)).toBe(0)
  })

  it('what was neither marked cloth nor glaze stays as it was', () => {
    // the defaults of unmarked parts (0.08, 0.12) and leather, wood, rubber
    for (const g of [0.08, 0.12, 0.36, 0.55]) {
      expect(clothShare(g)).toBe(0)
      expect(glazeShare(g)).toBe(0)
    }
  })

  it('the shader has the same numbers', () => {
    expect(SHEEN_GLSL).toContain('float sheenHighlight(float gloss, float ndh, float ndl)')
    expect(SHEEN_GLSL).not.toMatch(/[^.\d]\d+[,)]/) // no bare ints where floats are meant
  })
})
