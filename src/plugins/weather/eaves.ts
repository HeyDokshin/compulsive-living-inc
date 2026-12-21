/**
 * Where a roof sheds its water: fixed points round a building, just off its walls, the same every time
 * (a drop falls into its own spot). Pure, tested in tests/plugins/weather/weather-eaves.test.ts.
 */

/**
 * The drip points of a building whose footprint starts at cell (x0, z0) and is w × d cells: about `step`
 * blocks apart along each wall, `over` blocks out from it. Appends x, z pairs to `out`.
 */
export function eavePoints(x0: number, z0: number, w: number, d: number, step: number, over: number, out: number[]): void {
  const along = (len: number, put: (t: number) => void) => {
    const n = Math.max(1, Math.round(len / Math.max(0.2, step)))
    for (let i = 0; i < n; i++) put(((i + 0.5) / n) * len)
  }
  along(w, (t) => out.push(x0 + t, z0 - over, x0 + t, z0 + d + over))
  along(d, (t) => out.push(x0 - over, z0 + t, x0 + w + over, z0 + t))
}

/** Seconds a drop falls `height` blocks under gravity `g` (blocks a second squared). */
export function fallTime(height: number, g: number): number {
  return height > 0 && g > 0 ? Math.sqrt((2 * height) / g) : 0
}
