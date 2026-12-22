/**
 * Where the wind piles fallen leaves: against what stands in their way — a rock, a wall, a trunk, the foot of a step
 * up — on the side the wind comes from, thickest right against it. Pure: no three.js.
 */

export interface DriftRules {
  /** How far (cells) from an obstacle leaves still gather. */
  reach: number
  /** Passes of softening at the edges of a pile (0: hard edges). */
  spread: number
}

let scratch = new Uint8Array(0)

/**
 * Write into `out` (a byte a column, x + z · sizeX) how thick the leaves lie there (0 … 255). `blocked(x, z)`: something
 * stands in the cell; `height(x, z)`: the ground's top; `wind`: where the wind blows to (x, z; unit).
 */
export function driftMap(
  out: Uint8Array,
  sizeX: number,
  sizeZ: number,
  blocked: (x: number, z: number) => boolean,
  height: (x: number, z: number) => number,
  wind: readonly [number, number],
  rules: DriftRules,
): void {
  out.fill(0)
  const reach = Math.max(1, Math.round(rules.reach))
  const inside = (x: number, z: number) => x >= 0 && z >= 0 && x < sizeX && z < sizeZ
  // from each thing in the way, back up the wind: the leaves stop against it in a band three cells wide
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const ux = Math.floor(x + 0.5 - wind[0])
      const uz = Math.floor(z + 0.5 - wind[1])
      if (!inside(ux, uz) || blocked(ux, uz)) continue
      const base = height(ux, uz)
      // something standing here, or the foot of a step up
      if (!blocked(x, z) && height(x, z) < base + 1) continue
      for (let k = 1; k <= reach; k++) {
        const cx = x + 0.5 - wind[0] * k
        const cz = z + 0.5 - wind[1] * k
        const mx = Math.floor(cx)
        const mz = Math.floor(cz)
        if (!inside(mx, mz) || blocked(mx, mz) || height(mx, mz) !== base) break
        const v = 1 - (k - 1) / reach
        for (let w = -1; w <= 1; w++) {
          const px = Math.floor(cx - wind[1] * w)
          const pz = Math.floor(cz + wind[0] * w)
          if (!inside(px, pz) || blocked(px, pz) || height(px, pz) !== base) continue
          const i = px + pz * sizeX
          out[i] = Math.max(out[i]!, Math.round(255 * v * (w === 0 ? 1 : 0.6)))
        }
      }
    }
  for (let pass = 0; pass < rules.spread; pass++) soften(out, sizeX, sizeZ, blocked)
}

/** One pass of softening: a small blur (centre 4, sides 2, corners 1) that widens a pile's edges but keeps its middle; what is blocked stays empty. */
function soften(out: Uint8Array, sizeX: number, sizeZ: number, blocked: (x: number, z: number) => boolean): void {
  if (scratch.length < out.length) scratch = new Uint8Array(out.length)
  scratch.set(out)
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      let sum = 0
      let weight = 0
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          const nz = z + dz
          if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
          const w = (dx === 0 ? 2 : 1) * (dz === 0 ? 2 : 1)
          sum += scratch[nx + nz * sizeX]! * w
          weight += w
        }
      out[x + z * sizeX] = blocked(x, z) ? 0 : Math.max(scratch[x + z * sizeX]!, Math.round(sum / weight))
    }
}
