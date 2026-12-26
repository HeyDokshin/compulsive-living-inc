/** Where water falls: the cells at the feet of the falls near a place, for their spray. Pure. */

/** x, z, the height the water lies at there, the height it falls from, and the way it comes (x, z). */
export const FOOT = 6

const WAYS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

/** The feet within `reach` cells of (x, z) into `out` (`FOOT` numbers each, as many as there is room for); how many. `surface`: how high the water lies in a cell (null: none). */
export function feetOfFalls(surface: (x: number, z: number) => number | null, x: number, z: number, reach: number, drop: number, out: Float32Array): number {
  let n = 0
  const [cx, cz] = [Math.floor(x), Math.floor(z)]
  for (let j = cz - reach; j <= cz + reach; j++)
    for (let i = cx - reach; i <= cx + reach; i++) {
      const low = surface(i, j)
      if (low === null) continue
      for (const [dx, dz] of WAYS) {
        const high = surface(i + dx, j + dz)
        if (high === null || high - low < drop) continue
        if ((n + 1) * FOOT > out.length) return n
        out[n * FOOT] = i
        out[n * FOOT + 1] = j
        out[n * FOOT + 2] = low
        out[n * FOOT + 3] = high
        out[n * FOOT + 4] = -dx
        out[n * FOOT + 5] = -dz
        n++
        break
      }
    }
  return n
}
