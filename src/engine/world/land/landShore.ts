/** The water round a chunk's land: where the shore lies and faces, how wet the ground is near it. */
import { LIQUID_INSET, valueNoise } from '../mesher/mesher'
import type { LandGrid } from './landGrid'
import { DRY, SHORE_FILL, SHORE_SAY, type LandInput } from './landParams'
import type { landSide } from './landSide'

/** Once per chunk, for the layers `y0 … y1` with something to draw: `softAt` and `wetAt` write into `soft` and `wet` (nothing is allocated per point). */
export function landShore(grid: LandGrid, { sideAt }: ReturnType<typeof landSide>, input: LandInput, y0: number, y1: number) {
  const { sx, sz, pad, land: p } = input
  const { PX, LAYER, liquid } = grid
  const ox = input.origin?.[0] ?? 0
  const oz = input.origin?.[1] ?? 0
  // per cell: the bed and the surface of the water in it (NaN — none), the topmost if there are several
  const bedOf = new Float32Array(LAYER).fill(NaN)
  const surfOf = new Float32Array(LAYER).fill(NaN)
  for (let z = -pad; z < sz + pad; z++)
    for (let x = -pad; x < sx + pad; x++)
      for (let y = y1; y >= y0; y--) {
        if (!liquid(x, y, z) || liquid(x, y + 1, z)) continue
        let b = y
        while (b > 0 && liquid(x, b - 1, z)) b--
        const i = x + pad + (z + pad) * PX
        bedOf[i] = b
        surfOf[i] = y + 1 - LIQUID_INSET
        break
      }
  /**
   * The shore at a point, seen softly: which way the water lies (a unit vector times how sure that is, 0…1), and how far
   * the shore is drawn off its cells there. A function of the place alone: layers and chunks agree.
   */
  const soft = { nx: 0, nz: 0, dx: 0, dz: 0 }
  const shoreWarp = p.shoreWarp ?? 0
  // per cell: is there both land and water near enough to matter (0 — not asked yet, 1 — no, 2 — yes)?
  const coast = new Uint8Array(LAYER)
  const coastAt = (cx: number, cz: number): boolean => {
    const i = cx + pad + (cz + pad) * PX
    if (cx < -pad || cz < -pad || cx >= sx + pad || cz >= sz + pad) return true
    if (coast[i]) return coast[i] === 2
    let has = 0
    for (let z = Math.max(-pad, cz - SHORE_SAY); z <= Math.min(sz + pad - 1, cz + SHORE_SAY); z++)
      for (let x = Math.max(-pad, cx - SHORE_SAY); x <= Math.min(sx + pad - 1, cx + SHORE_SAY); x++) has |= surfOf[x + pad + (z + pad) * PX]! >= 0 ? 2 : 1
    coast[i] = has === 3 ? 2 : 1
    return has === 3
  }
  const softAt = (px: number, pz: number): void => {
    soft.nx = soft.nz = soft.dx = soft.dz = 0
    if (!coastAt(Math.floor(px), Math.floor(pz))) return
    let sum = 0
    let sea = 0
    let gx = 0
    let gz = 0
    const cx = Math.floor(px)
    const cz = Math.floor(pz)
    for (let z = cz - SHORE_SAY; z <= cz + SHORE_SAY; z++)
      for (let x = cx - SHORE_SAY; x <= cx + SHORE_SAY; x++) {
        const ex = x + 0.5 - px
        const ez = z + 0.5 - pz
        const w = 1 - (ex * ex + ez * ez) / (SHORE_SAY * SHORE_SAY)
        if (w <= 0 || x < -pad || z < -pad || x >= sx + pad || z >= sz + pad) continue
        const in_ = surfOf[x + pad + (z + pad) * PX]! >= 0 ? 1 : 0
        const ww = w * w
        sum += ww
        sea += ww * in_
        gx += ww * ex * (2 * in_ - 1)
        gz += ww * ez * (2 * in_ - 1)
      }
    const share = sea / sum
    const l = Math.hypot(gx, gz) || 1
    // (none of it in the open water or inland)
    const sure = Math.min(1, share * (1 - share) * 8) * Math.min(1, (l / sum) * 3)
    soft.nx = (gx / l) * sure
    soft.nz = (gz / l) * sure
    const wind = valueNoise((ox + px) * 0.55, (oz + pz) * 0.55, 131) - 0.5
    const by = shoreWarp * Math.max(-1, Math.min(SHORE_FILL, (0.5 - share) * 7 + wind * 1.6))
    soft.dx = soft.nx * by
    soft.dz = soft.nz * by
  }
  const wet = { under: 0, near: 0 }
  /**
   * How deep under water a point is (negative: how far above it, so that between two points it passes 0
   * right at the waterline), and how close the water is (½ at it and under it): the share of water in
   * the three blocks round, so a staircase of cells reads as one soft line. Behind a wall, in a dry pit, it is dry.
   */
  const wetAt = (px: number, h: number, pz: number): void => {
    wet.under = -DRY
    wet.near = 0
    // the layer of the water found
    let layer = -1
    const cx = Math.floor(px)
    const cz = Math.floor(pz)
    for (let z = cz - 2; z <= cz + 2; z++)
      for (let x = cx - 2; x <= cx + 2; x++) {
        if (x < -pad || z < -pad || x >= sx + pad || z >= sz + pad) continue
        // how much of the cell lies within a block and a half
        const w = Math.max(0, Math.min(1, 2 - Math.abs(x + 0.5 - px))) * Math.max(0, Math.min(1, 2 - Math.abs(z + 0.5 - pz)))
        if (w <= 0) continue
        const i = x + pad + (z + pad) * PX
        const s = surfOf[i]!
        if (!(h >= bedOf[i]! - 0.01) || h > s + DRY) continue
        layer = Math.floor(s)
        if (Math.abs(x - cx) <= 1 && Math.abs(z - cz) <= 1) wet.under = Math.max(wet.under, s - h)
        wet.near += (w / 9) * (1 - Math.max(0, h - s - 0.15) / 0.55)
      }
    wet.near = wet.under > 0 ? 0.5 : Math.min(0.5, wet.near)
    if (layer < 0) return
    const side = sideAt(layer, px, pz)
    if (side === 1) return
    wet.under = wet.under * side - DRY * (1 - side)
    wet.near *= side
  }
  return { soft, softAt, wet, wetAt }
}
