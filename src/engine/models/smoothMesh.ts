/**
 * Round, plush meshes from voxel models (pure, no three.js). The model is sampled on a finer grid,
 * blurred and turned into a smooth surface (surface nets), so blocky parts become soft rounded
 * shapes while keeping the colors painted in voxels. Used for characters (`round` rigs).
 */
import { boxBlur, surfaceNets } from './surfaceNets'
import { voxelAt, type GeometryData, type VoxelModel } from './voxelModel'

export interface SmoothOptions {
  /** Fine samples per voxel along each axis (2…4). More = smoother, more triangles. */
  subdiv: number
  /** Blur passes (each a 3-sample box per axis): how round corners get. */
  smooth: number
  /** Surface level of the blurred density (lower = fuller, keeps thin parts like ears). */
  iso: number
  /** With an odd `subdiv`: each voxel's middle stays at least this dense, so nothing thin vanishes (0 = off). */
  keep?: number
  /**
   * For a fine grid. The more a part is worn away the thinner it is, so slender parts are blurred once, whatever
   * `smooth` says, and only threads one voxel thin keep their middle (a kept voxel on a body stands out as a bump);
   * where two colours meet the vertices mix them by how far off the line is: it runs smoothly, not in steps.
   */
  fine?: boolean
}

export interface SmoothGeometry extends GeometryData {
  /** Bounds of the surface (voxel units, relative to the pivot). */
  min: [number, number, number]
  max: [number, number, number]
}

/** Build the smooth surface of a voxel model, positions relative to `pivot` (voxel units). */
export function buildSmoothGeometry(m: VoxelModel, pivot: [number, number, number], o: SmoothOptions): SmoothGeometry {
  const k = Math.max(1, Math.round(o.subdiv))
  // (a body blurred hard stands out further from its voxels)
  const pad = o.fine ? 3 : 1
  const nx = (m.size[0] + pad * 2) * k
  const ny = (m.size[1] + pad * 2) * k
  const nz = (m.size[2] + pad * 2) * k
  const idx = (x: number, y: number, z: number) => x + nx * (y + ny * z)
  // occupancy at fine sample centers
  const d = new Float32Array(nx * ny * nz)
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const vx = Math.floor(x / k) - pad
        const vy = Math.floor(y / k) - pad
        const vz = Math.floor(z / k) - pad
        if (voxelAt(m, vx, vy, vz)) d[idx(x, y, z)] = 1
      }
  const grid = { d, nx, ny, nz, iso: o.iso }
  const thread = o.fine ? blurByThickness(grid, o.smooth) : null
  if (!thread) boxBlur(grid, [0, 1, 2], o.smooth)
  // thin parts (a stem, a single block) keep at least their middle
  if (o.keep && k % 2 === 1) {
    const h = (k - 1) / 2
    for (let vz = 0; vz < m.size[2]; vz++)
      for (let vy = 0; vy < m.size[1]; vy++)
        for (let vx = 0; vx < m.size[0]; vx++) {
          if (!voxelAt(m, vx, vy, vz)) continue
          const i = idx((vx + pad) * k + h, (vy + pad) * k + h, (vz + pad) * k + h)
          if (d[i]! < o.keep && (!thread || thread[i])) d[i] = o.keep
        }
  }
  const nets = surfaceNets(grid)
  const out: SmoothGeometry = {
    position: [],
    normal: nets.normal,
    colorIndex: [],
    index: nets.index,
    min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity],
  }
  if (o.fine) out.blend = { with: [], share: [] }
  for (let i = 0; i < nets.position.length; i += 3) {
    // sample i sits at the center of fine cell i: (i + 0.5) / k voxels from the padded corner
    const vx = (nets.position[i]! + 0.5) / k - pad
    const vy = (nets.position[i + 1]! + 0.5) / k - pad
    const vz = (nets.position[i + 2]! + 0.5) / k - pad
    const p = [vx - pivot[0], vy - pivot[1], vz - pivot[2]] as const
    out.position.push(p[0], p[1], p[2])
    if (o.fine) {
      const c = colorsNear(m, vx, vy, vz)
      out.colorIndex.push(c.own)
      out.blend!.with.push(c.beside)
      out.blend!.share.push(c.share)
    } else out.colorIndex.push(nearestColor(m, vx, vy, vz))
    for (let a = 0; a < 3; a++) {
      out.min[a] = Math.min(out.min[a]!, p[a]!)
      out.max[a] = Math.max(out.max[a]!, p[a]!)
    }
  }
  return out
}

/** Marks the solid samples that belong to a solid cube `n` samples wide (erosion, then the same cubes filled again). */
function inCube(d: Float32Array, nx: number, ny: number, n: number): Uint8Array {
  const out = new Uint8Array(d.length)
  const strides = [1, nx, nx * ny]
  // the run of solid cubes' corners, one axis at a time
  const core = new Uint8Array(d.length)
  for (let i = 0; i < d.length; i++) core[i] = d[i]! > 0 ? 1 : 0
  for (const s of strides)
    for (let i = 0; i < core.length; i++) {
      let solid = core[i]!
      for (let k = 1; solid && k < n; k++) solid = core[i + k * s] ?? 0
      core[i] = solid
    }
  for (let i = 0; i < core.length; i++) {
    if (!core[i]) continue
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out[i + x + nx * (y + ny * z)] = 1
  }
  return out
}

/** A slender part is thinner than this (samples). */
const SLENDER = 4

/** Blurs a body `passes` times and what is slender only once, running into each other; returns which samples are threads. */
function blurByThickness(grid: { d: Float32Array; nx: number; ny: number; nz: number }, passes: number): Uint8Array {
  const { d, nx, ny } = grid
  const stout = inCube(d, nx, ny, SLENDER)
  const thread = inCube(d, nx, ny, 2)
  for (let i = 0; i < thread.length; i++) thread[i] = d[i]! > 0 && !thread[i] ? 1 : 0
  const slight = { ...grid, d: d.slice() }
  boxBlur(slight, [0, 1, 2], 1)
  boxBlur(grid, [0, 1, 2], passes)
  // (how stout the neighbourhood is, itself blurred: no step where a leg leaves the body)
  const share = { ...grid, d: Float32Array.from(stout) }
  boxBlur(share, [0, 1, 2], 2)
  for (let i = 0; i < d.length; i++) {
    const k = Math.min(1, share.d[i]! * 2)
    grid.d[i] = slight.d[i]! + (grid.d[i]! - slight.d[i]!) * k
  }
  return thread
}

/** Color index of the painted voxel nearest to a point (voxel units). */
function nearestColor(m: VoxelModel, x: number, y: number, z: number): number {
  const bx = Math.floor(x)
  const by = Math.floor(y)
  const bz = Math.floor(z)
  let best = 0
  let bestD = Infinity
  for (let dz = -1; dz <= 1; dz++)
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const c = voxelAt(m, bx + dx, by + dy, bz + dz)
        if (!c) continue
        // distance to the voxel's box (0 inside it)
        const qx = Math.max(bx + dx - x, 0, x - (bx + dx + 1))
        const qy = Math.max(by + dy - y, 0, y - (by + dy + 1))
        const qz = Math.max(bz + dz - z, 0, z - (bz + dz + 1))
        const dd = qx * qx + qy * qy + qz * qz
        if (dd < bestD) {
          bestD = dd
          best = c
        }
      }
  return best || 1
}

/** How far a voxel's colour reaches (voxels). */
const REACH = 0.7
const votes = new Map<number, number>()
const near = { own: 1, beside: 1, share: 0 }

/** The colour the painted voxels around a point (voxel units) add up to, and the next one with its share (0…½). Reused. */
function colorsNear(m: VoxelModel, x: number, y: number, z: number): typeof near {
  votes.clear()
  const bx = Math.floor(x)
  const by = Math.floor(y)
  const bz = Math.floor(z)
  for (let dz = -1; dz <= 1; dz++)
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const c = voxelAt(m, bx + dx, by + dy, bz + dz)
        if (!c) continue
        const d = (bx + dx + 0.5 - x) ** 2 + (by + dy + 0.5 - y) ** 2 + (bz + dz + 0.5 - z) ** 2
        votes.set(c, (votes.get(c) ?? 0) + Math.exp(-d / (2 * REACH * REACH)))
      }
  near.own = near.beside = 1
  near.share = 0
  let a = 0
  let b = 0
  for (const [c, v] of votes) {
    if (v > a) {
      b = a
      near.beside = a ? near.own : c
      a = v
      near.own = c
    } else if (v > b) {
      b = v
      near.beside = c
    }
  }
  if (a + b > 0) near.share = Math.max(0, 0.5 - (a - b) / (a + b))
  return near
}

/**
 * Lean the normals toward the direction out of the shape's middle (`amount` 0…1): a cloud of round
 * lumps (a tree's crown, a bush) then lights like one soft ball with gentle bumps, instead of every
 * crease between the lumps turning dark. Changes `data.normal` in place.
 */
export function softenNormals(data: Pick<GeometryData, 'position' | 'normal'>, amount: number): void {
  if (amount <= 0 || !data.position.length) return
  const p = data.position
  let x0 = Infinity
  let y0 = Infinity
  let z0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  let z1 = -Infinity
  for (let i = 0; i < p.length; i += 3) {
    x0 = Math.min(x0, p[i]!)
    x1 = Math.max(x1, p[i]!)
    y0 = Math.min(y0, p[i + 1]!)
    y1 = Math.max(y1, p[i + 1]!)
    z0 = Math.min(z0, p[i + 2]!)
    z1 = Math.max(z1, p[i + 2]!)
  }
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const cz = (z0 + z1) / 2
  const n = data.normal
  for (let i = 0; i < p.length; i += 3) {
    let rx = p[i]! - cx
    let ry = p[i + 1]! - cy
    let rz = p[i + 2]! - cz
    const rl = Math.hypot(rx, ry, rz) || 1
    rx /= rl
    ry /= rl
    rz /= rl
    const nx = n[i]! + (rx - n[i]!) * amount
    const ny = n[i + 1]! + (ry - n[i + 1]!) * amount
    const nz = n[i + 2]! + (rz - n[i + 2]!) * amount
    const nl = Math.hypot(nx, ny, nz) || 1
    n[i] = nx / nl
    n[i + 1] = ny / nl
    n[i + 2] = nz / nl
  }
}
