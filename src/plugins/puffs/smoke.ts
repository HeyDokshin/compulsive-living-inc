/**
 * Smoke from chimneys: how much (the cold, and a little at mealtimes), how it rises (less in a strong wind, which
 * lays it over), and where a chimney is once its house is turned. Pure: no three.js.
 */

type Season = 'spring' | 'summer' | 'autumn' | 'winter'

export interface SmokeRule {
  /** From this °C a stove is lit, and from this it burns fully. */
  from: number
  full: number
  /** How much is burning by season, on the island's own weather (no thermometer). */
  seasons: Record<Season, number>
  /** Smoke at mealtimes whatever the weather: how much, at which hours, and how long each meal (hours either side). */
  cooking: number
  breakfast: number
  supper: number
  meal: number
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** 1 at hour `at`, falling to 0 `width` hours either side. */
const around = (h: number, at: number, width: number) => {
  const d = Math.abs(h - at) / width
  return d >= 1 ? 0 : 1 - d * d
}

/** How much smoke leaves a chimney (0…1): the stove by the cold, or by the season, and the kitchen at mealtimes. */
export function smokeAmount(temp: number | null, season: Season, hour: number, r: SmokeRule): number {
  const heat = temp !== null ? smooth(r.from, r.full, temp) : r.seasons[season]
  const meal = Math.max(around(hour, r.breakfast, r.meal), around(hour, r.supper, r.meal)) * r.cooking
  return Math.min(1, Math.max(0, heat, meal))
}

/** How fast smoke leaves the chimney upward (blocks/s): a strong wind (0…1) takes `bend` of it and lays it over. */
export function smokeRise(rise: number, wind: number, bend: number): number {
  return rise * (1 - bend * Math.min(1, Math.max(0, wind)))
}

/** A spot on a model (blocks from its foot) once the model is turned by `rotY`, as its view is drawn; into `out`. */
export function turnSpot(spot: { x: number; y: number; z: number }, rotY: number, out: { x: number; y: number; z: number }): void {
  const c = Math.cos(rotY)
  const s = Math.sin(rotY)
  out.x = c * spot.x + s * spot.z
  out.y = spot.y
  out.z = c * spot.z - s * spot.x
}
