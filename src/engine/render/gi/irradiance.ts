/**
 * Light that bounces around the island (a coarse global illumination): a grid of probes over the voxel
 * world, each with
 * - how much of the sky it sees (alpha): ravines, the foot of a cliff, the ground between houses and
 *   under eaves get less of the sky's fill light;
 * - the sunlight the coloured surfaces around it send back (rgb, per unit of sunlight): a wall
 *   standing on a lawn turns a little green near the ground, sand lights the underside of a pier warm.
 *
 * Rays march the voxels (DDA) from every probe; where one hits a sunlit face, that face's colour
 * comes back, weighted by how squarely the sun falls on it. Boxes (houses, rocks: what blocks
 * walking) stop rays too, in a neutral colour. Probes inside the ground borrow from their open
 * neighbours, so a surface sampled between two probes doesn't go dark.
 *
 * Pure (no three.js): baked in a worker, tested in Vitest. The shader reads the grid as a 3D texture
 * (8 bits per channel, linear filtering) with the sample point pushed half a cell off the surface.
 */

export interface GiBox {
  /** Corners in world blocks (min inclusive, max exclusive). */
  x0: number
  y0: number
  z0: number
  x1: number
  y1: number
  z1: number
  /** Its own colour (linear rgb); without one it takes the world's `boxColor`. */
  color?: [number, number, number]
}

export interface GiWorld {
  /** Blocks, x + z·sx + y·sx·sz (world blocks from the island's corner). */
  vol: Uint16Array
  sx: number
  sy: number
  sz: number
  /** Per block number: 1 = solid for light (not air, not liquid, not invisible). */
  solid: Uint8Array
  /** Per block number: linear rgb of its top and of its sides. */
  topColor: Float32Array
  sideColor: Float32Array
  /** Things that stop light, besides the voxels. */
  boxes: GiBox[]
  /** Their colour (linear rgb). */
  boxColor: [number, number, number]
}

export interface GiParams {
  /** Blocks per probe across (x and z); up and down it is always one block. */
  cell: number
  /** Rays per probe. */
  rays: number
  /** How far (blocks) a ray looks for something to bounce off; beyond that it sees the sky. */
  reach: number
  /** Probe layers kept above the highest solid block (things stand up there). */
  above: number
  /** Stored bounce = real bounce / range (8 bits hold 0…1). */
  range: number
}

export interface GiVolume {
  /** RGBA8: rgb = bounce per unit of sunlight / range, a = sky seen. Index x + y·nx + z·nx·ny (3D texture order: x, y, then z). */
  data: Uint8Array
  nx: number
  ny: number
  nz: number
  /** World blocks of the grid's corner (the first probe sits half a cell in) and of one cell. */
  origin: [number, number, number]
  cell: [number, number, number]
}

/** A fixed set of directions, evenly over the sphere (golden spiral), the same on every bake. */
export function sphereDirections(n: number): Float32Array {
  const out = new Float32Array(n * 3)
  const ga = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const a = i * ga
    out[i * 3] = Math.cos(a) * r
    out[i * 3 + 1] = y
    out[i * 3 + 2] = Math.sin(a) * r
  }
  return out
}

/** How much a direction of the sky counts: the sky's light comes mostly from above. */
const skyWeight = (dy: number) => 0.25 + 0.75 * Math.max(0, dy)

/** What a ray found: -1 the sky; otherwise the face it hit (0…5: +x −x +y −y +z −z) and where. */
export interface Hit {
  face: number
  x: number
  y: number
  z: number
  /** Block number (0 = a box). */
  block: number
  /** For a box: which one (−1: one without a colour of its own). */
  box: number
}

/** Where the probes of a world stand. */
export interface GiGrid {
  cell: number
  nx: number
  ny: number
  nz: number
  /** The lowest layer of probes (world blocks). */
  y0: number
}

/** Boxes with a colour of their own that one cell of occupancy can name (the rest are neutral). */
const TINTS = 253

export class GiBaker {
  private readonly w: GiWorld
  private readonly occ: Uint8Array
  private readonly hit: Hit = { face: -1, x: 0, y: 0, z: 0, block: 0, box: -1 }
  /** Colours of the boxes that have one, three numbers each. */
  private readonly tints: number[] = []

  constructor(w: GiWorld) {
    this.w = w
    // light-stopping cells: 1 = a solid block, 2 = a box, 3… = a box with a colour of its own
    const { vol, sx, sy, sz, solid } = w
    this.occ = new Uint8Array(sx * sy * sz)
    for (let i = 0; i < vol.length; i++) {
      const b = vol[i]!
      if (b < solid.length && solid[b] === 1) this.occ[i] = 1
    }
    for (const bx of w.boxes) {
      let mark = 2
      if (bx.color && this.tints.length < TINTS * 3) {
        mark = 3 + this.tints.length / 3
        this.tints.push(bx.color[0], bx.color[1], bx.color[2])
      }
      for (let y = Math.max(0, Math.floor(bx.y0)); y < Math.min(sy, Math.ceil(bx.y1)); y++)
        for (let z = Math.max(0, Math.floor(bx.z0)); z < Math.min(sz, Math.ceil(bx.z1)); z++)
          for (let x = Math.max(0, Math.floor(bx.x0)); x < Math.min(sx, Math.ceil(bx.x1)); x++) {
            const i = x + z * sx + y * sx * sz
            if (!this.occ[i]) this.occ[i] = mark
          }
    }
  }

  occAt(x: number, y: number, z: number): number {
    const { sx, sy, sz } = this.w
    if (x < 0 || z < 0 || y < 0 || x >= sx || z >= sz || y >= sy) return 0
    return this.occ[x + z * sx + y * sx * sz]!
  }

  /**
   * March from (ox, oy, oz) along a unit direction through the voxels (Amanatides & Woo), at most
   * `reach` blocks; leaving the world's top or sides is the sky. Fills `this.hit`.
   */
  march(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, reach: number): Hit {
    const { sx, sy, sz } = this.w
    const h = this.hit
    let x = Math.floor(ox)
    let y = Math.floor(oy)
    let z = Math.floor(oz)
    const stepX = dx > 0 ? 1 : -1
    const stepY = dy > 0 ? 1 : -1
    const stepZ = dz > 0 ? 1 : -1
    const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity
    const tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity
    const tdz = dz !== 0 ? Math.abs(1 / dz) : Infinity
    let tx = dx !== 0 ? (dx > 0 ? x + 1 - ox : ox - x) * tdx : Infinity
    let ty = dy !== 0 ? (dy > 0 ? y + 1 - oy : oy - y) * tdy : Infinity
    let tz = dz !== 0 ? (dz > 0 ? z + 1 - oz : oz - z) * tdz : Infinity
    let t = 0
    for (;;) {
      let face: number
      if (tx < ty && tx < tz) {
        x += stepX
        t = tx
        tx += tdx
        face = stepX > 0 ? 1 : 0
      } else if (ty < tz) {
        y += stepY
        t = ty
        ty += tdy
        face = stepY > 0 ? 3 : 2
      } else {
        z += stepZ
        t = tz
        tz += tdz
        face = stepZ > 0 ? 5 : 4
      }
      if (t > reach || y >= sy || x < 0 || z < 0 || x >= sx || z >= sz) {
        h.face = -1
        return h
      }
      if (y < 0) {
        // under the world: bedrock
        h.face = 2
        h.block = 0
        h.box = -1
        return h
      }
      const o = this.occ[x + z * sx + y * sx * sz]!
      if (o) {
        h.face = face
        h.x = ox + dx * t
        h.y = oy + dy * t
        h.z = oz + dz * t
        h.block = o === 1 ? this.w.vol[x + z * sx + y * sx * sz]! : 0
        h.box = o - 3
        return h
      }
    }
  }

  /** Probes span the whole world across, and up from just under the lowest open ground to `above` layers over the highest block. */
  grid(p: { cell: number; above: number }): GiGrid {
    const { sx, sy, sz } = this.w
    const cell = Math.max(1, Math.round(p.cell))
    const nx = Math.ceil(sx / cell)
    const nz = Math.ceil(sz / cell)
    // the layers where something can be lit
    let lo = sy
    let hi = 0
    for (let y = 0; y < sy; y++)
      for (let z = 0; z < sz; z++)
        for (let x = 0; x < sx; x++) {
          if (!this.occ[x + z * sx + y * sx * sz]) continue
          if (y + 1 < sy && !this.occ[x + z * sx + (y + 1) * sx * sz]) lo = Math.min(lo, y)
          hi = Math.max(hi, y)
        }
    if (lo > hi) lo = hi = 0
    const y0 = Math.max(0, lo - 1)
    return { cell, nx, ny: Math.max(1, Math.min(sy, hi + 1 + p.above) - y0), nz, y0 }
  }

  /** The colour (linear rgb) of what a ray hit, into `out`. */
  tint(h: Hit, out: [number, number, number]): void {
    const { topColor, sideColor, boxColor } = this.w
    if (h.block > 0) {
      const col = h.face === 2 ? topColor : sideColor
      if (h.block * 3 + 2 < col.length) {
        out[0] = col[h.block * 3]!
        out[1] = col[h.block * 3 + 1]!
        out[2] = col[h.block * 3 + 2]!
        return
      }
    } else if (h.box >= 0) {
      out[0] = this.tints[h.box * 3]!
      out[1] = this.tints[h.box * 3 + 1]!
      out[2] = this.tints[h.box * 3 + 2]!
      return
    }
    out[0] = boxColor[0]
    out[1] = boxColor[1]
    out[2] = boxColor[2]
  }

  /** How tall the world is (blocks). */
  get height(): number {
    return this.w.sy
  }

  /**
   * Bake the probes for a sun direction (unit, pointing at the sun). Probes span the whole island
   * across, and up from just under the lowest open ground to `above` layers over the highest block.
   */
  bake(sun: [number, number, number], p: GiParams): GiVolume {
    const { sy } = this.w
    const { cell, nx, ny, nz, y0 } = this.grid(p)
    const n = nx * ny * nz
    const sky = new Float32Array(n)
    const r = new Float32Array(n)
    const g = new Float32Array(n)
    const b = new Float32Array(n)
    const valid = new Uint8Array(n)
    const dirs = sphereDirections(p.rays)
    let wsum = 0
    for (let i = 0; i < p.rays; i++) wsum += skyWeight(dirs[i * 3 + 1]!)
    const [sxd, syd, szd] = sun
    const sunUp = syd > 0
    const tint: [number, number, number] = [0, 0, 0]
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const px = (i + 0.5) * cell
          const py = y0 + j + 0.5
          const pz = (k + 0.5) * cell
          const pi = i + j * nx + k * nx * ny
          if (this.occAt(Math.floor(px), Math.floor(py), Math.floor(pz))) continue
          valid[pi] = 1
          let seen = 0
          let br = 0
          let bg = 0
          let bb = 0
          for (let d = 0; d < p.rays; d++) {
            const dx = dirs[d * 3]!
            const dy = dirs[d * 3 + 1]!
            const dz = dirs[d * 3 + 2]!
            const h = this.march(px, py, pz, dx, dy, dz, p.reach)
            if (h.face < 0) {
              seen += skyWeight(dy)
              continue
            }
            if (!sunUp) continue
            // the face's normal and how squarely the sun falls on it
            const nX = h.face === 0 ? 1 : h.face === 1 ? -1 : 0
            const nY = h.face === 2 ? 1 : h.face === 3 ? -1 : 0
            const nZ = h.face === 4 ? 1 : h.face === 5 ? -1 : 0
            const cos = nX * sxd + nY * syd + nZ * szd
            if (cos <= 0) continue
            // its colour, before the next ray overwrites the hit
            this.tint(h, tint)
            // is that spot in the sun?
            if (this.march(h.x + nX * 0.01, h.y + nY * 0.01, h.z + nZ * 0.01, sxd, syd, szd, sy * 2).face >= 0) continue
            const cr = tint[0]
            const cg = tint[1]
            const cb = tint[2]
            br += cr * cos
            bg += cg * cos
            bb += cb * cos
          }
          sky[pi] = seen / wsum
          // a hemisphere's worth of bounced light reaches a surface: about half the rays face it
          const s = 2 / p.rays
          r[pi] = br * s
          g[pi] = bg * s
          b[pi] = bb * s
        }
    fillInvalid(valid, [sky, r, g, b], nx, ny, nz)
    const data = new Uint8Array(n * 4)
    const q = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)))
    for (let i = 0; i < n; i++) {
      data[i * 4] = q(r[i]! / p.range)
      data[i * 4 + 1] = q(g[i]! / p.range)
      data[i * 4 + 2] = q(b[i]! / p.range)
      data[i * 4 + 3] = q(sky[i]!)
    }
    return { data, nx, ny, nz, origin: [0, y0, 0], cell: [cell, 1, cell] }
  }
}

/**
 * Probes inside the ground take the mean of their open neighbours (a few rounds, spreading inward),
 * so a surface between an open probe and a buried one is not darkened by the buried one.
 */
export function fillInvalid(valid: Uint8Array, chans: Float32Array[], nx: number, ny: number, nz: number): void {
  const n = valid.length
  const next = new Uint8Array(valid)
  for (let round = 0; round < 3; round++) {
    let changed = false
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const pi = i + j * nx + k * nx * ny
          if (valid[pi]) continue
          let c = 0
          for (const ch of chans) ch[pi] = 0
          for (let a = 0; a < 6; a++) {
            const ii = i + (a === 0 ? 1 : a === 1 ? -1 : 0)
            const jj = j + (a === 2 ? 1 : a === 3 ? -1 : 0)
            const kk = k + (a === 4 ? 1 : a === 5 ? -1 : 0)
            if (ii < 0 || jj < 0 || kk < 0 || ii >= nx || jj >= ny || kk >= nz) continue
            const q = ii + jj * nx + kk * nx * ny
            if (!valid[q]) continue
            for (const ch of chans) ch[pi] = ch[pi]! + ch[q]!
            c++
          }
          if (!c) continue
          for (const ch of chans) ch[pi] = ch[pi]! / c
          next[pi] = 1
          changed = true
        }
    valid.set(next)
    if (!changed) break
  }
  // whatever is still buried deep sees nothing
  for (let i = 0; i < n; i++) if (!valid[i]) for (const ch of chans) ch[i] = 0
}
