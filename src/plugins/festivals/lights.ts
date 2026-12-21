/**
 * Where the evening's activities are (pure, tested in tests/plugins/festivals/festival-lights.test.ts): the places
 * lanterns stand at around the island, and where a snow light drifts to.
 */

export interface Cell {
  x: number
  z: number
}

/** A number in 0…1 for a cell and a seed, the same every time. */
function mix(x: number, z: number, seed: number): number {
  let h = (Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 2246822519)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/**
 * Up to `count` of the candidate cells, at least `apart` from each other: the same for the same
 * seed, in whatever order the candidates come; fewer when there is no room for more.
 */
export function lanternSpots(candidates: readonly Cell[], count: number, apart: number, seed: number): Cell[] {
  const order = [...candidates].sort((a, b) => mix(a.x, a.z, seed) - mix(b.x, b.z, seed) || a.x - b.x || a.z - b.z)
  const out: Cell[] = []
  for (const c of order) {
    if (out.length >= count) break
    if (out.every((o) => Math.hypot(o.x - c.x, o.z - c.z) >= apart)) out.push({ x: c.x, z: c.z })
  }
  return out
}

/** Where a snow light flies to: somewhere within `radius` of (cx, cz), at a height in `height` — written into `out`. */
export function snowSpot(
  out: { x: number; y: number; z: number },
  cx: number,
  cz: number,
  radius: number,
  height: readonly [number, number],
  rnd: () => number,
): void {
  const a = rnd() * Math.PI * 2
  // the square root spreads them evenly over the circle instead of crowding its middle
  const d = Math.sqrt(rnd()) * radius
  out.x = cx + Math.cos(a) * d
  out.z = cz + Math.sin(a) * d
  out.y = height[0] + rnd() * (height[1] - height[0])
}

/** Sizes of things set out are written per voxel of a model drawn this many blocks to a voxel. */
const SIXTEENTH = 1 / 16

/**
 * Blocks per voxel to draw a model at, from a `size` written for a model drawn 16 voxels to a block:
 * a model drawn finer (`modelScale` blocks per voxel) comes out as big as it was.
 */
export function perVoxel(size: number, modelScale: number | undefined): number {
  return size * ((modelScale ?? SIXTEENTH) / SIXTEENTH)
}
