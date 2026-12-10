/**
 * The island drawn soft and rounded: the voxels are sampled on a finer grid, blurred (more across
 * than up, so plateaus stay flat while their outlines turn into squircles and their edges into soft
 * lips) and turned into a surface (surface nets). Colors come from the blocks (top and side color),
 * creases get a little shade, water is its own smooth surface. Pure: runs in a worker and in tests.
 *
 * The chunk owns the surface between its own samples; the volume carries `pad` blocks of the
 * neighbours on each side, enough for the blur and the normals, so chunks meet without seams.
 */
import { boxBlur, surfaceNets } from '../../models/surfaceNets'
import { LIQUID_INSET, tintAt, valueNoise, type BlockTable, type MeshBuffers, type MeshOutput, type TintParams } from './mesher'

export interface RoundParams {
  /** Fine samples per block (odd: every block keeps its middle). */
  subdiv: number
  /** Blur passes across (x, z): how round outlines get. */
  smoothAcross: number
  /** Blur passes up and down: how soft edges get. */
  smoothUp: number
  /** A block's middle stays at least this dense, so single blocks never vanish. */
  keep: number
  /** Shade in creases (0…1). */
  ao: number
  /**
   * How far (blocks) borders between materials wander from the block grid, and how fast they
   * wiggle (per block): grass spills onto the path in tongues instead of following the cells.
   */
  edgeWarp?: number
  edgeScale?: number
  /**
   * 0…1: how much the ground's normals follow its own faces (see `NetsOptions.faceNormals`): a
   * terrace's wall faces sideways and its lip is bevelled, instead of the whole step shading like a
   * gentle slope.
   */
  bevel?: number
}

export interface RoundInput {
  /** Volume padded by `pad` blocks across and 1 block up and down: (sx+2p) × (sy+2) × (sz+2p). */
  vol: Uint16Array
  sx: number
  sy: number
  sz: number
  pad: number
  table: BlockTable
  round: RoundParams
  tint?: TintParams
  /** World X/Z of the chunk's corner (the material borders' noise continues across chunks). */
  origin?: [number, number]
}

/** Reach (blocks) of a block's vote for the material of the ground around it. */
const VOTE_RADIUS = 2

/** How round a one-block hole or pillar is: this far (1 = half a cell) from its middle. */
const THIN_RADIUS = 0.8

/** Deepest water measured (blocks): deeper reads as this. */
const MAX_DEPTH = 4

/** A fresh empty array (buffers are transferred out of the worker: never share one). */
const none = () => new Float32Array(0)

export function meshChunkRound(input: RoundInput): MeshOutput {
  const { vol, sx, sy, sz, pad, table, round: r } = input
  const k = Math.max(1, Math.round(r.subdiv))
  const PX = sx + 2 * pad
  const PZ = sz + 2 * pad
  const PY = sy + 2
  const at = (x: number, y: number, z: number) => vol[x + z * PX + y * PX * PZ]! // padded coordinates
  const isLiquid = (b: number) => !!table.liquid && b < table.liquid.length && table.liquid[b] === 1
  // invisible blocks (kind air in the table, e.g. room walls drawn by their owner) are not meshed
  const solidAt = (b: number) => b !== 0 && !isLiquid(b) && !(b < table.kind.length && table.kind[b] === 0)

  // only the layers where something happens (a lot of the world is solid below and air above):
  // mixed layers, and a solid layer under one with air (a perfectly flat lawn has no mixed layer)
  let y0 = PY
  let y1 = -1
  let openAbove = false
  for (let y = PY - 1; y >= 0; y--) {
    let solid = false
    let open = false
    for (let z = 0; z < PZ && !(solid && open); z++)
      for (let x = 0; x < PX; x++) {
        if (solidAt(at(x, y, z))) solid = true
        else open = true
      }
    if ((solid && open) || (solid && openAbove) || isLiquidLayer(y)) {
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
    openAbove = open
  }
  function isLiquidLayer(y: number): boolean {
    for (let z = 0; z < PZ; z++) for (let x = 0; x < PX; x++) if (isLiquid(at(x, y, z))) return true
    return false
  }
  if (y1 < 0) return { opaque: emptyBuffers(), transparent: emptyBuffers() }
  y0 = Math.max(0, y0 - 1)
  y1 = Math.min(PY - 1, y1 + 1)
  const LY = y1 - y0 + 1

  const nx = PX * k
  const ny = LY * k
  const nz = PZ * k
  const n = nx * ny * nz
  const solid = new Float32Array(n)
  const water = new Float32Array(n)
  const idx = (x: number, y: number, z: number) => x + nx * (y + ny * z)
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const b = at(Math.floor(x / k), y0 + Math.floor(y / k), Math.floor(z / k))
        if (solidAt(b)) solid[idx(x, y, z)] = 1
        else if (isLiquid(b)) water[idx(x, y, z)] = 1
      }
  const tmp = new Float32Array(n)
  const sg = { d: solid, nx, ny, nz, iso: 0.5 }
  boxBlur(sg, [0, 2], r.smoothAcross, tmp)
  boxBlur(sg, [1], r.smoothUp, tmp)
  // single blocks keep their middle
  if (k % 2 === 1 && r.keep > 0) {
    const h = (k - 1) / 2
    for (let z = 0; z < PZ; z++)
      for (let y = 0; y < LY; y++)
        for (let x = 0; x < PX; x++) {
          if (!solidAt(at(x, y0 + y, z))) continue
          const i = idx(x * k + h, y * k + h, z * k + h)
          if (solid[i]! < r.keep) solid[i] = r.keep
        }
  }
  // Thin things keep their shape: a hole dug, a channel one block wide, a block put down, a wall one
  // thick would all be blurred away while one still bumps into them. Rounded: the corners follow the blur.
  if (r.keep > 0) {
    for (let z = 1; z < PZ - 1; z++)
      for (let y = 0; y < LY; y++)
        for (let x = 1; x < PX - 1; x++) {
          const py = y0 + y
          const b = at(x, py, z)
          const block = solidAt(b)
          if (!block && b !== 0) continue
          // other than this cell (ground by a hole, air by a block) on the four sides
          const west = solidAt(at(x - 1, py, z)) !== block
          const east = solidAt(at(x + 1, py, z)) !== block
          const north = solidAt(at(x, py, z - 1)) !== block
          const south = solidAt(at(x, py, z + 1)) !== block
          if (!(west && east) && !(north && south)) continue
          for (let i = 0; i < k; i++)
            for (let j = 0; j < k; j++) {
              const u = ((i + 0.5) / k) * 2 - 1
              const v = ((j + 0.5) / k) * 2 - 1
              const du = (u < 0 ? west : east) ? u : 0
              const dv = (v < 0 ? north : south) ? v : 0
              if (Math.hypot(du, dv) > THIN_RADIUS) continue
              for (let h = 0; h < k; h++) {
                const n = idx(x * k + i, y * k + h, z * k + j)
                if (block ? solid[n]! < r.keep : solid[n]! > 1 - r.keep) solid[n] = block ? r.keep : 1 - r.keep
              }
            }
        }
  }
  // how much land there is around (on water, `detail` carries it: ice grows from the banks)
  const land = new Float32Array(solid)
  boxBlur({ d: land, nx, ny, nz }, [0, 2], r.smoothAcross + 3, tmp)
  // how close real water is (to keep the surface near it only)
  const wet = new Float32Array(water)
  boxBlur({ d: wet, nx, ny, nz }, [0, 2], r.smoothAcross + 2, tmp)
  // where the real water is, sharp (under it the bed gets caustics)
  const pool = new Float32Array(water)
  // water is drawn where it meets air: its field holds the ground too, so no faces hide in the bed
  for (let i = 0; i < n; i++) water[i] = Math.max(water[i]!, solid[i]! > 0.5 ? 1 : 0)
  const wg = { d: water, nx, ny, nz, iso: 0.5 }
  boxBlur(wg, [0, 2], r.smoothAcross, tmp)

  // samples this chunk owns (across): the ones inside its own blocks
  const lo = pad * k
  const hiX = (pad + sx) * k
  const hiZ = (pad + sz) * k
  const owned = (x: number, z: number) => x >= lo && x < hiX && z >= lo && z < hiZ

  const ground = surfaceNets(sg, (x, _y, z) => owned(x, z), { faceNormals: r.bevel ?? 0 })
  const waterNets = surfaceNets(wg, (x, y, z, axis) => {
    if (!owned(x, z)) return false
    // the inside sample of this edge must be water, not deep in the ground; near the bank the water
    // runs on under the rounded ground, so the ground's smooth outline is the shore
    const a = idx(x, y, z)
    const b = idx(x + (axis === 0 ? 1 : 0), y + (axis === 1 ? 1 : 0), z + (axis === 2 ? 1 : 0))
    const inner = water[a]! > water[b]! ? a : b
    return solid[inner]! < 0.97 && wet[inner]! > 0.02
  })

  const tint = input.tint && input.tint.strength > 0 && table.tint ? input.tint : undefined
  const toLocal = (f: number, padded: number) => (f + 0.5) / k - padded
  /** Nearest block of `pred` around a point in padded block coordinates. */
  const nearest = (px: number, py: number, pz: number, pred: (b: number) => boolean): number => {
    const bx = Math.floor(px)
    const by = Math.floor(py)
    const bz = Math.floor(pz)
    let best = 0
    let bestD = Infinity
    for (let dz = -1; dz <= 1; dz++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = bx + dx
          const y = by + dy
          const z = bz + dz
          if (x < 0 || z < 0 || y < 0 || x >= PX || z >= PZ || y >= PY) continue
          const b = at(x, y, z)
          if (!pred(b)) continue
          const qx = Math.max(x - px, 0, px - (x + 1))
          const qy = Math.max(y - py, 0, py - (y + 1))
          const qz = Math.max(z - pz, 0, pz - (z + 1))
          const dd = qx * qx + qy * qy + qz * qz
          if (dd < bestD) {
            bestD = dd
            best = b
          }
        }
    return best
  }
  const warp = r.edgeWarp ?? 0
  const ws = r.edgeScale ?? 0.4
  const ox0 = input.origin?.[0] ?? 0
  const oz0 = input.origin?.[1] ?? 0
  /** -1…1, two octaves: big tongues and a ragged rim. */
  const warpAt = (x: number, z: number, axis: number) =>
    (valueNoise(x * ws, z * ws, 71 + axis) - 0.5) * 1.4 + (valueNoise(x * ws * 2.9 + 5.3, z * ws * 2.9 - 1.7, 83 + axis) - 0.5) * 0.6
  // scratch for `material` (no allocations per vertex)
  const candB = new Int32Array(75)
  const candW = new Float32Array(75)
  /** The two materials of a border (lower block number first) and the share of the second (0…1). */
  const pair = { lo: 0, hi: 0, t: 0 }
  /**
   * The ground's materials at a point, for organic borders: the blocks around (5 × 3 × 5) vote with
   * a soft kernel of their distance, so a staircase of cells reads as a smooth curve, and each
   * material's vote wavers with its own world-space noise, so the curve wanders in tongues and bays.
   * The two strongest go out with the share of the second: the shader draws the border between
   * them per pixel. A vertex with one material only says so with a share of ½ and both slots its
   * own: whichever way its triangle's neighbours lean, the colour near it stays its own.
   * Deterministic: the same world, the same borders.
   */
  const material = (px: number, py: number, pz: number): void => {
    const wx = ox0 + px - pad
    const wz = oz0 + pz - pad
    // where the vote is taken, pushed about a little (the borders' big tongues)
    const qx = px + warpAt(wx, wz, 0) * warp
    const qz = pz + warpAt(wx, wz, 1) * warp
    const bx = Math.floor(qx)
    const by = Math.floor(py)
    const bz = Math.floor(qz)
    let n = 0
    for (let dz = -2; dz <= 2; dz++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const x = bx + dx
          const y = by + dy
          const z = bz + dz
          if (x < 0 || z < 0 || y < 0 || x >= PX || z >= PZ || y >= PY) continue
          const b = at(x, y, z)
          if (!solidAt(b)) continue
          const ex = Math.max(x - qx, 0, qx - (x + 1))
          const ey = Math.max(y - py, 0, py - (y + 1)) * 2.5
          const ez = Math.max(z - qz, 0, qz - (z + 1))
          const d = Math.sqrt(ex * ex + ey * ey + ez * ez)
          if (d >= VOTE_RADIUS) continue
          const w = (1 - d / VOTE_RADIUS) ** 2
          let i = 0
          while (i < n && candB[i] !== b) i++
          if (i === n) {
            candB[n] = b
            candW[n++] = 0
          }
          candW[i] = candW[i]! + w
        }
    let b1 = -1
    let s1 = 0
    let b2 = -1
    let s2 = 0
    for (let i = 0; i < n; i++) {
      const b = candB[i]!
      // the material's own noise: its border bulges where it is high
      const sc = candW[i]! * (1 + (valueNoise(wx * ws * 2.3, wz * ws * 2.3, 97 + b) - 0.5) * 1.2)
      if (b1 < 0 || sc > s1) {
        b2 = b1
        s2 = s1
        b1 = b
        s1 = sc
      } else if (b2 < 0 || sc > s2) {
        b2 = b
        s2 = sc
      }
    }
    if (b1 < 0 || s1 <= 0) b1 = nearest(px, py, pz, solidAt)
    if (b2 < 0 || s2 <= 0) {
      pair.lo = pair.hi = b1
      pair.t = 0.5
      return
    }
    pair.lo = Math.min(b1, b2)
    pair.hi = Math.max(b1, b2)
    pair.t = (pair.hi === b1 ? s1 : s2) / (s1 + s2)
  }
  /** Blocks from a point of the water's surface down to the bed (the smooth ground), at most `MAX_DEPTH`. */
  const depthBelow = (x: number, y: number, z: number): number => {
    for (let d = 0; d <= MAX_DEPTH * k; d++) {
      if (y - d < 0) return d / k
      if (solid[idx(x, y - d, z)]! >= 0.5) return d / k
    }
    return MAX_DEPTH
  }
  /** Blocks of water over a point of the ground (0 if dry). */
  const depthUnder = (x: number, y: number, z: number): number => {
    let d = 1
    while (d <= MAX_DEPTH * k && y + d < ny && pool[idx(x, y + d, z)]! > 0.5) d++
    return d === 1 ? 0 : (d - 1) / k
  }
  const colorOf = (arr: Float32Array | undefined, b: number, c: number) => (arr && b * 3 + c < arr.length ? arr[b * 3 + c]! : 0.8)

  const build = (nets: ReturnType<typeof surfaceNets>, liquid: boolean): MeshBuffers => {
    const count = nets.position.length / 3
    const position = new Float32Array(count * 3)
    const normal = new Float32Array(nets.normal)
    const color = new Float32Array(count * 3)
    const detail = new Float32Array(count)
    // the ground: a second material per vertex (its colour, detail slot and share) for organic borders
    const color2 = liquid ? none() : new Float32Array(count * 3)
    const mat2 = liquid ? none() : new Float32Array(count * 2)
    // water: depth to the bed and land around; ground: depth under water and how close water is
    const wetness = new Float32Array(count * 2)
    for (let v = 0; v < count; v++) {
      const fx = nets.position[v * 3]!
      const fy = nets.position[v * 3 + 1]!
      const fz = nets.position[v * 3 + 2]!
      // padded block coordinates of the vertex
      const px = (fx + 0.5) / k
      const py = (fy + 0.5) / k + y0
      const pz = (fz + 0.5) / k
      const ny_ = normal[v * 3 + 1]!
      let y = toLocal(fy, 0) + y0 - 1
      if (liquid && ny_ > 0.5) y -= LIQUID_INSET * ny_
      position[v * 3] = px - pad
      position[v * 3 + 1] = y
      position[v * 3 + 2] = pz - pad
      if (liquid) {
        color[v * 3] = color[v * 3 + 1] = color[v * 3 + 2] = 1
        const lx = Math.min(nx - 1, Math.max(0, Math.round(fx)))
        const ly = Math.min(ny - 1, Math.max(0, Math.round(fy)))
        const lz = Math.min(nz - 1, Math.max(0, Math.round(fz)))
        detail[v] = land[idx(lx, ly, lz)]!
        wetness[v * 2] = ny_ > 0.5 ? depthBelow(lx, ly, lz) : 0
        wetness[v * 2 + 1] = detail[v]!
        continue
      }
      {
        const lx = Math.min(nx - 1, Math.max(0, Math.round(fx)))
        const lz = Math.min(nz - 1, Math.max(0, Math.round(fz)))
        const under = depthUnder(lx, Math.round(fy), lz)
        wetness[v * 2] = under
        // just above the water line (the layer under the vertex holds water nearby): wet ground
        const ly = Math.round(fy - k * 0.6)
        wetness[v * 2 + 1] = under > 0 || ly < 0 || ly >= ny ? 0 : wet[idx(lx, ly, lz)]!
      }
      if (warp > 0) material(px, py, pz)
      else {
        pair.lo = pair.hi = nearest(px, py, pz, solidAt)
        pair.t = 0.5
      }
      // top color on what faces up, side color on walls, blended over the soft lip
      const t = Math.min(1, Math.max(0, (ny_ - 0.35) / 0.4))
      const top = t * t * (3 - 2 * t)
      // crease shade: how much ground there is just outside the surface
      const ox = Math.round(fx + normal[v * 3]! * k * 0.6)
      const oy = Math.round(fy + ny_ * k * 0.6)
      const oz = Math.round(fz + normal[v * 3 + 2]! * k * 0.6)
      const around = ox >= 0 && oy >= 0 && oz >= 0 && ox < nx && oy < ny && oz < nz ? solid[idx(ox, oy, oz)]! : 0
      const shade = 1 - r.ao * Math.min(1, Math.max(0, (around - 0.08) * 2.2))
      const slots = top >= 0.5 ? table.detailTop : table.detailSide
      for (let m = 0; m < 2; m++) {
        const b = m === 0 ? pair.lo : pair.hi
        const out = m === 0 ? color : color2
        let cr = colorOf(table.sideColor, b, 0) * (1 - top) + colorOf(table.topColor, b, 0) * top
        let cg = colorOf(table.sideColor, b, 1) * (1 - top) + colorOf(table.topColor, b, 1) * top
        let cb = colorOf(table.sideColor, b, 2) * (1 - top) + colorOf(table.topColor, b, 2) * top
        if (tint && top > 0 && b < table.tint!.length && table.tint![b] === 1) {
          const [tr, tg, tb] = tintAt(tint, tint.origin[0] + px - pad, tint.origin[1] + pz - pad)
          cr *= 1 + (tr - 1) * top
          cg *= 1 + (tg - 1) * top
          cb *= 1 + (tb - 1) * top
        }
        out[v * 3] = cr * shade
        out[v * 3 + 1] = cg * shade
        out[v * 3 + 2] = cb * shade
        const slot = slots && b < slots.length ? slots[b]! : -1
        if (m === 0) detail[v] = slot
        else {
          mat2[v * 2] = slot
          mat2[v * 2 + 1] = pair.t
        }
      }
    }
    return liquid
      ? { position, normal, uv: none(), tile: none(), color, detail, wetness, index: new Uint32Array(nets.index) }
      : { position, normal, uv: none(), tile: none(), color, detail, color2, mat2, wetness, index: new Uint32Array(nets.index) }
  }
  return { opaque: build(ground, false), transparent: build(waterNets, true) }
}

function emptyBuffers(): MeshBuffers {
  return { position: none(), normal: none(), uv: none(), tile: none(), color: none(), detail: none(), index: new Uint32Array(0) }
}
