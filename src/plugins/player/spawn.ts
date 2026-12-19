import { ringSearch } from '@sdk'

/**
 * Is one seen whole in a cell? The camera looks from +x +z (as a new island is first seen): land higher than the cell on
 * that side hides who stands behind it, and so does what stands there (`height` counts it in). `view`: how far towards the
 * camera the land may not rise (cells).
 */
export function inView(x: number, z: number, height: (x: number, z: number) => number, view: number): boolean {
  const y = height(x, z)
  for (let d = 1; d <= view; d++)
    for (const [cx, cz] of [
      [x + d, z + d],
      [x + d, z + d - 1],
      [x + d - 1, z + d],
    ] as const)
      if (height(cx, cz) > y) return false
  return true
}

/** The nearest cell to the middle where one fits and is seen; where there is none, the nearest one fits in. */
export function spawnCell(
  mid: { x: number; z: number },
  reach: number,
  fits: (x: number, z: number) => boolean,
  height: (x: number, z: number) => number,
  view: number,
): { x: number; z: number } | null {
  const x = Math.floor(mid.x)
  const z = Math.floor(mid.z)
  return ringSearch(x, z, 0, reach, (cx, cz) => fits(cx, cz) && inView(cx, cz, height, view)) ?? ringSearch(x, z, 0, reach, fits)
}
