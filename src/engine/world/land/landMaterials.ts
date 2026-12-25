/** Which materials the ground is made of at a point, for organic borders between them. */
import { valueNoise } from '../mesher/mesher'
import type { LandGrid } from './landGrid'
import { NEAT, PAVING_EDGE, VOTE, type LandInput } from './landParams'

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
  const share = (own: number, other: number): number => Math.min(1, Math.max(0, 0.5 + (other - own) * PAVING_EDGE))
  /** What of `whole` each of the neatly (or the loosely) laid has, by how far its cells are and the nearest of another. */
  const divide = (from: number, neat: boolean, whole: number): void => {
    let near = 1
    let second = 1
    let nearest = -1
    for (let i = from; i < n; i++) {
      if (laid![candB[i]!]! >= NEAT !== neat) continue
      if (nearest < 0 || candW[i]! < near) ((second = nearest < 0 ? 1 : near), (near = candW[i]!), (nearest = i))
      else second = Math.min(second, candW[i]!)
    }
    let all = 0
    for (let i = from; i < n; i++) if (laid![candB[i]!]! >= NEAT === neat) all += candW[i] = share(candW[i]!, i === nearest ? second : near)
    for (let i = from; i < n; i++) if (laid![candB[i]!]! >= NEAT === neat) candW[i] = all > 0 ? (candW[i]! / all) * whole : 0
  }
  /**
   * What is laid keeps to its cells: its share is how far the point lies in or out of them. First what is neatly laid
   * against all the rest (square at the corners), then what is laid loosely against the ground, which has what is left,
   * by its own votes (`sum`); of two of one sort each has its part by its own cells. Is anything laid near?
   */
  const pave = (px: number, y: number, pz: number, sum: number): boolean => {
    const bx = Math.floor(px)
    const bz = Math.floor(pz)
    const ground = n
    // how far the nearest cell of each sort is (a cell of the next ring but one: a block or more)
    let toNeat = 1
    let toRest = 1
    let toLoose = 1
    let toGround = 1
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = bx + dx
        const z = bz + dz
        if (x < -pad || z < -pad || x >= sx + pad || z >= sz + pad || !solid(x, y, z)) continue
        const b = at(x, y, z)
        const ex = Math.max(x - px, 0, px - (x + 1))
        const ez = Math.max(z - pz, 0, pz - (z + 1))
        const square = Math.max(ex, ez)
        const round = Math.hypot(ex, ez)
        const neat = laid![b]! >= NEAT
        if (neat) toNeat = Math.min(toNeat, square)
        else toRest = Math.min(toRest, square)
        if (!(laid![b]! > 0)) {
          toGround = Math.min(toGround, round)
          continue
        }
        if (!neat) toLoose = Math.min(toLoose, round)
        // (its distance, where its votes will be)
        let i = ground
        while (i < n && candB[i] !== b) i++
        if (i === n) ((candB[n] = b), (candW[n++] = 1))
        candW[i] = Math.min(candW[i]!, neat ? square : round)
      }
    if (n === ground) return false
    const neatly = share(toNeat, toRest)
    const loosely = (1 - neatly) * (sum > 0 ? share(toLoose, toGround) : 1)
    for (let i = 0; i < ground; i++) candW[i] = (candW[i]! / sum) * (1 - neatly - loosely)
    divide(ground, true, neatly)
    divide(ground, false, loosely)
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
