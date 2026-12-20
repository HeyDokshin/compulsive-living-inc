/**
 * Gentle, smooth, walkable small hills (~1/3 terrace height, zero three.js):
 * built once per island/layout from water distance, building/deck pads, Poisson-spaced sculpted
 * elliptical knoll domes blended with smooth-max, and contrast-stretched rolling relief.
 * Sliced per chunk for the mesher worker and sampled with a uniform cubic B-spline so height
 * and normals are C2-continuous across cell and chunk boundaries.
 */
import { valueNoise } from '../mesher/mesher'

export interface HillParams {
  /** Peak height above block tops (blocks; ~0.67 = 1/3 of a 2-block terrace). */
  height: number
  /** Noise frequency (per block); inversely sets typical knoll radius. */
  scale: number
  /** Share of open land sculpted into small hills (0…1). */
  coverage: number
  /** World seed so every island gets a distinct layout of small hills. */
  seed: number
}

/** Axis-aligned flat pad in world cell coordinates [x0, x1) × [z0, z1). */
export interface HillPad {
  x0: number
  z0: number
  x1: number
  z1: number
  /** Flat margin around the pad (default 1.5 for buildings; >= 1.0 keeps the 4-tap B-spline strictly 0 inside the footprint, e.g. 1.0 for bridges/decks). */
  margin?: number
  /** Smooth blend apron width outside the margin (default 3.5; e.g. 2.2 for bridges/decks). */
  apron?: number
}

/** Full-island vertex height grid of size (sizeX + 1) × (sizeZ + 1) at integer world coords. */
export interface HillField {
  readonly sizeX: number
  readonly sizeZ: number
  readonly heights: Float32Array
}

/** Compact padded chunk subgrid for transferring into the land mesher / Web Worker. */
export interface HillSlice {
  readonly ox: number
  readonly oz: number
  readonly w: number
  readonly d: number
  readonly heights: Float32Array
}

export interface HillSample {
  h: number
  gx: number
  gz: number
}

/** Pad vertices around a chunk so the 4-tap cubic B-spline matches across chunk borders (LAND_PAD + 1). */
export const HILL_SLICE_PAD = 4

const WATER_FLAT = 2.0
const WATER_FADE = 5.5
const PAD_MARGIN = 1.5
const PAD_APRON = 3.5

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)

const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Smooth maximum for organic hill saddles without sharp creases or overshoots. */
const smax = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.max(a, b) + h * h * k * 0.25
}

/** Self-contained deterministic PRNG (zero external dependencies). */
function makeRng(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Knoll {
  cx: number
  cz: number
  rx: number
  rz: number
  invRx: number
  invRz: number
  cosA: number
  sinA: number
  peak: number
  bound: number
}

/** Build the smooth hill height field for an island. Strictly 0 at world borders, water, and pads. */
export function buildHillField(opts: {
  sizeX: number
  sizeZ: number
  isWater: (x: number, z: number) => boolean
  pads?: readonly HillPad[]
  params: HillParams
}): HillField {
  const { sizeX, sizeZ, isWater, pads, params } = opts
  const W = sizeX + 1
  const D = sizeZ + 1
  const n = W * D
  const heights = new Float32Array(n)
  if (params.height <= 0 || sizeX <= 0 || sizeZ <= 0) return { sizeX, sizeZ, heights }

  // 1. Distance from each vertex to water or the world border (two-pass Chamfer transform).
  const waterDist = new Float32Array(n).fill(8)
  const cellWater = (cx: number, cz: number): boolean => {
    if (cx < 0 || cz < 0 || cx >= sizeX || cz >= sizeZ) return true
    return isWater(cx, cz)
  }
  for (let vz = 0; vz < D; vz++) {
    for (let vx = 0; vx < W; vx++) {
      const i = vx + vz * W
      if (
        vx === 0 ||
        vz === 0 ||
        vx === sizeX ||
        vz === sizeZ ||
        cellWater(vx - 1, vz - 1) ||
        cellWater(vx, vz - 1) ||
        cellWater(vx - 1, vz) ||
        cellWater(vx, vz)
      ) {
        waterDist[i] = 0
      }
    }
  }
  for (let vz = 0; vz < D; vz++) {
    for (let vx = 0; vx < W; vx++) {
      const i = vx + vz * W
      let d = waterDist[i]!
      if (d === 0) continue
      if (vx > 0) d = Math.min(d, waterDist[i - 1]! + 1)
      if (vz > 0) {
        d = Math.min(d, waterDist[i - W]! + 1)
        if (vx > 0) d = Math.min(d, waterDist[i - W - 1]! + Math.SQRT2)
        if (vx < sizeX) d = Math.min(d, waterDist[i - W + 1]! + Math.SQRT2)
      }
      waterDist[i] = d
    }
  }
  for (let vz = D - 1; vz >= 0; vz--) {
    for (let vx = W - 1; vx >= 0; vx--) {
      const i = vx + vz * W
      let d = waterDist[i]!
      if (d === 0) continue
      if (vx < sizeX) d = Math.min(d, waterDist[i + 1]! + 1)
      if (vz < sizeZ) {
        d = Math.min(d, waterDist[i + W]! + 1)
        if (vx < sizeX) d = Math.min(d, waterDist[i + W + 1]! + Math.SQRT2)
        if (vx > 0) d = Math.min(d, waterDist[i + W - 1]! + Math.SQRT2)
      }
      waterDist[i] = d
    }
  }

  // 2. Building / deck pad flattening mask (exact 0 inside each footprint + margin, smoothly blended out).
  const padMask = new Float32Array(n).fill(1)
  if (pads?.length) {
    for (const pad of pads) {
      const margin = pad.margin ?? PAD_MARGIN
      const apron = pad.apron ?? PAD_APRON
      const x0 = pad.x0 - margin
      const z0 = pad.z0 - margin
      const x1 = pad.x1 + margin
      const z1 = pad.z1 + margin
      const minX = Math.max(0, Math.floor(x0 - apron))
      const maxX = Math.min(sizeX, Math.ceil(x1 + apron))
      const minZ = Math.max(0, Math.floor(z0 - apron))
      const maxZ = Math.min(sizeZ, Math.ceil(z1 + apron))
      for (let vz = minZ; vz <= maxZ; vz++) {
        for (let vx = minX; vx <= maxX; vx++) {
          const dx = Math.max(x0 - vx, 0, vx - x1)
          const dz = Math.max(z0 - vz, 0, vz - z1)
          const d = Math.hypot(dx, dz)
          if (d >= apron) continue
          const i = vx + vz * W
          const f = apron > 0 ? smoothstep(0, apron, d) : 0
          if (f < padMask[i]!) padMask[i] = f
        }
      }
    }
  }

  // 3. Poisson-spaced sculpted elliptical knoll domes + contrast-stretched gentle rolling relief.
  const seed = params.seed | 0
  const rng = makeRng(seed ^ 0x9e3779b1)
  const scale = params.scale
  const coverage = clamp(params.coverage, 0.05, 1)
  const s0 = seed ^ 103
  const s1 = seed ^ 211
  const sw0 = seed ^ 419
  const sw1 = seed ^ 523

  // Collect inland vertices eligible to seed knolls (full height away from shorelines).
  const inland: number[] = []
  for (let vz = 0; vz < D; vz++) {
    for (let vx = 0; vx < W; vx++) {
      const i = vx + vz * W
      if (waterDist[i]! >= WATER_FADE) inland.push(i)
    }
  }

  const baseRadius = clamp(0.45 / Math.max(0.01, scale), 5.5, 16)
  const targetKnolls = inland.length > 64 ? clamp(Math.round(coverage * (inland.length / (baseRadius * baseRadius * 2.4))), 4, 28) : 0
  const minSpacing = baseRadius * (1.25 - 0.35 * coverage)
  const minSpacingSq = minSpacing * minSpacing
  const knolls: Knoll[] = []

  if (targetKnolls > 0) {
    const maxTries = targetKnolls * 40
    for (let tries = 0; tries < maxTries && knolls.length < targetKnolls; tries++) {
      const vi = inland[Math.floor(rng() * inland.length)]!
      const cx = vi % W
      const cz = (vi / W) | 0
      let tooClose = false
      for (const k of knolls) {
        const dx = cx - k.cx
        const dz = cz - k.cz
        if (dx * dx + dz * dz < minSpacingSq) {
          tooClose = true
          break
        }
      }
      if (tooClose) continue
      const rx = baseRadius * (0.72 + rng() * 0.56)
      const rz = rx * (0.74 + rng() * 0.52)
      const angle = rng() * Math.PI * 2
      const peak = params.height * (0.78 + rng() * 0.22)
      knolls.push({
        cx,
        cz,
        rx,
        rz,
        invRx: 1 / rx,
        invRz: 1 / rz,
        cosA: Math.cos(angle),
        sinA: Math.sin(angle),
        peak,
        bound: Math.max(rx, rz) + 4,
      })
    }
  }

  const raw = new Float32Array(n)
  const smaxKnoll = params.height * 0.16
  const smaxRoll = params.height * 0.12
  for (let vz = 0; vz < D; vz++) {
    for (let vx = 0; vx < W; vx++) {
      const i = vx + vz * W
      const wd = waterDist[i]!
      const pm = padMask[i]!
      if (wd <= WATER_FLAT || pm <= 0) continue

      const wx = vx + (valueNoise(vx * scale * 1.1, vz * scale * 1.1, sw0) - 0.5) * 3.6
      const wz = vz + (valueNoise(vx * scale * 1.1, vz * scale * 1.1, sw1) - 0.5) * 3.6

      // Sculpted elliptical knoll domes blended with smooth-max for soft saddles.
      let knollH = 0
      for (let ki = 0; ki < knolls.length; ki++) {
        const k = knolls[ki]!
        const dx = wx - k.cx
        const dz = wz - k.cz
        if (Math.abs(dx) > k.bound || Math.abs(dz) > k.bound) continue
        const lx = dx * k.cosA + dz * k.sinA
        const lz = -dx * k.sinA + dz * k.cosA
        const d = Math.hypot(lx * k.invRx, lz * k.invRz)
        if (d >= 1) continue
        // Quintic smooth dome: zero slope at both foot (d=1) and crown (d=0).
        const q = 1 - d * d * d * (d * (d * 6 - 15) + 10)
        const h = k.peak * q
        knollH = knollH === 0 ? h : Math.min(params.height, smax(knollH, h, smaxKnoll))
      }

      // Contrast-stretched gentle rolling relief between knolls.
      const n1 = valueNoise(wx * scale * 1.15, wz * scale * 1.15, s0)
      const n2 = valueNoise(wx * scale * 2.2 + 13.7, wz * scale * 2.2 - 9.3, s1)
      const roll = clamp((n1 * 0.72 + n2 * 0.28 - 0.34) / 0.38, 0, 1)
      const rollH = params.height * 0.28 * coverage * (roll * roll * (3 - 2 * roll))

      const combined = Math.min(params.height, smax(knollH, rollH, smaxRoll))
      const wf = smoothstep(WATER_FLAT, WATER_FADE, wd)
      raw[i] = combined * wf * pm
    }
  }

  // 4. One 3×3 Gaussian smoothing pass, preserving strict 0 at water/border and pads.
  for (let vz = 0; vz < D; vz++) {
    for (let vx = 0; vx < W; vx++) {
      const i = vx + vz * W
      if (waterDist[i]! <= WATER_FLAT || padMask[i] === 0) continue
      let sum = 0
      for (let dz = -1; dz <= 1; dz++) {
        const nz = vz + dz
        if (nz < 0 || nz >= D) continue
        const wy = dz === 0 ? 2 : 1
        const row = nz * W
        for (let dx = -1; dx <= 1; dx++) {
          const nx = vx + dx
          if (nx < 0 || nx >= W) continue
          const wx = dx === 0 ? 2 : 1
          sum += raw[row + nx]! * wx * wy
        }
      }
      heights[i] = sum / 16
    }
  }

  return { sizeX, sizeZ, heights }
}

/** Extract a padded subgrid around chunk (cx, cz) for worker transfer. Always allocates a fresh buffer. */
export function sliceHillField(field: HillField, cx: number, cz: number, sx: number, sz: number, pad = HILL_SLICE_PAD): HillSlice {
  const ox = cx * sx - pad
  const oz = cz * sz - pad
  const w = sx + 2 * pad + 1
  const d = sz + 2 * pad + 1
  const heights = new Float32Array(w * d)
  const FW = field.sizeX + 1
  for (let lz = 0; lz < d; lz++) {
    const vz = oz + lz
    if (vz < 0 || vz > field.sizeZ) continue
    const srcRow = vz * FW
    const dstRow = lz * w
    for (let lx = 0; lx < w; lx++) {
      const vx = ox + lx
      if (vx < 0 || vx > field.sizeX) continue
      heights[dstRow + lx] = field.heights[srcRow + vx]!
    }
  }
  return { ox, oz, w, d, heights }
}

/** Sample C2-continuous hill height at world (wx, wz). */
export function sampleHill(src: HillField | HillSlice, wx: number, wz: number): number {
  const slice = 'ox' in src
  const ox = slice ? src.ox : 0
  const oz = slice ? src.oz : 0
  const w = slice ? src.w : src.sizeX + 1
  const d = slice ? src.d : src.sizeZ + 1
  const heights = src.heights

  const ix = Math.floor(wx)
  const iz = Math.floor(wz)
  const tx = wx - ix
  const tz = wz - iz

  const mtx = 1 - tx
  const tx2 = tx * tx
  const tx3 = tx2 * tx
  const bx0 = (mtx * mtx * mtx) / 6
  const bx1 = (3 * tx3 - 6 * tx2 + 4) / 6
  const bx2 = (-3 * tx3 + 3 * tx2 + 3 * tx + 1) / 6
  const bx3 = tx3 / 6

  const mtz = 1 - tz
  const tz2 = tz * tz
  const tz3 = tz2 * tz
  const bz0 = (mtz * mtz * mtz) / 6
  const bz1 = (3 * tz3 - 6 * tz2 + 4) / 6
  const bz2 = (-3 * tz3 + 3 * tz2 + 3 * tz + 1) / 6
  const bz3 = tz3 / 6

  const lx0 = ix - 1 - ox
  const lz0 = iz - 1 - oz
  if (lx0 >= 0 && lx0 + 3 < w && lz0 >= 0 && lz0 + 3 < d) {
    const r0 = lz0 * w + lx0
    const r1 = r0 + w
    const r2 = r1 + w
    const r3 = r2 + w
    return (
      bz0 * (bx0 * heights[r0]! + bx1 * heights[r0 + 1]! + bx2 * heights[r0 + 2]! + bx3 * heights[r0 + 3]!) +
      bz1 * (bx0 * heights[r1]! + bx1 * heights[r1 + 1]! + bx2 * heights[r1 + 2]! + bx3 * heights[r1 + 3]!) +
      bz2 * (bx0 * heights[r2]! + bx1 * heights[r2 + 1]! + bx2 * heights[r2 + 2]! + bx3 * heights[r2 + 3]!) +
      bz3 * (bx0 * heights[r3]! + bx1 * heights[r3 + 1]! + bx2 * heights[r3 + 2]! + bx3 * heights[r3 + 3]!)
    )
  }

  let h = 0
  for (let dz = 0; dz < 4; dz++) {
    const lz = lz0 + dz
    if (lz < 0 || lz >= d) continue
    const wzv = dz === 0 ? bz0 : dz === 1 ? bz1 : dz === 2 ? bz2 : bz3
    const row = lz * w
    let rowSum = 0
    for (let dx = 0; dx < 4; dx++) {
      const lx = lx0 + dx
      if (lx < 0 || lx >= w) continue
      const wxv = dx === 0 ? bx0 : dx === 1 ? bx1 : dx === 2 ? bx2 : bx3
      rowSum += wxv * heights[row + lx]!
    }
    h += wzv * rowSum
  }
  return h
}

/** Sample C2-continuous hill height and analytical gradient (dh/dx, dh/dz) at world (wx, wz). */
export function sampleHillAndGrad(src: HillField | HillSlice, wx: number, wz: number, out: HillSample): HillSample {
  const slice = 'ox' in src
  const ox = slice ? src.ox : 0
  const oz = slice ? src.oz : 0
  const w = slice ? src.w : src.sizeX + 1
  const d = slice ? src.d : src.sizeZ + 1
  const heights = src.heights

  const ix = Math.floor(wx)
  const iz = Math.floor(wz)
  const tx = wx - ix
  const tz = wz - iz

  const mtx = 1 - tx
  const tx2 = tx * tx
  const tx3 = tx2 * tx
  const bx0 = (mtx * mtx * mtx) / 6
  const bx1 = (3 * tx3 - 6 * tx2 + 4) / 6
  const bx2 = (-3 * tx3 + 3 * tx2 + 3 * tx + 1) / 6
  const bx3 = tx3 / 6
  const dbx0 = -(mtx * mtx) / 2
  const dbx1 = (3 * tx2 - 4 * tx) / 2
  const dbx2 = (-3 * tx2 + 2 * tx + 1) / 2
  const dbx3 = tx2 / 2

  const mtz = 1 - tz
  const tz2 = tz * tz
  const tz3 = tz2 * tz
  const bz0 = (mtz * mtz * mtz) / 6
  const bz1 = (3 * tz3 - 6 * tz2 + 4) / 6
  const bz2 = (-3 * tz3 + 3 * tz2 + 3 * tz + 1) / 6
  const bz3 = tz3 / 6
  const dbz0 = -(mtz * mtz) / 2
  const dbz1 = (3 * tz2 - 4 * tz) / 2
  const dbz2 = (-3 * tz2 + 2 * tz + 1) / 2
  const dbz3 = tz2 / 2

  const lx0 = ix - 1 - ox
  const lz0 = iz - 1 - oz
  if (lx0 >= 0 && lx0 + 3 < w && lz0 >= 0 && lz0 + 3 < d) {
    const r0 = lz0 * w + lx0
    const r1 = r0 + w
    const r2 = r1 + w
    const r3 = r2 + w
    const v00 = heights[r0]!
    const v01 = heights[r0 + 1]!
    const v02 = heights[r0 + 2]!
    const v03 = heights[r0 + 3]!
    const row0 = bx0 * v00 + bx1 * v01 + bx2 * v02 + bx3 * v03
    const drow0 = dbx0 * v00 + dbx1 * v01 + dbx2 * v02 + dbx3 * v03

    const v10 = heights[r1]!
    const v11 = heights[r1 + 1]!
    const v12 = heights[r1 + 2]!
    const v13 = heights[r1 + 3]!
    const row1 = bx0 * v10 + bx1 * v11 + bx2 * v12 + bx3 * v13
    const drow1 = dbx0 * v10 + dbx1 * v11 + dbx2 * v12 + dbx3 * v13

    const v20 = heights[r2]!
    const v21 = heights[r2 + 1]!
    const v22 = heights[r2 + 2]!
    const v23 = heights[r2 + 3]!
    const row2 = bx0 * v20 + bx1 * v21 + bx2 * v22 + bx3 * v23
    const drow2 = dbx0 * v20 + dbx1 * v21 + dbx2 * v22 + dbx3 * v23

    const v30 = heights[r3]!
    const v31 = heights[r3 + 1]!
    const v32 = heights[r3 + 2]!
    const v33 = heights[r3 + 3]!
    const row3 = bx0 * v30 + bx1 * v31 + bx2 * v32 + bx3 * v33
    const drow3 = dbx0 * v30 + dbx1 * v31 + dbx2 * v32 + dbx3 * v33

    out.h = bz0 * row0 + bz1 * row1 + bz2 * row2 + bz3 * row3
    out.gx = bz0 * drow0 + bz1 * drow1 + bz2 * drow2 + bz3 * drow3
    out.gz = dbz0 * row0 + dbz1 * row1 + dbz2 * row2 + dbz3 * row3
    return out
  }

  let h = 0
  let gx = 0
  let gz = 0
  for (let dz = 0; dz < 4; dz++) {
    const lz = lz0 + dz
    if (lz < 0 || lz >= d) continue
    const row = lz * w
    let rowSum = 0
    let drowSum = 0
    for (let dx = 0; dx < 4; dx++) {
      const lx = lx0 + dx
      if (lx < 0 || lx >= w) continue
      const v = heights[row + lx]!
      const wxv = dx === 0 ? bx0 : dx === 1 ? bx1 : dx === 2 ? bx2 : bx3
      const dwxv = dx === 0 ? dbx0 : dx === 1 ? dbx1 : dx === 2 ? dbx2 : dbx3
      rowSum += wxv * v
      drowSum += dwxv * v
    }
    const wzv = dz === 0 ? bz0 : dz === 1 ? bz1 : dz === 2 ? bz2 : bz3
    const dwzv = dz === 0 ? dbz0 : dz === 1 ? dbz1 : dz === 2 ? dbz2 : dbz3
    h += wzv * rowSum
    gx += wzv * drowSum
    gz += dwzv * rowSum
  }
  out.h = h
  out.gx = gx
  out.gz = gz
  return out
}
