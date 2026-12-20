/**
 * Where crowns keep the rain off the ground and the sun off the damp: one byte per island column
 * (x + z · sizeX, 0 = open … 255 = right under a crown), drawn by the ground (`render.setShelter`).
 * Pure, tested in tests/weather-shelter.test.ts.
 */

/** A crown at world (x, z) reaching `reach` blocks from its trunk: full under the trunk, fading outwards; the deeper shelter stays. */
export function stampCrown(data: Uint8Array, sizeX: number, sizeZ: number, x: number, z: number, reach: number): void {
  const x0 = Math.max(0, Math.floor(x - reach))
  const x1 = Math.min(sizeX - 1, Math.floor(x + reach))
  const z0 = Math.max(0, Math.floor(z - reach))
  const z1 = Math.min(sizeZ - 1, Math.floor(z + reach))
  for (let cz = z0; cz <= z1; cz++) {
    for (let cx = x0; cx <= x1; cx++) {
      const far = Math.hypot(cx + 0.5 - x, cz + 0.5 - z) / reach
      const v = Math.round(255 * Math.max(0, 1 - far * far))
      const i = cx + cz * sizeX
      if (v > data[i]!) data[i] = v
    }
  }
}
