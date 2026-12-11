/**
 * What the last hours of weather left on the ground (pure, tested in tests/weather-ground.test.ts):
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
}

/** Each 0…1. */
export interface Ground {
  wet: number
  snow: number
  frost: number
  /** How much of the lasting snow has thawed. */
  thawed: number
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))

/**
 * The ground after `hours` (oldest first); the last one is the hour now, `part` (0…1) of it gone.
 * Writes into `out`: nothing is made anew.
 */
export function groundAfter(hours: readonly HourSky[], part: number, r: GroundRules, out: Ground): Ground {
  out.wet = out.snow = out.frost = out.thawed = 0
  for (let i = 0; i < hours.length; i++) {
    const h = hours[i]!
    const dt = i === hours.length - 1 ? clamp(part) : 1
    // a drizzle wets the ground but doesn't flood it: each rain has its own full
    const full = clamp(h.rain)
    if (out.wet < full) out.wet = Math.min(full, out.wet + r.soak * h.rain * dt)
    else out.wet = Math.max(full, out.wet - (r.dry + r.dryInSun * clamp(h.sun)) * dt)
    out.snow = clamp(out.snow + (h.snow > 0 ? r.pile * h.snow : -r.melt - r.meltInRain * h.rain) * dt)
    const thawing = r.slush * h.rain + r.slushInMild * clamp(h.mild ?? 0)
    out.thawed = clamp(out.thawed + (h.snow > 0 ? -r.pile * h.snow : thawing > 0 ? thawing : -r.freeze) * dt)
    out.frost = clamp(out.frost + (h.frost > 0 ? r.rime * h.frost : -r.thaw) * dt)
  }
  return out
}
