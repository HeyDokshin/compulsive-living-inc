/**
 * Leaves (or petals) all over a crown: little bent diamonds in threes, sticking out of a smooth
 * shape's surface, so it reads as foliage and not as a ball. They take the colours of the spot they
 * grow on; their roots are in the shade and each leans its own way into the light. Pure: no three.js.
 */
import type { SmoothGeometry } from './smoothMesh'

export interface LeafRules {
  /** Sprigs over the whole shape. */
  count: number
  /** Length of a leaf (voxels). */
  size: number
  /** How far it stands out of the surface (0 = lies flat, 1 = straight out). */
  stand: number
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5))
const LEAVES = 3
/** How far a leaf's light leans its own way, and how dark it is at the root. */
const LEAN = 0.5
const ROOT_SHADE = 1

/** Adds the leaves to `data` in place: spread evenly, the same every time. */
export function addLeaves(data: SmoothGeometry, rules: LeafRules): void {
  const bare = data.position.length / 3
  const n = Math.min(rules.count, bare)
  for (let k = 0; k < n; k++) {
    const v = Math.floor(((k + 0.5) * bare) / n)
    const at = v * 3
    const px = data.position[at]!
    const py = data.position[at + 1]!
    const pz = data.position[at + 2]!
    const nx = data.normal[at]!
    const ny = data.normal[at + 1]!
    const nz = data.normal[at + 2]!
    const color = data.colorIndex[v]!
    // lit mostly from above: seen edge-on a crown has no hard bright outline
    const lx = nx * 0.55
    const ly = ny * 0.55 + 0.75
    const lz = nz * 0.55
    const ll = Math.hypot(lx, ly, lz) || 1
    // two directions along the surface
    const flat = Math.abs(ny) > 0.9
    let ax = flat ? 0 : -nz
    let ay = flat ? nz : 0
    let az = flat ? -ny : nx
    const al = Math.hypot(ax, ay, az) || 1
    ax /= al
    ay /= al
    az /= al
    const bx = ny * az - nz * ay
    const by = nz * ax - nx * az
    const bz = nx * ay - ny * ax
    const size = rules.size * (0.8 + 0.4 * ((k * 0.618) % 1))
    for (let l = 0; l < LEAVES; l++) {
      const a = k * GOLDEN + (l / LEAVES) * Math.PI * 2
      const c = Math.cos(a)
      const s = Math.sin(a)
      const dx = ax * c + bx * s
      const dy = ay * c + by * s
      const dz = az * c + bz * s
      const wx = (bx * c - ax * s) * 0.36 * size
      const wy = (by * c - ay * s) * 0.36 * size
      const wz = (bz * c - az * s) * 0.36 * size
      const first = data.position.length / 3
      const point = (out: number, up: number, side: number, lean: number, shade: number) => {
        data.position.push(
          px + dx * size * out + nx * size * up + wx * side,
          py + dy * size * out + ny * size * up + wy * side,
          pz + dz * size * out + nz * size * up + wz * side,
        )
        const qx = lx / ll + dx * lean
        const qy = ly / ll + dy * lean - shade
        const qz = lz / ll + dz * lean
        const ql = Math.hypot(qx, qy, qz) || 1
        data.normal.push(qx / ql, qy / ql, qz / ql)
        data.colorIndex.push(color)
      }
      point(0, 0, 0, 0, ROOT_SHADE)
      point(0.55, rules.stand * 0.75, 1, LEAN, 0)
      point(0.55, rules.stand * 0.75, -1, LEAN, 0)
      point(1, rules.stand * 0.8, 0, LEAN, 0)
      data.index.push(first, first + 2, first + 1, first + 1, first + 2, first + 3)
    }
  }
}
