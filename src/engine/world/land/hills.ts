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

function isSlice(src: HillField | HillSlice): src is HillSlice {
  return 'ox' in src
}

/** Sample a vertex height at integer world coordinates (0 outside the grid/slice). */
function vertexAt(src: HillField | HillSlice, vx: number, vz: number): number {
  if (isSlice(src)) {
    const lx = vx - src.ox
    const lz = vz - src.oz
    if (lx < 0 || lz < 0 || lx >= src.w || lz >= src.d) return 0
    return src.heights[lx + lz * src.w]!
  }
  if (vx < 0 || vz < 0 || vx > src.sizeX || vz > src.sizeZ) return 0
  return src.heights[vx + vz * (src.sizeX + 1)]!
}

/** Uniform cubic B-spline basis values and derivatives at t ∈ [0, 1]. */
function bsplineX(t: number): [number, number, number, number] {
  const mt = 1 - t
  const t2 = t * t
  const t3 = t2 * t
  return [(mt * mt * mt) / 6, (3 * t3 - 6 * t2 + 4) / 6, (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, t3 / 6]
}

function dbsplineX(t: number): [number, number, number, number] {
  const mt = 1 - t
  const t2 = t * t
  return [-(mt * mt) / 2, (3 * t2 - 4 * t) / 2, (-3 * t2 + 2 * t + 1) / 2, t2 / 2]
}

/** Sample C2-continuous hill height at world (wx, wz). */
export function sampleHill(src: HillField | HillSlice, wx: number, wz: number): number {
  const ix = Math.floor(wx)
  const iz = Math.floor(wz)
  const bx = bsplineX(wx - ix)
  const bz = bsplineX(wz - iz)
  let h = 0
  for (let dz = 0; dz < 4; dz++) {
    const wzv = bz[dz]!
    const vz = iz + dz - 1
    let row = 0
    for (let dx = 0; dx < 4; dx++) row += bx[dx]! * vertexAt(src, ix + dx - 1, vz)
    h += wzv * row
  }
  return h
}

/** Sample C2-continuous hill height and analytical gradient (dh/dx, dh/dz) at world (wx, wz). */
export function sampleHillAndGrad(src: HillField | HillSlice, wx: number, wz: number, out: HillSample): HillSample {
  const ix = Math.floor(wx)
  const iz = Math.floor(wz)
  const tx = wx - ix
  const tz = wz - iz
  const bx = bsplineX(tx)
  const dbx = dbsplineX(tx)
  const bz = bsplineX(tz)
  const dbz = dbsplineX(tz)
  let h = 0
  let gx = 0
  let gz = 0
  for (let dz = 0; dz < 4; dz++) {
    const vz = iz + dz - 1
    let row = 0
    let drow = 0
    for (let dx = 0; dx < 4; dx++) {
      const v = vertexAt(src, ix + dx - 1, vz)
      row += bx[dx]! * v
      drow += dbx[dx]! * v
    }
    h += bz[dz]! * row
    gx += bz[dz]! * drow
    gz += dbz[dz]! * row
  }
  out.h = h
  out.gx = gx
  out.gz = gz
  return out
}
