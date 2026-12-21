/**
 * What the last hours of weather left on the ground (pure, tested in tests/plugins/weather/weather-ground.test.ts):
 * how wet it is, how much fresh snow lies, how much rime. Worked out from the hours themselves, never
 * saved: a reload or a jump to another date gives the same ground for the same hour.
 */

/** One hour of weather: how hard it rains and snows (0 = not), how much rime forms, how sunny it is (0…1). */
export interface HourSky {
  rain: number
  snow: number
  frost: number
  sun: number
  /** How mild it is (0 = freezing … 1 = warm), when known. */
  mild?: number
}

export interface GroundRules {
  /** Wetter by this much per hour of plain rain; a lighter rain also stops at a drier ground. */
  soak: number
  /** Drier per hour without rain, and this much more in full sun. */
  dry: number
  dryInSun: number
  /** Fresh snow per hour of plain snow; gone per hour without it, and per hour of plain rain. */
  pile: number
  melt: number
  meltInRain: number
  /** Rime grows per hour of rimy weather, and thaws per hour after it. */
  rime: number
  thaw: number
  /** The lasting snow thaws this much per hour of plain rain and of mild air; freezes over again per hour of neither. */
  slush: number
  slushInMild: number
  freeze: number
  /** How many times faster open sand dries than ordinary ground, and (below 1) how much slower what is sheltered. */
  dryOpen: number
  dryShade: number
}

/** Each 0…1. */
export interface Ground {
  wet: number
  snow: number
  frost: number
  /** How much of the lasting snow has thawed. */
  thawed: number
  /** How wet sand that drinks the rain still is, and the ground under crowns and by walls. */
  wetOpen: number
  wetShade: number
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))

/** Wetness after `dt` of an hour whose rain fills the ground to `full`, drying by `dry` an hour. */
const soaked = (wet: number, full: number, soak: number, dry: number, dt: number) =>
  wet < full ? Math.min(full, wet + soak * dt) : Math.max(full, wet - dry * dt)

/**
 * The ground after `hours` (oldest first); the last one is the hour now, `part` (0…1) of it gone.
 * Writes into `out`: nothing is made anew.
 */
export function groundAfter(hours: readonly HourSky[], part: number, r: GroundRules, out: Ground): Ground {
  out.wet = out.snow = out.frost = out.thawed = out.wetOpen = out.wetShade = 0
  for (let i = 0; i < hours.length; i++) {
    const h = hours[i]!
    const dt = i === hours.length - 1 ? clamp(part) : 1
    // a drizzle wets the ground but doesn't flood it: each rain has its own full
    const full = clamp(h.rain)
    const soak = r.soak * h.rain
    const dry = r.dry + r.dryInSun * clamp(h.sun)
    out.wet = soaked(out.wet, full, soak, dry, dt)
    out.wetOpen = soaked(out.wetOpen, full, soak, dry * r.dryOpen, dt)
    out.wetShade = soaked(out.wetShade, full, soak, dry * r.dryShade, dt)
    out.snow = clamp(out.snow + (h.snow > 0 ? r.pile * h.snow : -r.melt - r.meltInRain * h.rain) * dt)
    const thawing = r.slush * h.rain + r.slushInMild * clamp(h.mild ?? 0)
    out.thawed = clamp(out.thawed + (h.snow > 0 ? -r.pile * h.snow : thawing > 0 ? thawing : -r.freeze) * dt)
    out.frost = clamp(out.frost + (h.frost > 0 ? r.rime * h.frost : -r.thaw) * dt)
  }
  return out
}
