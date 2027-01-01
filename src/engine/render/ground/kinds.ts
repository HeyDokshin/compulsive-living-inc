/**
 * The ground's shader knows snow, puddles, lamps, cliffs and shores; what of it a pixel does not need still costs it time
 * on a weak GPU (HEY-343). So there are cheaper kinds of the same shader, with what cannot be there taken out. The picture
 * is the same: a uniform that is 0 becomes a constant 0, and the compiler drops what hangs on it.
 *
 * By the weather: a level draws all that needs no more than it has (`draws`); of those that do, the first is the cheapest. By the land: `plain` is level, dry and off the banks.
 * Pure text and numbers: no three.js, tested in Vitest.
 */

/** Clear: neither snow nor ice, no wet ground, no lamp lit. Mild: water and lamps, but no snow. Snow: snow and ice, but dry and no lamp (a winter's day). Full: everything. */
export const Level = { Clear: 0, Mild: 1, Snow: 2, Full: 3 } as const
export type Level = (typeof Level)[keyof typeof Level]
export const LEVELS: readonly Level[] = [Level.Clear, Level.Mild, Level.Snow, Level.Full]

const SNOW = ['uSnow', 'uIce']
const WET = ['uWetness', 'uWetOpen', 'uWetShade', 'uRain']
const LAMPS = ['uLampCount', 'uLampGrid']
/** Which uniforms are 0 at each level. */
export const ZERO: readonly (readonly string[])[] = [[...SNOW, ...WET, ...LAMPS], SNOW, [...WET, ...LAMPS], []]
/** Does what is drawn at `level` have all that `need` has? */
export const draws = (level: Level, need: Level): boolean => level === need || level === Level.Full || need === Level.Clear

interface Weather {
  uSnow: { value: number }
  uIce: { value: number }
  uWetness: { value: number }
  uWetOpen: { value: number }
  uWetShade: { value: number }
  uRain: { value: number }
}
interface Lamps {
  uLampCount: { value: number }
  uLampGrid: { value: { w: number } }
}

/** The least that draws the ground as it is now. */
export function levelNow(w: Weather, lamps: Lamps): Level {
  const snow = w.uSnow.value > 0 || w.uIce.value > 0
  // (all of `uLampGrid` matters only where its `w` is not 0)
  const lit = lamps.uLampCount.value > 0 || lamps.uLampGrid.value.w > 0
  const mild = lit || w.uWetness.value > 0 || w.uWetOpen.value > 0 || w.uWetShade.value > 0 || w.uRain.value > 0
  if (snow) return mild ? Level.Full : Level.Snow
  return mild ? Level.Mild : Level.Clear
}

/** The shader with these uniforms known to be 0. */
export function withZeros(code: string, names: readonly string[]): string {
  for (const name of names) code = code.replace(new RegExp(`uniform (float|int|vec4) ${name};`, 'g'), `const $1 ${name} = $1(0);`)
  return code
}

/** The fragment shader for plain land: what is told of banks and water is 0 there, and its materials are seen from above alone. */
export const forPlain = (code: string): string =>
  '#define GROUND_PLAIN\n' + code.replace('varying vec2 vWet;', 'const vec2 vWet = vec2(0.0);').replace('varying float vBank;', 'const float vBank = 0.0;')

/**
 * The fragment shader for whole snow alone: it leaves out every spot where the ground shows, and has nothing of the ground in
 * it. Drawn before the whole shader, which then works only on what is left. Code costs a weak card time even where it is
 * never run, so an M1 draws a winter's day 3 to 7 ms faster in these two goes than in one (HEY-266).
 */
export const forSnowAlone = (code: string): string => '#define SNOW_ALONE\n' + code

/** From this on a slope shows its materials from the side too (`triW` in blend.ts: a share of over 0.04 by the sixth power). */
const STEEP = 0.04 ** (1 / 6)
/** Fewer plain triangles than this in a chunk are not worth a drawing of their own. */
const FEW = 256

export interface LandBuffers {
  index: Uint32Array
  normal: Float32Array
  wetness?: Float32Array
  bank?: Float32Array
}

/**
 * Sort a chunk's triangles, the plain ones first (in place). How many numbers of the index are theirs.
 * A corner is plain if it neither stands steep nor lies on a bank nor knows of water; between three such all is.
 */
export function plainFirst(land: LandBuffers): number {
  const { index, normal, wetness, bank } = land
  const plain = (i: number) =>
    !(bank && bank[i]! > 0) &&
    // (depth under water: below 0 it tells how high over it dry land lies, and the shader does not ask)
    !(wetness && (wetness[i * 2]! > 0 || wetness[i * 2 + 1]! > 0)) &&
    Math.max(Math.abs(normal[i * 3]!), Math.abs(normal[i * 3 + 2]!)) < normal[i * 3 + 1]! * STEEP
  const rest: number[] = []
  let at = 0
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!]
    if (plain(a) && plain(b) && plain(c)) {
      index[at++] = a
      index[at++] = b
      index[at++] = c
    } else rest.push(a, b, c)
  }
  index.set(rest, at)
  return at < FEW * 3 ? 0 : at
}
