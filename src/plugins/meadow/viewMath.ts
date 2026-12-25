/** The sums of the meadow's view, apart from three.js: which walkers press the grass, what the snow leaves, how much turf (tested in tests/plugins/meadow/view-math.test.ts). */

/**
 * The walkers nearest to the focus, at most `dist.length` of them, nearest first: [x, z, radius, strength] each
 * (the rest of `push` is zero). A small insertion into fixed lists: no allocation. `dist` is scratch of that count.
 */
export function nearestWalkers(
  push: Float32Array,
  dist: Float64Array,
  walkers: Iterable<{ transform: { x: number; z: number } }>,
  focusX: number,
  focusZ: number,
  radius: number,
  strength: number,
): void {
  const most = dist.length
  push.fill(0)
  let n = 0
  for (const e of walkers) {
    const t = e.transform
    const d = (t.x - focusX) ** 2 + (t.z - focusZ) ** 2
    let at = n
    if (n < most) n++
    else if (d >= dist[most - 1]!) continue
    else at = most - 1
    while (at > 0 && dist[at - 1]! > d) {
      dist[at] = dist[at - 1]!
      push.copyWithin(at * 4, (at - 1) * 4, at * 4)
      at--
    }
    dist[at] = d
    push[at * 4] = t.x
    push[at * 4 + 1] = t.z
    push[at * 4 + 2] = radius
    push[at * 4 + 3] = strength
  }
}

/** Blades of turf per cell for that much vegetation: none up to `from`, all of them from `full`; `grass` times as many (the quality level's grass). */
export function turfBladesFor(density: number, turf: { blades: number; from: number; full: number }, grass = 1): number {
  return Math.round(turf.blades * grass * Math.min(1, Math.max(0, (density - turf.from) / Math.max(0.01, turf.full - turf.from))))
}

/** How tall the grass stands at this zoom (0…1): sunk into the ground below `fadeOut` pixels per block, full above `fadeIn`. */
export function zoomGrowth(pixelsPerBlock: number, fadeOut: number, fadeIn: number): number {
  return fadeIn > fadeOut ? Math.min(1, Math.max(0, (pixelsPerBlock - fadeOut) / (fadeIn - fadeOut))) : 1
}

/**
 * How far round the focus the fine grass stands (blocks) at this zoom: all of `distance` a third above `pixels` a block,
 * drawing in to nothing at it. Where fewer plants are drawn (`density` under 1: a lower quality) it is that much smaller, under `least` none.
 */
export function closeRadius(pixelsPerBlock: number, density: number, c: { distance: number; pixels: number; least: number }): number {
  if (density < c.least) return 0
  return c.distance * Math.min(1, density) * Math.min(1, Math.max(0, (pixelsPerBlock / Math.max(1, c.pixels) - 1) * 3))
}
