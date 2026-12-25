import { describe, expect, it } from 'vitest'
import { buildGradeLut, gradeColor, gradeKey, NEUTRAL_GRADE, type GradeSettings } from '../../../src/engine/render/gradeLut'

describe('grade LUT', () => {
  const out: [number, number, number] = [0, 0, 0]

  it('is the identity when neutral', () => {
    const lut = buildGradeLut(5, NEUTRAL_GRADE)
    expect(lut.length).toBe(5 ** 3 * 4)
    // red fastest, then green, then blue
    const at = (r: number, g: number, b: number) => [...lut.slice((r + g * 5 + b * 25) * 4, (r + g * 5 + b * 25) * 4 + 4)]
    expect(at(0, 0, 0)).toEqual([0, 0, 0, 1])
    expect(at(4, 0, 0)).toEqual([1, 0, 0, 1])
    expect(at(0, 2, 4)).toEqual([0, 0.5, 1, 1])
  })

  it('warms, desaturates, lifts and tints', () => {
    const g = (p: Partial<GradeSettings>) => gradeColor(0.5, 0.5, 0.5, { ...NEUTRAL_GRADE, ...p }, out).slice()
    const warm = g({ warmth: 1 })
    expect(warm[0]).toBeGreaterThan(warm[2]!)
    const grey = gradeColor(0.9, 0.2, 0.1, { ...NEUTRAL_GRADE, saturation: 0 }, out)
    expect(grey[0]).toBeCloseTo(grey[1]!, 5)
    expect(grey[1]).toBeCloseTo(grey[2]!, 5)
    const lifted = gradeColor(0, 0, 0, { ...NEUTRAL_GRADE, lift: 0.1, liftColor: [1, 0.5, 1] }, out).slice()
    expect(lifted).toEqual([0.1, 0.05, 0.1])
    // shadows to blue, highlights to orange
    const split = {
      ...NEUTRAL_GRADE,
      shadowTint: [0.3, 0.4, 0.8] as [number, number, number],
      shadowAmount: 0.5,
      highlightTint: [0.9, 0.6, 0.3] as [number, number, number],
      highlightAmount: 0.5,
    }
    const dark = gradeColor(0.1, 0.1, 0.1, split, out).slice()
    const light = gradeColor(0.9, 0.9, 0.9, split, out).slice()
    expect(dark[2]).toBeGreaterThan(dark[0]!)
    expect(light[0]).toBeGreaterThan(light[2]!)
    // black stays black: a tint laid there turns dark hair violet
    expect(gradeColor(0, 0, 0, split, out).slice()).toEqual([0, 0, 0])
    const hair = gradeColor(0.14, 0.07, 0.04, split, out)
    expect(hair[0]).toBeGreaterThan(hair[2])
  })

  it('stays within 0..1 and keys on every setting', () => {
    const wild = { ...NEUTRAL_GRADE, saturation: 2, contrast: 1.5, warmth: 1, lift: 0.2 }
    expect([...buildGradeLut(4, wild)].filter((v) => !(v >= 0 && v <= 1))).toEqual([])
    expect(gradeKey(wild)).not.toBe(gradeKey(NEUTRAL_GRADE))
    expect(gradeKey({ ...NEUTRAL_GRADE })).toBe(gradeKey(NEUTRAL_GRADE))
  })
})
