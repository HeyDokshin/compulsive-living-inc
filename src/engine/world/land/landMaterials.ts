/** Which materials the ground is made of at a point, for organic borders between them. */
import { valueNoise } from '../mesher/mesher'
import type { LandGrid } from './landGrid'
import { PAVING_EDGE, VOTE, type LandInput } from './landParams'

/** As many materials as a point keeps. */
export const MIX = 4

/** The materials at a point, the strongest first, and the share of each (together 1). */
export interface MaterialMix {
  n: number
  ids: Int32Array
  shares: Float32Array
}

/** Once per chunk: `mixAt` writes the materials at a point of a layer into `mix` (nothing is allocated per point). */
export function landMaterials(grid: LandGrid, input: LandInput) {
  const { sx, sz, pad, land: p } = input
  const { PX, LAYER, at, solid } = grid
  const warp = p.edgeWarp ?? 0
  const laid = input.table.laid?.some((v) => v > 0) ? input.table.laid : undefined
  const ws = p.edgeScale ?? 0.4
  const ox = input.origin?.[0] ?? 0
  const oz = input.origin?.[1] ?? 0
  const warpAt = (x: number, z: number, axis: number) =>
    (valueNoise(x * ws, z * ws, 71 + axis) - 0.5) * 1.4 + (valueNoise(x * ws * 2.9 + 5.3, z * ws * 2.9 - 1.7, 83 + axis) - 0.5) * 0.6
  const candB = new Int32Array(34)
  const candW = new Float32Array(34)
  const mix: MaterialMix = { n: 0, ids: new Int32Array(MIX), shares: new Float32Array(MIX) }
  // per cell of the layer looked at: the one block all around it is made of, 0 — several, −1 — not asked yet
  const only = new Int32Array(LAYER)
  let onlyY = -2
  const onlyAt = (x: number, y: number, z: number): number => {
    if (onlyY !== y) (only.fill(-1), (onlyY = y))
    const i = x + pad + (z + pad) * PX
    if (only[i] !== -1) return only[i]!
    let b = 0
    for (let dz = -VOTE - 1; dz <= VOTE + 1; dz++)
      for (let dx = -VOTE - 1; dx <= VOTE + 1; dx++) {
        const cx = x + dx
        const cz = z + dz
        if (cx < -pad || cz < -pad || cx >= sx + pad || cz >= sz + pad || !solid(cx, y, cz)) continue
        const o = at(cx, y, cz)
        if (b && b !== o) return (only[i] = 0)
        b = o
      }
    return (only[i] = b)
  }
  let n = 0
  const vote = (b: number, w: number): void => {
    let i = 0
    while (i < n && candB[i] !== b) i++
    if (i === n) ((candB[n] = b), (candW[n++] = 0))
    candW[i] = candW[i]! + w
  }
  /**
   * The blocks around vote with a soft kernel of their distance, so a staircase of cells reads as a curve, and each
   * material's vote wavers with its own noise, so the curve wanders. `any`: what is laid votes too.
   */
  const wander = (px: number, y: number, pz: number, any: boolean): number => {
    const wx = ox + px
    const wz = oz + pz
    const qx = px + (warp ? warpAt(wx, wz, 0) * warp : 0)
    const qz = pz + (warp ? warpAt(wx, wz, 1) * warp : 0)
    const bx = Math.floor(qx)
    const bz = Math.floor(qz)
    n = 0
    for (let dz = -VOTE; dz <= VOTE; dz++)
      for (let dx = -VOTE; dx <= VOTE; dx++) {
        const x = bx + dx
        const z = bz + dz
        if (x < -pad || z < -pad || x >= sx + pad || z >= sz + pad || !solid(x, y, z)) continue
        const b = at(x, y, z)
        if (!any && laid![b]! > 0) continue
        const ex = Math.max(x - qx, 0, qx - (x + 1))
        const ez = Math.max(z - qz, 0, qz - (z + 1))
        const d = Math.sqrt(ex * ex + ez * ez)
        if (d < VOTE) vote(b, (1 - d / VOTE) ** 2)
      }
    let sum = 0
    for (let i = 0; i < n; i++) {
      if (n > 1) candW[i] = candW[i]! * (1 + (valueNoise(wx * ws * 2.3, wz * ws * 2.3, 97 + candB[i]!) - 0.5) * 1.2)
      sum += candW[i]!
    }
    return sum
  }
  /** How much of a point is of one of two sides, by how far it lies from cells of each (0 — in one). */
  const share = (own: number, other: number): number => Math.min(1, Math.max(0, 0.5 + (own > 0 ? -own : other) * PAVING_EDGE))
  /**
   * What is laid keeps to its cells: its share is how far the point lies in or out of them, along their edges. Whatever
   * lies loose there has what is left of `sum`, its own votes. Is anything laid near?
   */
  const pave = (px: number, y: number, pz: number, sum: number): boolean => {
    const bx = Math.floor(px)
    const bz = Math.floor(pz)
    const loose = n
    let toLaid = 2
    let toLoose = 2
    // (the distance to each kind laid, where its votes will be)
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = bx + dx
        const z = bz + dz
        if (x < -pad || z < -pad || x >= sx + pad || z >= sz + pad || !solid(x, y, z)) continue
        const b = at(x, y, z)
        const d = Math.hypot(Math.max(x - px, 0, px - (x + 1)), Math.max(z - pz, 0, pz - (z + 1)))
        if (!(laid![b]! > 0)) {
          toLoose = Math.min(toLoose, d)
          continue
        }
        toLaid = Math.min(toLaid, d)
        let i = loose
        while (i < n && candB[i] !== b) i++
        if (i === n) ((candB[n] = b), (candW[n++] = 2))
        candW[i] = Math.min(candW[i]!, d)
      }
    if (n === loose) return false
    const rest = sum > 0 ? share(toLoose, toLaid) / sum : 0
    for (let i = 0; i < loose; i++) candW[i] = candW[i]! * rest
    // each kind against the nearest cell of anything else
    let near = 2
    let second = 2
    for (let i = loose; i < n; i++)
      if (candW[i]! < near) ((second = near), (near = candW[i]!))
      else second = Math.min(second, candW[i]!)
    for (let i = loose; i < n; i++) candW[i] = share(candW[i]!, Math.min(toLoose, candW[i] === near ? second : near))
    return true
  }
  /**
   * The ground's materials at a point of a layer. On a bank (`bank`) what is laid on top does not hang down: the loose
   * ground round it does.
   */
  const mixAt = (px: number, y: number, pz: number, bank = false): void => {
    const one = onlyAt(Math.floor(px), y, Math.floor(pz))
    if (one > 0) {
      mix.n = 1
      mix.ids[0] = one
      mix.shares[0] = 1
      return
    }
    const sum = wander(px, y, pz, !laid)
    if (laid) {
      if (bank) {
        if (!(sum > 0)) wander(px, y, pz, true)
      } else if (!pave(px, y, pz, sum) && !(sum > 0)) wander(px, y, pz, true)
    }
    // the strongest go out, in order
    mix.n = 0
    let kept = 0
    while (mix.n < MIX) {
      let best = -1
      let most = 1e-4
      for (let i = 0; i < n; i++) if (candW[i]! > most) ((most = candW[i]!), (best = i))
      if (best < 0) break
      mix.ids[mix.n] = candB[best]!
      mix.shares[mix.n++] = most
      kept += most
      candW[best] = 0
    }
    for (let i = 0; i < mix.n; i++) mix.shares[i] = mix.shares[i]! / kept
  }
  return { mix, mixAt }
}
