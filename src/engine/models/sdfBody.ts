/**
 * Smooth plush meshes from Signed Distance Field (SDF) primitives (pure, no three.js):
 * ellipsoids, tapered capsules, rounded boxes, capped cones and rings blended with polynomial smooth-min
 * and turned into watertight smooth meshes via Surface Nets. Normals are computed from the exact
 * SDF gradient so heads, bodies, limbs, muzzles, ears, and held tools have zero voxel stair-steps.
 *
 * Coordinates are in voxel units (matching `layers` & rig `pivot`/`at`), so existing animations,
 * palette overrides, face decals, fur shells, fabric weaves, and saves stay 100% compatible.
 */
import { surfaceNets } from './surfaceNets'
import type { SmoothGeometry } from './smoothMesh'
import type { VoxelModel } from './voxelModel'

export type Vec3 = readonly [number, number, number]

export interface SdfBase {
  /** Palette character (must exist in the model's `palette` to color vertices and drive fur/fabric). */
  key: string
  /** Smooth union ('union', default) or smooth carve ('sub'). */
  op?: 'union' | 'sub'
  /** Smooth blend radius in voxels (0 = crisp seam, 0.5…1.5 = soft plush blend). */
  k?: number
  /** Optional Euler rotation in degrees [rx, ry, rz] (around the primitive's center `at`). */
  rot?: Vec3
}

export interface SdfEllipsoid extends SdfBase {
  kind: 'ellipsoid'
  at: Vec3
  r: Vec3
}

export interface SdfCapsule extends SdfBase {
  kind: 'capsule'
  a: Vec3
  b: Vec3
  r: number
  /** Optional end radius at `b` for tapered limbs, muzzles, or ears. */
  r2?: number
}

export interface SdfBox extends SdfBase {
  kind: 'box'
  at: Vec3
  /** Half-extents [hx, hy, hz]. */
  r: Vec3
  /** Corner rounding radius (voxels). */
  round?: number
}

export interface SdfCone extends SdfBase {
  kind: 'cone'
  a: Vec3
  b: Vec3
  ra: number
  rb: number
}

/** A round wire bent into a circle about z (turned with `rot`): the rim of glasses, a hoop. */
export interface SdfRing extends SdfBase {
  kind: 'ring'
  at: Vec3
  /** The circle's radius, to the middle of the wire. */
  r: number
  /** The wire's own radius. */
  wire: number
}

export type SdfPrim = SdfEllipsoid | SdfCapsule | SdfBox | SdfCone | SdfRing

export interface SdfDef {
  /** Sampling resolution (samples per voxel, default 2.2). Higher = smoother, more triangles. */
  res?: number
  /** Extra padding around the primitive bounding box (voxels, default 0.8). */
  pad?: number
  /** Ordered list of SDF primitives. */
  shapes: readonly SdfPrim[]
}

/** Precomputed primitive with optional inverse 3x3 rotation matrix and palette index. */
interface CompiledPrim {
  prim: SdfPrim
  colorIdx: number
  k: number
  sub: boolean
  /** Inverse rotation matrix (row-major 9 floats) if `rot` is specified. */
  inv?: Float32Array
  /** Axis-aligned bounding box [x0, y0, z0, x1, y1, z1]. */
  minX: number
  minY: number
  minZ: number
  maxX: number
  maxY: number
  maxZ: number
}

const DEG = Math.PI / 180

function invEuler(rot: Vec3): Float32Array {
  const cx = Math.cos(rot[0] * DEG)
  const sx = Math.sin(rot[0] * DEG)
  const cy = Math.cos(rot[1] * DEG)
  const sy = Math.sin(rot[1] * DEG)
  const cz = Math.cos(rot[2] * DEG)
  const sz = Math.sin(rot[2] * DEG)
  // R = Rz * Ry * Rx; inverse is transpose R^T
  const r00 = cy * cz
  const r01 = cz * sx * sy - cx * sz
  const r02 = cx * cz * sy + sx * sz
  const r10 = cy * sz
  const r11 = cx * cz + sx * sy * sz
  const r12 = -cz * sx + cx * sy * sz
  const r20 = -sy
  const r21 = cy * sx
  const r22 = cx * cy
  return new Float32Array([r00, r10, r20, r01, r11, r21, r02, r12, r22])
}

function compile(shapes: readonly SdfPrim[], chars: readonly string[]): CompiledPrim[] {
  const out: CompiledPrim[] = []
  for (const prim of shapes) {
    const ci = chars.indexOf(prim.key)
    const colorIdx = ci >= 0 ? ci + 1 : 1
    const k = Math.max(0, prim.k ?? 0.5)
    const sub = prim.op === 'sub'
    const inv = prim.rot && (prim.rot[0] !== 0 || prim.rot[1] !== 0 || prim.rot[2] !== 0) ? invEuler(prim.rot) : undefined
    let minX = 0
    let minY = 0
    let minZ = 0
    let maxX = 0
    let maxY = 0
    let maxZ = 0
    if (prim.kind === 'ellipsoid' || prim.kind === 'box') {
      const m = prim.kind === 'box' ? (prim.round ?? 0) : 0
      const rx = prim.r[0] + m
      const ry = prim.r[1] + m
      const rz = prim.r[2] + m
      const rad = inv ? Math.hypot(rx, ry, rz) : 0
      minX = prim.at[0] - (inv ? rad : rx)
      maxX = prim.at[0] + (inv ? rad : rx)
      minY = prim.at[1] - (inv ? rad : ry)
      maxY = prim.at[1] + (inv ? rad : ry)
      minZ = prim.at[2] - (inv ? rad : rz)
      maxZ = prim.at[2] + (inv ? rad : rz)
    } else if (prim.kind === 'ring') {
      const r = prim.r + prim.wire
      const z = inv ? r : prim.wire
      minX = prim.at[0] - r
      maxX = prim.at[0] + r
      minY = prim.at[1] - r
      maxY = prim.at[1] + r
      minZ = prim.at[2] - z
      maxZ = prim.at[2] + z
    } else if (prim.kind === 'capsule') {
      const r = Math.max(prim.r, prim.r2 ?? prim.r)
      minX = Math.min(prim.a[0], prim.b[0]) - r
      maxX = Math.max(prim.a[0], prim.b[0]) + r
      minY = Math.min(prim.a[1], prim.b[1]) - r
      maxY = Math.max(prim.a[1], prim.b[1]) + r
      minZ = Math.min(prim.a[2], prim.b[2]) - r
      maxZ = Math.max(prim.a[2], prim.b[2]) + r
    } else {
      const r = Math.max(prim.ra, prim.rb)
      minX = Math.min(prim.a[0], prim.b[0]) - r
      maxX = Math.max(prim.a[0], prim.b[0]) + r
      minY = Math.min(prim.a[1], prim.b[1]) - r
      maxY = Math.max(prim.a[1], prim.b[1]) + r
      minZ = Math.min(prim.a[2], prim.b[2]) - r
      maxZ = Math.max(prim.a[2], prim.b[2]) + r
    }
    out.push({ prim, colorIdx, k, sub, inv, minX, minY, minZ, maxX, maxY, maxZ })
  }
  return out
}

/** Signed distance to one primitive (< 0 inside). */
function primSd(cp: CompiledPrim, x: number, y: number, z: number): number {
  const p = cp.prim
  if (p.kind === 'ellipsoid') {
    let lx = x - p.at[0]
    let ly = y - p.at[1]
    let lz = z - p.at[2]
    if (cp.inv) {
      const m = cp.inv
      const tx = m[0]! * lx + m[1]! * ly + m[2]! * lz
      const ty = m[3]! * lx + m[4]! * ly + m[5]! * lz
      lz = m[6]! * lx + m[7]! * ly + m[8]! * lz
      lx = tx
      ly = ty
    }
    const rx = Math.max(1e-4, p.r[0])
    const ry = Math.max(1e-4, p.r[1])
    const rz = Math.max(1e-4, p.r[2])
    const k0 = Math.hypot(lx / rx, ly / ry, lz / rz)
    if (k0 < 1e-6) return -Math.min(rx, ry, rz)
    const k1 = Math.hypot(lx / (rx * rx), ly / (ry * ry), lz / (rz * rz))
    return (k0 * (k0 - 1)) / k1
  }
  if (p.kind === 'box') {
    let lx = x - p.at[0]
    let ly = y - p.at[1]
    let lz = z - p.at[2]
    if (cp.inv) {
      const m = cp.inv
      const tx = m[0]! * lx + m[1]! * ly + m[2]! * lz
      const ty = m[3]! * lx + m[4]! * ly + m[5]! * lz
      lz = m[6]! * lx + m[7]! * ly + m[8]! * lz
      lx = tx
      ly = ty
    }
    const rd = p.round ?? 0
    const qx = Math.abs(lx) - Math.max(0, p.r[0] - rd)
    const qy = Math.abs(ly) - Math.max(0, p.r[1] - rd)
    const qz = Math.abs(lz) - Math.max(0, p.r[2] - rd)
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - rd
  }
  if (p.kind === 'ring') {
    let lx = x - p.at[0]
    let ly = y - p.at[1]
    let lz = z - p.at[2]
    if (cp.inv) {
      const m = cp.inv
      const tx = m[0]! * lx + m[1]! * ly + m[2]! * lz
      const ty = m[3]! * lx + m[4]! * ly + m[5]! * lz
      lz = m[6]! * lx + m[7]! * ly + m[8]! * lz
      lx = tx
      ly = ty
    }
    return Math.hypot(Math.hypot(lx, ly) - p.r, lz) - p.wire
  }
  if (p.kind === 'capsule') {
    const pax = x - p.a[0]
    const pay = y - p.a[1]
    const paz = z - p.a[2]
    const bax = p.b[0] - p.a[0]
    const bay = p.b[1] - p.a[1]
    const baz = p.b[2] - p.a[2]
    const ba2 = bax * bax + bay * bay + baz * baz
    const h = ba2 > 1e-8 ? Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / ba2)) : 0
    const dx = pax - bax * h
    const dy = pay - bay * h
    const dz = paz - baz * h
    const r = p.r2 !== undefined ? p.r + (p.r2 - p.r) * h : p.r
    return Math.hypot(dx, dy, dz) - r
  }
  // capped rounded cone between a (radius ra) and b (radius rb)
  const bax = p.b[0] - p.a[0]
  const bay = p.b[1] - p.a[1]
  const baz = p.b[2] - p.a[2]
  const l2 = bax * bax + bay * bay + baz * baz
  if (l2 < 1e-8) return Math.hypot(x - p.a[0], y - p.a[1], z - p.a[2]) - Math.max(p.ra, p.rb)
  const rr = p.ra - p.rb
  const a2 = l2 - rr * rr
  const il2 = 1 / l2
  const pax = x - p.a[0]
  const pay = y - p.a[1]
  const paz = z - p.a[2]
  const yProj = pax * bax + pay * bay + paz * baz
  const zProj = yProj - l2
  const tx = pax * l2 - bax * yProj
  const ty = pay * l2 - bay * yProj
  const tz = paz * l2 - baz * yProj
  const x2 = tx * tx + ty * ty + tz * tz
  const y2 = yProj * yProj * l2
  const z2 = zProj * zProj * l2
  const k = Math.sign(rr) * rr * rr * x2
  if (Math.sign(zProj) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - p.rb
  if (Math.sign(yProj) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - p.ra
  return (Math.sqrt(x2 * a2 * il2) + yProj * rr) * il2 - p.ra
}

/** Polynomial smooth-min (Inigo Quilez): C1-continuous organic blend. */
function smin(a: number, b: number, k: number): number {
  if (k <= 1e-5) return a < b ? a : b
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return (a < b ? a : b) - h * h * k * 0.25
}

/** Smooth subtraction: carve `b` out of `a`. */
function smaxSub(a: number, b: number, k: number): number {
  return -smin(-a, b, k)
}

/** Evaluate total signed distance of the compiled SDF at (x, y, z). */
export function evalSdf(compiled: readonly CompiledPrim[], x: number, y: number, z: number): number {
  let d = Infinity
  for (let i = 0; i < compiled.length; i++) {
    const cp = compiled[i]!
    const pd = primSd(cp, x, y, z)
    if (i === 0) d = pd
    else if (cp.sub) d = smaxSub(d, pd, cp.k)
    else d = smin(d, pd, cp.k)
  }
  return d
}

/** Later detail primitives (buttons, stripes, noses) own the surface right on them; the claim comes in over this much, so its edge is a line. */
const CLAIM = { from: 0.2, full: 0.14, by: 0.14 }

/** How near the surface point is to a primitive, with the claim of a detail (the least wins the point's colour). */
function claim(cp: CompiledPrim, i: number, x: number, y: number, z: number): number {
  const pd = primSd(cp, x, y, z)
  if (cp.k > 0.35) return pd - i * 0.002
  const own = Math.max(0, Math.min(1, (CLAIM.from - pd) / (CLAIM.from - CLAIM.full)))
  return pd - i * 0.002 - own * (CLAIM.by + i * 0.002)
}

/** Whose colour a surface point has, and whose is next to it: `share` of the neighbour's (0…½) within `width` of the line between them. */
interface ColorAt {
  own: number
  beside: number
  share: number
}
const at: ColorAt = { own: 1, beside: 1, share: 0 }

/**
 * The colour of a surface point (`at`, reused): of the additive primitive nearest to it. Near the line where two
 * colours meet it is a mix by how far off that line is, so the line runs smoothly between the vertices — told
 * apart outright, every edge of a stripe followed the grid's steps.
 */
function colorAt(compiled: readonly CompiledPrim[], x: number, y: number, z: number, width: number): ColorAt {
  at.own = 1
  let best = Infinity
  for (let i = 0; i < compiled.length; i++) {
    const cp = compiled[i]!
    if (cp.sub) continue
    const score = claim(cp, i, x, y, z)
    if (score <= best + 1e-4) {
      best = score
      at.own = cp.colorIdx
    }
  }
  at.beside = at.own
  at.share = 0
  if (width <= 0) return at
  let next = Infinity
  for (let i = 0; i < compiled.length; i++) {
    const cp = compiled[i]!
    if (cp.sub || cp.colorIdx === at.own) continue
    const score = claim(cp, i, x, y, z)
    if (score < next) {
      next = score
      at.beside = cp.colorIdx
    }
  }
  at.share = Math.max(0, 0.5 - (next - best) / (2 * width))
  return at
}

/**
 * Coarse voxelization of an SDF description so pure-SDF models (without manual ASCII `layers`)
 * automatically work with `IconRenderer`, `resolveColors`, and low-quality `blocks` fallback.
 */
export function sdfToVoxelModel(def: SdfDef, palette: Record<string, string>): VoxelModel {
  const chars = Object.keys(palette)
  const colors = ['#000000', ...chars.map((c) => palette[c]!)]
  const compiled = compile(def.shapes, chars)
  let maxX = 1
  let maxY = 1
  let maxZ = 1
  for (const cp of compiled) {
    if (cp.sub) continue
    maxX = Math.max(maxX, Math.ceil(cp.maxX))
    maxY = Math.max(maxY, Math.ceil(cp.maxY))
    maxZ = Math.max(maxZ, Math.ceil(cp.maxZ))
  }
  const sx = Math.min(48, Math.max(1, maxX))
  const sy = Math.min(48, Math.max(1, maxY))
  const sz = Math.min(48, Math.max(1, maxZ))
  const voxels = new Uint8Array(sx * sy * sz)
  for (let y = 0; y < sy; y++) {
    for (let z = 0; z < sz; z++) {
      for (let x = 0; x < sx; x++) {
        if (evalSdf(compiled, x + 0.5, y + 0.5, z + 0.5) <= 0.35) {
          voxels[x + z * sx + y * sx * sz] = colorAt(compiled, x + 0.5, y + 0.5, z + 0.5, 0).own
        }
      }
    }
  }
  return { size: [sx, sy, sz], voxels, colors }
}

/**
 * Build a smooth watertight mesh from an SDF description, centered relative to `pivot` (voxel units).
 * `resOverride` lets callers generate a coarser mesh (e.g. for fur shells).
 */
export function buildSdfGeometry(def: SdfDef, palette: Record<string, string>, pivot: readonly [number, number, number], resOverride?: number): SmoothGeometry {
  const chars = Object.keys(palette)
  const compiled = compile(def.shapes, chars)
  const empty: SmoothGeometry = {
    position: [],
    normal: [],
    colorIndex: [],
    index: [],
    min: [0, 0, 0],
    max: [0, 0, 0],
  }
  if (!compiled.length) return empty

  // Compute tight bounding box across all additive primitives + padding for smooth-min & surface nets.
  let x0 = Infinity
  let y0 = Infinity
  let z0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  let z1 = -Infinity
  for (const cp of compiled) {
    if (cp.sub) continue
    x0 = Math.min(x0, cp.minX)
    y0 = Math.min(y0, cp.minY)
    z0 = Math.min(z0, cp.minZ)
    x1 = Math.max(x1, cp.maxX)
    y1 = Math.max(y1, cp.maxY)
    z1 = Math.max(z1, cp.maxZ)
  }
  if (!Number.isFinite(x0)) return empty

  const res = Math.max(0.5, resOverride ?? def.res ?? 2.2)
  const pad = Math.max(def.pad ?? 0.8, 1.5 / res)
  x0 -= pad
  y0 -= pad
  z0 -= pad
  x1 += pad
  y1 += pad
  z1 += pad

  const nx = Math.max(4, Math.ceil((x1 - x0) * res) + 1)
  const ny = Math.max(4, Math.ceil((y1 - y0) * res) + 1)
  const nz = Math.max(4, Math.ceil((z1 - z0) * res) + 1)
  const invRes = 1 / res
  const d = new Float32Array(nx * ny * nz)

  let ptr = 0
  for (let iz = 0; iz < nz; iz++) {
    const wz = z0 + iz * invRes
    for (let iy = 0; iy < ny; iy++) {
      const wy = y0 + iy * invRes
      for (let ix = 0; ix < nx; ix++) {
        // surfaceNets treats d > iso as inside, so negate the signed distance
        d[ptr++] = -evalSdf(compiled, x0 + ix * invRes, wy, wz)
      }
    }
  }

  const nets = surfaceNets({ d, nx, ny, nz, iso: 0 })
  const out: SmoothGeometry = {
    position: [],
    normal: [],
    colorIndex: [],
    index: nets.index,
    min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity],
  }

  // Compute exact SDF gradient normals & color zones at each surface vertex.
  const eps = Math.min(0.08, 0.25 * invRes)
  const soft = Math.min(0.4, 0.8 * invRes)
  const beside: number[] = []
  const share: number[] = []
  for (let i = 0; i < nets.position.length; i += 3) {
    const vx = x0 + nets.position[i]! * invRes
    const vy = y0 + nets.position[i + 1]! * invRes
    const vz = z0 + nets.position[i + 2]! * invRes
    const px = vx - pivot[0]
    const py = vy - pivot[1]
    const pz = vz - pivot[2]
    out.position.push(px, py, pz)

    const gx = evalSdf(compiled, vx + eps, vy, vz) - evalSdf(compiled, vx - eps, vy, vz)
    const gy = evalSdf(compiled, vx, vy + eps, vz) - evalSdf(compiled, vx, vy - eps, vz)
    const gz = evalSdf(compiled, vx, vy, vz + eps) - evalSdf(compiled, vx, vy, vz - eps)
    const gl = Math.hypot(gx, gy, gz)
    if (gl > 1e-6) out.normal.push(gx / gl, gy / gl, gz / gl)
    else out.normal.push(nets.normal[i]!, nets.normal[i + 1]!, nets.normal[i + 2]!)

    const color = colorAt(compiled, vx, vy, vz, soft)
    out.colorIndex.push(color.own)
    beside.push(color.beside)
    share.push(color.share)
    if (px < out.min[0]) out.min[0] = px
    if (py < out.min[1]) out.min[1] = py
    if (pz < out.min[2]) out.min[2] = pz
    if (px > out.max[0]) out.max[0] = px
    if (py > out.max[1]) out.max[1] = py
    if (pz > out.max[2]) out.max[2] = pz
  }

  out.blend = { with: beside, share }
  return out
}
