/** Which materials the ground is made of at a point, for organic borders between them. */
import { valueNoise } from '../mesher/mesher'
import type { LandGrid } from './landGrid'
import { VOTE, type LandInput } from './landParams'

/** The two materials of a border (lower block number first) and the share of the second (0…1). */
export interface MaterialPair {
  lo: number
  hi: number
  t: number
}

/** How fast paving's share grows from its border in (per block): whole half a block from it. */
const PAVING_EDGE = 0.9

/** Once per chunk: `material(px, y, pz)` writes the materials at a point of a layer into `pair` (nothing is allocated per point). */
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
  const candB = new Int32Array(25)
  const candW = new Float32Array(25)
  /** The two materials of a border (lower block number first) and the share of the second (0…1). */
  const pair: MaterialPair = { lo: 0, hi: 0, t: 0.5 }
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
  /**
   * Paving within a cell of the point: its border with the ground round it runs along its cells' edges, so the share
   * is how far the point lies in or out of them. False where there is none, or two pavings meet (they vote as any).
   */
  const paving = (px: number, y: number, pz: number): boolean => {
    const bx = Math.floor(px)
    const bz = Math.floor(pz)
    let stone = 0
    let other = 0
    let toStone = 2
    let toOther = 2
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = bx + dx
        const z = bz + dz
        if (x < -pad || z < -pad || x >= sx + pad || z >= sz + pad || !solid(x, y, z)) continue
        const b = at(x, y, z)
        const d = Math.hypot(Math.max(x - px, 0, px - (x + 1)), Math.max(z - pz, 0, pz - (z + 1)))
        if (laid![b]! > 0) {
          if (stone && stone !== b) return false
          stone = b
          toStone = Math.min(toStone, d)
        } else if (d < toOther) {
          toOther = d
          other = b
        }
      }
    if (!stone || !other) return false
    const share = Math.min(1, Math.max(0, 0.5 + (toStone > 0 ? -toStone : toOther) * PAVING_EDGE))
    pair.lo = Math.min(stone, other)
    pair.hi = Math.max(stone, other)
    pair.t = pair.hi === stone ? share : 1 - share
    return true
  }
  /**
   * The ground's materials at a point of a layer, for organic borders: the blocks around vote with a
   * soft kernel of their distance, so a staircase of cells reads as a curve, and each material's vote
   * wavers with its own noise, so the curve wanders. The two strongest go out with the second's share:
   * the shader draws the border between them per pixel. Only one: a share of ½ and both its own.
   */
  const material = (px: number, y: number, pz: number): void => {
    const one = onlyAt(Math.floor(px), y, Math.floor(pz))
    if (one > 0) {
      pair.lo = pair.hi = one
      pair.t = 0.5
      return
    }
    if (laid && paving(px, y, pz)) return
    const wx = ox + px
    const wz = oz + pz
    const qx = px + (warp ? warpAt(wx, wz, 0) * warp : 0)
    const qz = pz + (warp ? warpAt(wx, wz, 1) * warp : 0)
    const bx = Math.floor(qx)
    const bz = Math.floor(qz)
    let n = 0
    for (let dz = -VOTE; dz <= VOTE; dz++)
      for (let dx = -VOTE; dx <= VOTE; dx++) {
        const x = bx + dx
        const z = bz + dz
        if (x < -pad || z < -pad || x >= sx + pad || z >= sz + pad || !solid(x, y, z)) continue
        const ex = Math.max(x - qx, 0, qx - (x + 1))
        const ez = Math.max(z - qz, 0, qz - (z + 1))
        const d = Math.sqrt(ex * ex + ez * ez)
        if (d >= VOTE) continue
        const b = at(x, y, z)
        let i = 0
        while (i < n && candB[i] !== b) i++
        if (i === n) ((candB[n] = b), (candW[n++] = 0))
        candW[i] = candW[i]! + (1 - d / VOTE) ** 2
      }
    let b1 = 0
    let s1 = 0
    let b2 = 0
    let s2 = 0
    for (let i = 0; i < n; i++) {
      const b = candB[i]!
      const sc = n > 1 ? candW[i]! * (1 + (valueNoise(wx * ws * 2.3, wz * ws * 2.3, 97 + b) - 0.5) * 1.2) : candW[i]!
      if (sc > s1) ((b2 = b1), (s2 = s1), (b1 = b), (s1 = sc))
      else if (sc > s2) ((b2 = b), (s2 = sc))
    }
    if (!b2) {
      pair.lo = pair.hi = b1
      pair.t = 0.5
      return
    }
    pair.lo = Math.min(b1, b2)
    pair.hi = Math.max(b1, b2)
    pair.t = (pair.hi === b1 ? s1 : s2) / (s1 + s2)
  }
  return { pair, material }
}
