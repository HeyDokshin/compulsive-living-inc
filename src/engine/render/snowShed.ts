/**
 * Snow knocked off things (a shaken tree, a bush walked through): a few spots, each the place a thing stands at.
 * A thing whose own place (not its every point) lies within the spot's radius is bare of snow till it gathers
 * again: the tree itself, not the roof or the crown beside it. No three.js; the shader reads the spots
 * (`uSnowShed` in surfaceWeather.ts: x, z, radius, the time it came off).
 */

/** How many spots are bare at once: one more takes the place of the oldest. */
export const SNOW_SHED_SPOTS = 8
/** The share of `seconds` a spot is quite bare for; over the rest the snow gathers again. */
export const SNOW_SHED_BARE = 0.7

export const createSnowShed = (): Float32Array => new Float32Array(SNOW_SHED_SPOTS * 4)

/**
 * Knock the snow off the things that stand within `radius` blocks of (x, z) at the time `now`; it lies again
 * `seconds` later. False if that place is bare already (nothing came down). `ago`: it came off that long ago.
 */
export function shedSnow(spots: Float32Array, x: number, z: number, radius: number, now: number, seconds: number, ago = 0): boolean {
  // (nothing stands within such a one, and the shader takes it for the end of them)
  if (!(radius > 0)) return false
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
  spots[to + 3] = now - ago
  return true
}

/** A bare place as it is saved: x, z, radius, and how many seconds ago the snow came off. */
export type BareSpot = [x: number, z: number, radius: number, ago: number]

/** The places still bare at `now`, to save: the clock they are kept by starts anew with every session. */
export function bareSpots(spots: Float32Array, now: number, seconds: number): BareSpot[] {
  const out: BareSpot[] = []
  for (let o = 0; o < spots.length; o += 4) {
    const ago = now - spots[o + 3]!
    if (spots[o + 2]! > 0 && ago >= 0 && ago < seconds) out.push([round(spots[o]!), round(spots[o + 1]!), round(spots[o + 2]!), Math.round(ago)])
  }
  return out
}
const round = (v: number) => Math.round(v * 100) / 100
