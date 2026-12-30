/**
 * The colour grade of the HDR picture as a 3D lookup table: built on the CPU from a few settings
 * (warmth, saturation, contrast, lifted blacks, split toning), read with one texture fetch per pixel
 * after tone mapping. Input and output are display (sRGB-encoded) values 0..1.
 *
 * Pure: no three.js, tested in Vitest.
 */

export interface GradeSettings {
  /** 0 grey … 1 as is … 2 vivid. */
  saturation: number
  /** Around mid grey: 1 as is. */
  contrast: number
  /** -1 cool … 1 warm (a gentle white balance, not a filter). */
  warmth: number
  /** Raised blacks (0..0.2): pastel, airy shadows. */
  lift: number
  /** Colour of the lifted blacks. */
  liftColor: [number, number, number]
  /** Tint of the shadows and of the highlights (0..1 sRGB), and how strongly each is pulled to it (0..1). */
  shadowTint: [number, number, number]
  shadowAmount: number
  highlightTint: [number, number, number]
  highlightAmount: number
}

export const NEUTRAL_GRADE: GradeSettings = {
  saturation: 1,
  contrast: 1,
  warmth: 0,
  lift: 0,
  liftColor: [1, 1, 1],
  shadowTint: [0.5, 0.5, 0.5],
  shadowAmount: 0,
  highlightTint: [0.5, 0.5, 0.5],
  highlightAmount: 0,
}

/** The shadows' tint is whole from this luma on, and fades to none at black. */
const TINT_FROM = 0.28

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/** Grade one display colour (r, g, b 0..1) into `out`. */
export function gradeColor(r: number, g: number, b: number, s: GradeSettings, out: [number, number, number]): [number, number, number] {
  // white balance: warm lifts red, keeps green, takes some blue
  r *= 1 + s.warmth * 0.08
  g *= 1 + s.warmth * 0.02
  b *= 1 - s.warmth * 0.08
  // contrast around display mid grey
  r = (r - 0.5) * s.contrast + 0.5
  g = (g - 0.5) * s.contrast + 0.5
  b = (b - 0.5) * s.contrast + 0.5
  // saturation against luma
  let l = 0.2126 * r + 0.7152 * g + 0.0722 * b
  r = l + (r - l) * s.saturation
  g = l + (g - l) * s.saturation
  b = l + (b - l) * s.saturation
  // split toning: shadows lean to one colour, highlights to another (soft weights by luma)
  l = clamp01(0.2126 * r + 0.7152 * g + 0.0722 * b)
  // (black stays black: a tint added there would turn dark hair and bark violet)
  const lit = clamp01(l / TINT_FROM)
  const ws = (1 - l) * (1 - l) * lit * lit * (3 - 2 * lit) * s.shadowAmount
  const wh = l * l * s.highlightAmount
  r += (s.shadowTint[0] - 0.5) * ws + (s.highlightTint[0] - 0.5) * wh
  g += (s.shadowTint[1] - 0.5) * ws + (s.highlightTint[1] - 0.5) * wh
  b += (s.shadowTint[2] - 0.5) * ws + (s.highlightTint[2] - 0.5) * wh
  // lifted blacks
  out[0] = clamp01(s.lift * s.liftColor[0] + clamp01(r) * (1 - s.lift))
  out[1] = clamp01(s.lift * s.liftColor[1] + clamp01(g) * (1 - s.lift))
  out[2] = clamp01(s.lift * s.liftColor[2] + clamp01(b) * (1 - s.lift))
  return out
}

/**
 * Fill an RGBA table of `size`³ entries (red fastest, then green, then blue — the layout of
 * a 3D texture) with the graded colours. Pass `out` to reuse its memory, `encode` to write other than plain floats.
 */
export function buildGradeLut<T extends Float32Array | Uint16Array = Float32Array>(
  size: number,
  s: GradeSettings,
  out: T = new Float32Array(size ** 3 * 4) as T,
  encode: (v: number) => number = (v) => v,
): T {
  const step = 1 / (size - 1)
  const c: [number, number, number] = [0, 0, 0]
  const one = encode(1)
  let i = 0
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++) {
        gradeColor(r * step, g * step, b * step, s, c)
        out[i++] = encode(c[0])
        out[i++] = encode(c[1])
        out[i++] = encode(c[2])
        out[i++] = one
      }
  return out
}

/** A key that changes whenever the table would (to rebuild it only then). */
export function gradeKey(s: GradeSettings): string {
  return [s.saturation, s.contrast, s.warmth, s.lift, ...s.liftColor, ...s.shadowTint, s.shadowAmount, ...s.highlightTint, s.highlightAmount].join(',')
}
