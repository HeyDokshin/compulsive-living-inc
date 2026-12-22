import { describe, expect, it } from 'vitest'
import { Adaptation, blendGrade, exposureTarget, meanLogLuminance, stepExposure, type AdaptRule } from '../../../src/engine/render/exposure'
import { gradeColor, NEUTRAL_GRADE, type GradeSettings } from '../../../src/engine/render/gradeLut'

const rule: AdaptRule = { ref: 0, strength: 0.5, dark: -3, up: 0.8, down: 0.5, brighten: 0.5, darken: 1 }

describe('the eye getting used to the light', () => {
  it('leaves a plain sunny day as it is, brightens the shade and darkens the glare, within its limits', () => {
    expect(exposureTarget(0, rule)).toBe(0)
    expect(exposureTarget(-1, rule)).toBeCloseTo(0.5)
    expect(exposureTarget(1, rule)).toBeCloseTo(-0.5)
    expect(exposureTarget(5, rule)).toBe(-0.5)
  })

  it('keeps a night dark: below `dark` it adapts no further', () => {
    expect(exposureTarget(-3, rule)).toBeCloseTo(0.8)
    expect(exposureTarget(-9, rule)).toBe(exposureTarget(-3, rule))
    expect(exposureTarget(-9, { ...rule, up: 5 })).toBeCloseTo(1.5)
  })

  it('goes slowly toward the dark and faster toward the light, never past where it goes', () => {
    expect(stepExposure(0, 1, 0.5, rule)).toBeCloseTo(0.25)
    expect(stepExposure(0, -1, 0.5, rule)).toBeCloseTo(-0.5)
    expect(stepExposure(0.9, 1, 0.5, rule)).toBe(1)
    expect(stepExposure(-0.1, -0.2, 1, rule)).toBe(-0.2)
  })
})

describe('the frame’s brightness', () => {
  /** A probe picture: every pixel the same encoded value, but one. */
  const picture = (w: number, h: number, v: number, odd?: { x: number; y: number; v: number }) => {
    const px = new Uint8Array(w * h * 4)
    for (let i = 0; i < w * h; i++) px[i * 4] = v
    if (odd) px[(odd.y * w + odd.x) * 4] = odd.v
    return px
  }

  it('reads back as the log2 luminance it encodes', () => {
    expect(meanLogLuminance(picture(4, 4, 0), 4, 4, -8, 8, 0)).toBeCloseTo(-8)
    expect(meanLogLuminance(picture(4, 4, 255), 4, 4, -8, 8, 0)).toBeCloseTo(8)
    // red is coarse, green finer
    const fine = picture(1, 1, 128)
    fine[1] = 128
    expect(meanLogLuminance(fine, 1, 1, -8, 8, 0)).toBeCloseTo(-8 + ((128 + 128 / 255) / 255) * 16, 5)
  })

  it('counts the middle of the picture more than its edges', () => {
    const corner = picture(5, 5, 128, { x: 0, y: 0, v: 255 })
    const middle = picture(5, 5, 128, { x: 2, y: 2, v: 255 })
    expect(meanLogLuminance(middle, 5, 5, -8, 8, 0.8)).toBeGreaterThan(meanLogLuminance(corner, 5, 5, -8, 8, 0.8))
    expect(meanLogLuminance(middle, 5, 5, -8, 8, 0)).toBeCloseTo(meanLogLuminance(corner, 5, 5, -8, 8, 0))
  })
})

describe('the eye from place to place', () => {
  it('meets a new place at once, then follows it slowly', () => {
    const a = new Adaptation()
    a.setPlace('island', false)
    a.measured(-1, rule)
    expect(a.ev).toBeCloseTo(0.5)
    a.measured(0, rule)
    a.step(0.1, rule, 1)
    expect(a.ev).toBeCloseTo(0.4)
  })

  it('finds a place as it left it: no flash at the door', () => {
    const a = new Adaptation()
    a.setPlace('island', false)
    a.measured(-1, rule)
    a.setPlace('room', true)
    a.measured(1, rule)
    expect(a.ev).toBeCloseTo(-0.5)
    // back outside: as it was outside, before anything is measured
    a.setPlace('island', false)
    expect(a.ev).toBeCloseTo(0.5)
    a.setPlace('room', true)
    expect(a.ev).toBeCloseTo(-0.5)
  })

  it('blends into a room’s grade at its pace, and counts shade only out in the open', () => {
    const a = new Adaptation()
    a.setPlace('island', false)
    a.measured(-3, rule)
    expect(a.shaded(rule)).toBeCloseTo(1)
    a.setPlace('room', true)
    expect(a.shaded(rule)).toBe(0)
    expect(a.inside).toBe(0)
    a.step(0.5, rule, 1.2)
    expect(a.inside).toBeCloseTo(0.6)
    a.step(1, rule, 1.2)
    expect(a.inside).toBe(1)
    a.setPlace('island', false)
    a.step(0.25, rule, 2)
    expect(a.inside).toBeCloseTo(0.5)
  })
})

describe('the grade’s profiles', () => {
  const indoor = { saturation: 0.9, contrast: 0.95, warmth: 0.2, lift: 0.02 }
  const shade = { saturation: 0.94, contrast: 1, warmth: -0.1, lift: 0.01 }
  const base: GradeSettings = { ...NEUTRAL_GRADE, saturation: 1.02, warmth: 0.25 }
  const out = { ...NEUTRAL_GRADE }

  it('is the base grade where no profile weighs, and the profile where it fully does', () => {
    expect(blendGrade(base, indoor, 0, shade, 0, out)).toMatchObject({ saturation: 1.02, contrast: 1, warmth: 0.25, lift: 0 })
    const room = blendGrade(base, indoor, 1, shade, 0, { ...NEUTRAL_GRADE })
    expect(room.saturation).toBeCloseTo(1.02 * 0.9)
    expect(room.warmth).toBeCloseTo(0.45)
    const half = blendGrade(base, indoor, 0.5, shade, 0, { ...NEUTRAL_GRADE })
    expect(half.saturation).toBeCloseTo(1.02 * 0.95)
  })

  it('keeps a skin tone close to itself in any of them', () => {
    const skin: [number, number, number] = [0.86, 0.64, 0.52]
    const was = gradeColor(...skin, base, [0, 0, 0])
    for (const [inside, shaded] of [
      [1, 0],
      [0, 1],
      [0.5, 0.5],
    ]) {
      const now = gradeColor(...skin, blendGrade(base, indoor, inside!, shade, shaded!, { ...NEUTRAL_GRADE }), [0, 0, 0])
      for (let c = 0; c < 3; c++) expect(Math.abs(now[c]! - was[c]!)).toBeLessThan(0.06)
    }
  })
})
