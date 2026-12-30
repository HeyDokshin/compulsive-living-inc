/**
 * The colour grade's table must be one every WebGL2 device can blend between: 32-bit floats need
 * OES_texture_float_linear, which an iPhone 13 does not have — there the whole picture came out black.
 */
import { DataUtils, HalfFloatType, LinearFilter } from 'three'
import { expect, it } from 'vitest'
import { buildGradeLut, NEUTRAL_GRADE } from '../../../src/engine/render/gradeLut'
import { fillGradeTexture, gradeTexture } from '../../../src/engine/render/gradeTexture'

it('is a table any WebGL2 device can blend between', () => {
  const t = gradeTexture(8)
  expect(t.type).toBe(HalfFloatType)
  expect(t.image.data).toBeInstanceOf(Uint16Array)
  expect([t.minFilter, t.magFilter]).toEqual([LinearFilter, LinearFilter])
  expect([t.image.width, t.image.height, t.image.depth]).toEqual([8, 8, 8])
})

it('holds the grade, far finer than a screen can show', () => {
  const s = { ...NEUTRAL_GRADE, saturation: 1.2, contrast: 1.1, warmth: 0.5, lift: 0.05 }
  const t = gradeTexture(8)
  const before = t.version
  fillGradeTexture(t, s)
  const want = buildGradeLut(8, s)
  const off = [...(t.image.data as Uint16Array)].map((h, i) => Math.abs(DataUtils.fromHalfFloat(h) - want[i]!))
  expect(Math.max(...off)).toBeLessThan(1 / 1024)
  // (and is sent to the GPU)
  expect(t.version).toBeGreaterThan(before)
})

it('changes nothing until it is filled: a table of zeros would be a black picture', () => {
  const t = gradeTexture(4)
  const want = buildGradeLut(4, NEUTRAL_GRADE)
  expect([...(t.image.data as Uint16Array)].every((h, i) => Math.abs(DataUtils.fromHalfFloat(h) - want[i]!) < 1 / 1024)).toBe(true)
})
