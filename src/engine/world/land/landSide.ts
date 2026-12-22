/** Whose a point of the land between water and a dry pit is: a wall between them is wet on one side only. */
import type { LandGrid } from './landGrid'
import type { LandInput } from './landParams'

/** Looks this many cells round the point's own. */
const REACH = 1

/**
 * Once per chunk: how much a point at layer `y` lies on the water's side of the land it is on — 1 at the water (and
 * wherever no open cell is near), ½ in the middle between it and a dry pit or a drop, 0 at the edge of that.
 */
export function landSide({ solid, liquid }: LandGrid, { sx, sy, sz, pad }: LandInput) {
  // per layer: has it open cells at all (0 — not asked yet, 1 — no, 2 — yes)? Seldom: at the sea's level they are holes
  const open = new Uint8Array(sy)
  const hasOpen = (y: number): boolean => {
    if (open[y]) return open[y] === 2
    open[y] = 1
    for (let z = -pad; z < sz + pad; z++)
      for (let x = -pad; x < sx + pad; x++)
        if (!solid(x, y, z) && !liquid(x, y, z)) {
          open[y] = 2
          return true
        }
    return false
  }
  const sideAt = (y: number, px: number, pz: number): number => {
    if (!hasOpen(y)) return 1
    let wet = Infinity
    let dry = Infinity
    const cx = Math.floor(px)
    const cz = Math.floor(pz)
    for (let z = Math.max(-pad, cz - REACH); z <= Math.min(sz + pad - 1, cz + REACH); z++)
      for (let x = Math.max(-pad, cx - REACH); x <= Math.min(sx + pad - 1, cx + REACH); x++) {
        if (solid(x, y, z)) continue
        const d = Math.hypot(Math.max(x - px, 0, px - x - 1), Math.max(z - pz, 0, pz - z - 1))
        if (liquid(x, y, z)) wet = Math.min(wet, d)
        else dry = Math.min(dry, d)
      }
    if (dry === Infinity) return 1
    if (wet === Infinity) return 0
    return Math.max(0, Math.min(1, 0.5 + (dry - wet) / 2))
  }
  return { hasOpen, sideAt }
}
