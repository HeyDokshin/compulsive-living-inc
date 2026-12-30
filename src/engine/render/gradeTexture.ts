import { LookupTexture } from 'postprocessing'
import { DataUtils, HalfFloatType } from 'three'
import { buildGradeLut, NEUTRAL_GRADE, type GradeSettings } from './gradeLut'

/**
 * The colour grade's table (`gradeLut.ts`) as the picture reads it: a 3D texture of half floats, `size` a side, that
 * changes nothing until it is filled. Half and not whole floats, which `LookupTexture` takes by itself: blending
 * between the entries of a 32-bit table is an extension (OES_texture_float_linear) that some phones do not have (an
 * iPhone 13), and there every read of it is black. Half floats are blended by every WebGL2 device, and tell apart
 * eight steps and more within one of the screen's.
 */
export function gradeTexture(size: number): LookupTexture {
  const texture = new LookupTexture(new Uint16Array(size ** 3 * 4), size)
  texture.type = HalfFloatType
  fillGradeTexture(texture, NEUTRAL_GRADE)
  return texture
}

/** Put a grade into the table. */
export function fillGradeTexture(texture: LookupTexture, s: GradeSettings): void {
  buildGradeLut(texture.image.width, s, texture.image.data as Uint16Array, DataUtils.toHalfFloat)
  texture.needsUpdate = true
}
