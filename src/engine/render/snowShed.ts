/**
 * Snow knocked off things (a shaken tree, a bush walked through): a few spots on the ground, each a circle the
 * things standing in it are bare of snow over, till it gathers again. No three.js; the shader reads the spots
 * (`uSnowShed` in surfaceWeather.ts: x, z, radius, the time it came off).
 */

/** How many spots are bare at once: one more takes the place of the oldest. */
export const SNOW_SHED_SPOTS = 8
/** The share of `seconds` a spot is quite bare for; over the rest the snow gathers again. */
export const SNOW_SHED_BARE = 0.7

export const createSnowShed = (): Float32Array => new Float32Array(SNOW_SHED_SPOTS * 4)

/**
 * Knock the snow off what stands within `radius` blocks of (x, z) at the time `now`; it lies again `seconds` later.
 * False if that place is bare already (nothing came down).
 */
export function shedSnow(spots: Float32Array, x: number, z: number, radius: number, now: number, seconds: number): boolean {
  let to = 0
  let oldest = Infinity
  for (let o = 0; o < spots.length; o += 4) {
    const r = spots[o + 2]!
    const age = now - spots[o + 3]!
    const live = r > 0 && age >= 0 && age < seconds
    if (live && age < seconds * SNOW_SHED_BARE && Math.hypot(spots[o]! - x, spots[o + 1]! - z) < Math.max(r, radius) * 0.5) return false
    // (a spot never used, or one the snow has come back to, before any that is still bare)
    const since = live ? spots[o + 3]! : -Infinity
    if (since < oldest) {
      oldest = since
      to = o
    }
  }
  spots[to] = x
  spots[to + 1] = z
  spots[to + 2] = radius
  spots[to + 3] = now
  return true
}
