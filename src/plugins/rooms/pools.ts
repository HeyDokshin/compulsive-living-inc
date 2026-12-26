/**
 * Pools of lamplight painted on a room's floor and tops, where no lamp of the scene reaches (pure, tested in
 * tests/plugins/rooms/dressing.test.ts). Each pool is a disc seen from above, cut to the surfaces it falls on, all in one mesh.
 */

/** From the room's corner: x, z, radius (blocks), how bright (1 = the config's strength). */
export type Pool = readonly [number, number, number, number]

/** What light falls on: x0, z0, x1, z1 from the room's corner, height above the floor. */
export type LitTop = readonly [number, number, number, number, number]

/** Above its surface by this much: clear of the rugs, under what stands there. */
const LIFT = 0.03

export interface PoolMesh {
  position: Float32Array
  /** Where in the round picture of a pool each corner lies (0…1). */
  uv: Float32Array
  /** The pool's brightness, as a grey per corner. */
  color: Float32Array
  index: number[]
}

export function layPools(pools: readonly Pool[], tops: readonly LitTop[]): PoolMesh {
  const position: number[] = []
  const uv: number[] = []
  const color: number[] = []
  const index: number[] = []
  for (const [x, z, r, k] of pools)
    for (const [x0, z0, x1, z1, y] of tops) {
      const ax = Math.max(x0, x - r)
      const bx = Math.min(x1, x + r)
      const az = Math.max(z0, z - r)
      const bz = Math.min(z1, z + r)
      if (ax >= bx || az >= bz) continue
      const at = position.length / 3
      for (const [px, pz] of [
        [ax, az],
        [ax, bz],
        [bx, bz],
        [bx, az],
      ] as const) {
        position.push(px, y + LIFT, pz)
        uv.push((px - x) / (2 * r) + 0.5, (pz - z) / (2 * r) + 0.5)
        color.push(k, k, k)
      }
      index.push(at, at + 1, at + 2, at, at + 2, at + 3)
    }
  return { position: new Float32Array(position), uv: new Float32Array(uv), color: new Float32Array(color), index }
}

/** How much the painted light shows at an hour: none by day, all of it once it is dark. */
export function eveningAt(hour: number, from: number, full: number): number {
  const h = hour < 12 ? 24 - hour : hour
  return Math.min(1, Math.max(0, (h - from) / Math.max(0.01, full - from)))
}
