/**
 * Drops that keep falling from the crowns after the rain (pure, tested in tests/plugins/weather/weather-drip.test.ts).
 */

/** Rain (0…) from which the crowns' own drops are lost in it. */
const LOST_IN_RAIN = 0.2

/**
 * Drops a second from one tree: `perTree` while the sheltered ground is soaked (`wetShade` 0…1), fewer as
 * it dries, none while it rains hard enough to hide them, none in a room (`out` = 0), fewer the more
 * fresh `snow` (0…1) lies: what falls then is not water.
 */
export function dripRate(wetShade: number, rain: number, out: number, perTree: number, snow = 0): number {
  return Math.max(0, perTree * wetShade * (1 - Math.min(1, rain / LOST_IN_RAIN)) * out * (1 - Math.min(1, Math.max(0, snow))))
}

/**
 * Drops a second from one drip point of a roof: `perPoint` in a plain rain (no more in a downpour) and on
 * after it by how wet the shelter still is; none in a room, fewer the more fresh snow lies.
 */
export function eaveRate(wetShade: number, rain: number, out: number, perPoint: number, snow: number): number {
  return Math.max(0, perPoint * Math.max(Math.min(1, rain), wetShade) * out * (1 - Math.min(1, Math.max(0, snow))))
}
