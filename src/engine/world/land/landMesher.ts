/**
 * The island drawn as land: flat ground with a soft outline (`contour.ts`), its terraces grassy banks
 * — turf rolling over the edge, a band of earth, a foot spreading onto the ground below — and shores
 * running down under the water. Layer by layer, so it is quick and needs little of the neighbours.
 * Pure: runs in a worker and in tests.
 */
import { LIQUID_INSET, tintAt, valueNoise, type BlockTable, type MeshBuffers, type MeshOutput, type TintParams } from '../mesher/mesher'
import { edgeAt, FAR, type Edge } from './contour'
import { sampleHillAndGrad, type HillSample, type HillSlice } from './hills'
import { swellAt } from './swell'

export interface LandParams {
  /** Fine samples per block (odd). */
  subdiv: number
  /** The lip of a terrace: how far it bends down (blocks) and how wide the bend is. */
  lip: number
  lipWidth: number
  /** Light caught along the lip (0…1). */
  rim?: number
  /** A bank leans out this much per block down, and its foot spreads this far. */
  lean: number
  foot: number
  /** How far down a bank the turf hangs (share of its height, at most this many blocks). */
  turf: number
  turfMax: number
  /** Shores: the edge sinks this far, and the bed runs out this far per block down. */
  shoreDrop: number
  shoreLean: number
  /** How far (blocks) a shore is drawn off its cells: corners rounder, straight sides winding; none by default. */
  shoreWarp?: number
  /** Soft swells of the ground (`swell.ts`): how high (blocks) and how many per block; none by default. */
  swell?: number
  swellScale?: number
  /** Shade at the foot of banks (0…1). */
  ao: number
  /** How far (blocks) borders between materials wander from the block grid, and how fast they wiggle. */
  edgeWarp?: number
  edgeScale?: number
}

export interface LandInput {
  /** Volume padded by `pad` blocks across and 1 block up and down: (sx+2p) × (sy+2) × (sz+2p). */
  vol: Uint16Array
  sx: number
  sy: number
  sz: number
  pad: number
  table: BlockTable
  land: LandParams
  tint?: TintParams
  /** World X/Z of the chunk's corner (the material borders' noise continues across chunks). */
  origin?: [number, number]
  /** Optional smooth small-hills slice covering the chunk plus HILL_SLICE_PAD border. */
  hills?: HillSlice
}

/** Blocks of the neighbours a chunk reads: the material borders look furthest. */
export const LAND_PAD = 3

/** Rows of a bank's face per block. */
const ROWS = 4
/** Reach (blocks) of a block's vote for the material of the ground around it. */
const VOTE = 2
/** Deepest water measured (blocks). */
const MAX_DEPTH = 4
/** Furthest a bank may lean out (blocks): the bed under a shore, anything else. */
const SHORE_OUT = 1.3
const BANK_OUT = 0.42
/** The water runs on under the land this far (blocks): a shore's edge draws back and sinks. */
const RUN_UP = 1
/** The ground is dry this far above the water (blocks). */
const DRY = 0.7
/** Water shallower than this (blocks) thins out to nothing. */
const FILM = 0.22
/** A pit: no deeper than this (blocks), with ground on both sides of it at most this far off (cells, within `LAND_PAD`). */
const PIT_DEPTH = 1
const PIT_REACH = 2
/** What lies on a pit's edge (snow, worn earth) hangs down into it this many times shorter than over a bank. */
const PIT_SHORT = 2.5
/** Cells this near (blocks) have a say in which way a shore faces; with the half block samples reach out, within `LAND_PAD`. */
const SHORE_SAY = 2
/** Land reaches out into the corners of the water this many times further than it draws back (nobody walks there). */
const SHORE_FILL = 1.8
/** Shores' edges bend over this far (blocks). */
const SHORE_WIDTH = 0.48

class Out {
  position: number[] = []
  normal: number[] = []
  color: number[] = []
  color2: number[] = []
  detail: number[] = []
  mat2: number[] = []
  wetness: number[] = []
  bank: number[] = []
  index: number[] = []
  get count(): number {
    return this.detail.length
  }
  buffers(liquid: boolean): MeshBuffers {
    const f = (a: number[]) => new Float32Array(a)
    return {
      position: f(this.position),
      normal: f(this.normal),
      uv: f([]),
      tile: f([]),
      color: f(this.color),
      detail: f(this.detail),
      wetness: f(this.wetness),
      ...(liquid ? {} : { color2: f(this.color2), mat2: f(this.mat2), bank: f(this.bank) }),
      index: new Uint32Array(this.index),
    }
  }
}

/** Where the outline runs between two samples: the vertices there, the way out, and the shore seen softly (`softAt`). */
interface Crossing {
  top: number
  wall: number
  x: number
  z: number
  nx: number
  nz: number
  under: boolean
  soft: { nx: number; nz: number; dx: number; dz: number }
}

export function meshLand(input: LandInput): MeshOutput {
  const { vol, sx, sy, sz, pad, table, land: p } = input
  const k = Math.max(1, Math.round(p.subdiv)) | 1
  const PX = sx + 2 * pad
  const PZ = sz + 2 * pad
  const LAYER = PX * PZ
  /** Block at local coordinates (−pad … s + pad − 1); y −1 … sy. */
  const at = (x: number, y: number, z: number) => vol[x + pad + (z + pad) * PX + (y + 1) * LAYER]!
  const isLiquid = new Uint8Array(table.kind.length)
  const isSolid = new Uint8Array(table.kind.length)
  // invisible blocks (kind air in the table, e.g. room walls drawn by their owner) are not land
  for (let b = 1; b < table.kind.length; b++) {
    isLiquid[b] = table.liquid?.[b] === 1 ? 1 : 0
    isSolid[b] = !isLiquid[b] && table.kind[b] !== 0 ? 1 : 0
  }
  const solid = (x: number, y: number, z: number) => y >= -1 && y <= sy && isSolid[at(x, y, z)] === 1
  const liquid = (x: number, y: number, z: number) => y >= 0 && y < sy && isLiquid[at(x, y, z)] === 1

  /** Is the open cell shut in between ground on both sides, along one axis or the other (a dug hole, a row of them)? */
  const shut = (x: number, y: number, z: number, dx: number, dz: number): boolean => {
    for (let s = -1; s <= 1; s += 2) {
      let d = 1
      while (d <= PIT_REACH && !solid(x + dx * d * s, y, z + dz * d * s)) d++
      if (d > PIT_REACH) return false
    }
    return true
  }

  const ground = new Out()
  const water = new Out()
  const warp = p.edgeWarp ?? 0
  const ws = p.edgeScale ?? 0.4
  const ox = input.origin?.[0] ?? 0
  const oz = input.origin?.[1] ?? 0
  const swell = p.swell ?? 0
  const swellScale = p.swellScale ?? 0.2
  const tint = input.tint && input.tint.strength > 0 && table.tint ? input.tint : undefined

  // --- the layers with something to draw ---------------------------------------------------------
  let y0 = sy
  let y1 = -1
  for (let y = 0; y < sy; y++) {
    const a = (y + 1) * LAYER
    for (let i = 0; i < LAYER; i++) {
      const b = vol[a + i]!
      // ground with something other than ground over or beside it, or water
      if (b && (isLiquid[b] || (isSolid[b] && !isSolid[vol[a + i + LAYER]!]))) {
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
        break
      }
    }
  }
  // a pit's walls go down past the lowest open top
  for (let y = y0 - 1; y >= 0; y--) {
    const a = (y + 1) * LAYER
    let open = false
    let any = false
    for (let i = 0; i < LAYER; i++)
      if (isSolid[vol[a + i]!]) any = true
      else open = true
    if (!open || !any) break
    y0 = y
  }
  if (y1 < 0) return { opaque: ground.buffers(false), transparent: water.buffers(true) }

  // --- the materials -----------------------------------------------------------------------------
  const warpAt = (x: number, z: number, axis: number) =>
    (valueNoise(x * ws, z * ws, 71 + axis) - 0.5) * 1.4 + (valueNoise(x * ws * 2.9 + 5.3, z * ws * 2.9 - 1.7, 83 + axis) - 0.5) * 0.6
  const candB = new Int32Array(25)
  const candW = new Float32Array(25)
  /** The two materials of a border (lower block number first) and the share of the second (0…1). */
  const pair = { lo: 0, hi: 0, t: 0.5 }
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
  const colorOf = (arr: Float32Array | undefined, b: number, c: number) => (arr && b * 3 + c < arr.length ? arr[b * 3 + c]! : 0.8)

  // --- water round about -------------------------------------------------------------------------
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
   * the three blocks round, so a staircase of cells reads as one soft line.
   */
  const wetAt = (px: number, h: number, pz: number): void => {
    wet.under = -DRY
    wet.near = 0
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
        if (Math.abs(x - cx) <= 1 && Math.abs(z - cz) <= 1) wet.under = Math.max(wet.under, s - h)
        wet.near += (w / 9) * (1 - Math.max(0, h - s - 0.15) / 0.55)
      }
    wet.near = wet.under > 0 ? 0.5 : Math.min(0.5, wet.near)
  }

  const hills = input.hills
  const hillSample: HillSample = { h: 0, gx: 0, gz: 0 }
  const push = (px: number, py: number, pz: number, nx: number, ny: number, nz: number): number => {
    if (swell > 0 || hills) {
      // the ground rises and falls softly as a whole: its normals tilt with it
      let lift = 0
      let gx = 0
      let gz = 0
      if (swell > 0) {
        const s = swellAt(ox + px, oz + pz, swell, swellScale)
        lift += s
        gx += (swellAt(ox + px + 0.1, oz + pz, swell, swellScale) - s) / 0.1
        gz += (swellAt(ox + px, oz + pz + 0.1, swell, swellScale) - s) / 0.1
      }
      if (hills) {
        sampleHillAndGrad(hills, ox + px, oz + pz, hillSample)
        lift += hillSample.h
        gx += hillSample.gx
        gz += hillSample.gz
      }
      py += lift
      nx -= gx * ny
      nz -= gz * ny
      const l = Math.hypot(nx, ny, nz)
      nx /= l
      ny /= l
      nz /= l
    }
    ground.position.push(px, py, pz)
    ground.normal.push(nx, ny, nz)
    wetAt(px, py, pz)
    ground.wetness.push(wet.under, wet.near)
    return ground.detail.length
  }
  const paint = (out: number[], colors: Float32Array | undefined, b: number, px: number, pz: number, tinting: boolean, shade: number): void => {
    const tinted = tinting && tint && table.tint![b] === 1 ? tintAt(tint, tint.origin[0] + px, tint.origin[1] + pz) : null
    for (let c = 0; c < 3; c++) out.push(colorOf(colors, b, c) * (tinted ? tinted[c]! : 1) * shade)
  }
  const slotOf = (slots: Int16Array | undefined, b: number) => (slots && b < slots.length ? slots[b]! : -1)
  /** A point of the ground's top: its materials, and the border between them. */
  const topVertex = (px: number, py: number, pz: number, nx: number, ny: number, nz: number, y: number, shade: number): number => {
    const v = push(px, py, pz, nx, ny, nz)
    material(px, y, pz)
    paint(ground.color, table.topColor, pair.lo, px, pz, true, shade)
    paint(ground.color2, table.topColor, pair.hi, px, pz, true, shade)
    ground.detail.push(slotOf(table.detailTop, pair.lo))
    ground.mat2.push(slotOf(table.detailTop, pair.hi), pair.t)
    ground.bank.push(0)
    return v
  }
  /** A point of a bank: the turf of its top over the bare side, `earth` of the latter (0…1, up to 2 where a spade has cut it), after `face` there. */
  const bankVertex = (
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
    topY: number,
    y: number,
    earth: number,
    shade: number,
  ): number => {
    const v = push(px, py, pz, nx, ny, nz)
    material(px, y, pz)
    const side = pair.t > 0.5 ? pair.hi : pair.lo
    if (topY !== y) material(px, topY, pz)
    const turf = (pair.t > 0.5 ? pair.hi : pair.lo) || side
    paint(ground.color, table.topColor, turf, px, pz, true, shade)
    paint(ground.color2, table.sideColor, side || turf, px, pz, false, shade)
    ground.detail.push(slotOf(table.detailTop, turf))
    ground.mat2.push(slotOf(table.detailSide, side || turf), earth)
    ground.bank.push(1 + at0.down * (1 + (PIT_SHORT - 1) * run.pit))
    return v
  }

  // --- layer by layer ------------------------------------------------------------------------------
  // corners' masks, for corners −1 … s + 1
  const MX = sx + 3
  const MZ = sz + 3
  let masks = new Uint8Array(MX * MZ)
  let above = new Uint8Array(MX * MZ)
  const readMasks = (y: number, out: Uint8Array): boolean => {
    let any = false
    for (let j = -1; j <= sz + 1; j++)
      for (let i = -1; i <= sx + 1; i++) {
        const m = (solid(i - 1, y, j - 1) ? 1 : 0) | (solid(i, y, j - 1) ? 2 : 0) | (solid(i - 1, y, j) ? 4 : 0) | (solid(i, y, j) ? 8 : 0)
        out[i + 1 + (j + 1) * MX] = m
        if (m) any = true
      }
    return any
  }
  // fine samples 0 … s·k, at (c + ½) / k
  const NX = sx * k + 1
  const NZ = sz * k + 1
  const dist = new Float32Array(NX * NZ)
  const distUp = new Float32Array(NX * NZ)
  const lat = new Int32Array(NX * NZ)
  const crossX = new Int32Array(NX * NZ)
  const crossZ = new Int32Array(NX * NZ)
  // each crossing: its top vertex, the first vertex of its column down the bank, and whether the bank goes on up
  const crossings: Crossing[] = []
  const coord = (c: number) => (c + 0.5) / k
  const e: Edge = { d: 0, nx: 0, nz: 0 }
  const measure = (m: Uint8Array, px: number, pz: number): Edge => {
    const i = Math.floor(px + 0.5)
    const j = Math.floor(pz + 0.5)
    return edgeAt(m[i + 1 + (j + 1) * MX]!, px - i, pz - j, e)
  }
  /** The bank at a point: where it begins and ends, whether it goes into water and whether it is the wall of a pit (0…1). */
  const run = { top: 0, bottom: 0, shore: 0, pit: 0 }
  const runAt = (y: number, px: number, pz: number): void => {
    const i = Math.floor(px + 0.5)
    const j = Math.floor(pz + 0.5)
    let w = 0
    run.top = run.bottom = run.shore = run.pit = 0
    for (let s = 0; s < 4; s++) {
      // the two cells either side of a middle of the corner's square
      const ax = s === 1 || s === 3 ? (s === 1 ? i : i - 1) : i - 1
      const az = s === 0 || s === 2 ? (s === 0 ? j - 1 : j) : j - 1
      const bx = s === 1 || s === 3 ? ax : i
      const bz = s === 1 || s === 3 ? j : az
      const sa = solid(ax, y, az)
      if (sa === solid(bx, y, bz)) continue
      const hx = sa ? ax : bx
      const hz = sa ? az : bz
      const lx = sa ? bx : ax
      const lz = sa ? bz : az
      let t = y
      while (t < sy && solid(hx, t + 1, hz) && !solid(lx, t + 1, lz)) t++
      let b = y
      while (b > 0 && solid(hx, b - 1, hz) && !solid(lx, b - 1, lz)) b--
      const mx = s === 1 ? i + 0.5 : s === 3 ? i - 0.5 : i
      const mz = s === 0 ? j - 0.5 : s === 2 ? j + 0.5 : j
      const d = Math.hypot(px - mx, pz - mz)
      const g = 1 / (d * d + 1e-9)
      run.top += (t + 1) * g
      run.bottom += b * g
      const sea = liquid(lx, t, lz)
      run.shore += (sea ? 1 : 0) * g
      run.pit += (!sea && t + 1 - b <= PIT_DEPTH && (shut(lx, y, lz, 1, 0) || shut(lx, y, lz, 0, 1)) ? 1 : 0) * g
      w += g
    }
    if (!w) {
      run.top = y + 1
      run.bottom = y
      return
    }
    run.top /= w
    run.bottom /= w
    run.shore /= w
    run.pit /= w
  }
  /** How far a bank's face is out from the outline at height h. */
  const outAt = (h: number): number => {
    const down = run.top - h
    const up = h - run.bottom
    const foot = Math.max(0, 1 - up / 0.55)
    const bank = Math.min(BANK_OUT, down * p.lean + p.foot * foot * foot)
    return bank + (Math.min(SHORE_OUT, down * p.shoreLean) - bank) * run.shore
  }
  /** How far the edge of the ground bends down, `d` from the outline. */
  const bend = (d: number): number => {
    const inner = Math.max(0, 1 - d / p.lipWidth)
    const shore = Math.max(0, 1 - d / SHORE_WIDTH)
    return p.lip * inner * inner * (1 - run.shore) + p.shoreDrop * shore * shore * run.shore
  }

  /** A point of the bank below a crossing of layer y at height h, after `runAt` there: where it lies and faces. */
  const at0 = { x: 0, h: 0, z: 0, down: 0, nx: 0, ny: 0, nz: 0 }
  const face = (c: Crossing, y: number, h: number): void => {
    // a shore's bed faces the water as a whole, not cell by cell (else it folds at every one)
    const sure = Math.hypot(c.soft.nx, c.soft.nz) * run.shore
    let fx = c.nx + (c.soft.nx - c.nx) * sure
    let fz = c.nz + (c.soft.nz - c.nz) * sure
    const fl = Math.hypot(fx, fz) || 1
    fx /= fl
    fz /= fl
    const lip = h === y + 1 && !c.under
    // the lip: right at the outline, rounded over
    const o = lip ? 0 : outAt(h)
    const slope = (outAt(h - 0.06) - outAt(h + 0.06)) / 0.12
    // the turf's round shoulder at the top
    const ny = lip ? 4 / 3 : slope + 0.9 * Math.max(0, 1 - (run.top - h) / 0.4)
    const l = Math.hypot(1, ny)
    at0.x = c.x + c.soft.dx + fx * o
    at0.h = lip ? h - bend(0) : h
    at0.z = c.z + c.soft.dz + fz * o
    // (below the lip)
    at0.down = Math.max(0, (c.under ? run.top : y + 1) - bend(0) - at0.h)
    at0.nx = fx / l
    at0.ny = ny / l
    at0.nz = fz / l
  }

  readMasks(y0, masks)
  for (let y = y0; y <= y1; y++) {
    const anyUp = readMasks(y + 1, above)
    let some = false
    for (let cz = 0; cz < NZ; cz++)
      for (let cx = 0; cx < NX; cx++) {
        const n = cx + cz * NX
        const d = measure(masks, coord(cx), coord(cz)).d
        dist[n] = d
        if (d > 0) some = true
        distUp[n] = anyUp ? measure(above, coord(cx), coord(cz)).d : -FAR
      }
    if (some) {
      lat.fill(-1)
      crossX.fill(-1)
      crossZ.fill(-1)
      crossings.length = 0
      // dark at the foot of the next bank, light along the lip of this one
      const shadeAt = (n: number) => 1 - p.ao * Math.max(0, 1 + distUp[n]! / FAR) + (p.rim ?? 0) * Math.max(0, 1 - dist[n]! / p.lipWidth)
      const latVertex = (cx: number, cz: number): number => {
        const n = cx + cz * NX
        if (lat[n] !== -1) return lat[n]!
        const x = coord(cx)
        const z = coord(cz)
        let h = y + 1
        let nx = 0
        let nz = 0
        let ny = 1
        const d = dist[n]!
        if (d < SHORE_WIDTH) {
          const { nx: ex, nz: ez } = measure(masks, x, z)
          runAt(y, x, z)
          const b = bend(d)
          const slope = (bend(Math.max(0, d - 0.05)) - bend(d + 0.05)) * 10
          h -= b
          nx = ex * slope
          nz = ez * slope
          const l = Math.hypot(nx, 1, nz)
          nx /= l
          nz /= l
          ny = 1 / l
        }
        softAt(x, z)
        return (lat[n] = topVertex(x + soft.dx, h, z + soft.dz, nx, ny, nz, y, shadeAt(n)))
      }
      /** The outline between two samples, one on land and one off it. */
      const crossing = (ax: number, az: number, bx: number, bz: number): number => {
        const map = ax === bx ? crossZ : crossX
        const n = Math.min(ax, bx) + Math.min(az, bz) * NX
        if (map[n] !== -1) return map[n]!
        const da = dist[ax + az * NX]!
        const db = dist[bx + bz * NX]!
        const t = da / (da - db)
        let x = coord(ax) + (coord(bx) - coord(ax)) * t
        let z = coord(az) + (coord(bz) - coord(az)) * t
        let { nx, nz, d } = measure(masks, x, z)
        // where two corners' squares meet the outline runs through the middle of their side and faces
        // straight out of its cell, whichever way it bends next: the layers above and below agree
        const side = ax === bx ? x : z
        if (Math.abs(side - Math.floor(side) - 0.5) < 1e-6) {
          if (ax === bx) ((z = Math.round(z)), (nx = 0), (nz = Math.sign(bz - az)))
          else ((x = Math.round(x)), (nx = Math.sign(bx - ax)), (nz = 0))
          d = measure(masks, x, z).d
        }
        runAt(y, x, z)
        // the ground ends exactly where the bank's first row lies, and faces the same way: snow lifts both alike
        const under = anyUp && measure(above, x, z).d > d - 1e-4
        softAt(x, z)
        const c: Crossing = { top: -1, wall: -1, x, z, nx, nz, under, soft: { ...soft } }
        face(c, y, y + 1)
        c.top = topVertex(at0.x, at0.h, at0.z, at0.nx, at0.ny, at0.nz, y, under ? 1 - p.ao : 1 + (p.rim ?? 0) * (1 - run.shore))
        crossings.push(c)
        return (map[n] = crossings.length - 1)
      }
      const wallOf = (id: number): number => {
        const c = crossings[id]!
        if (c.wall !== -1) return c.wall
        runAt(y, c.x, c.z)
        const high = run.top - run.bottom
        // under water a bank is bare, and so is what a spade has cut
        const turf = (Math.min(high * p.turf, p.turfMax) * (1 - run.shore) + 0.12 * run.shore) * (1 - run.pit)
        for (let r = 0; r <= ROWS; r++) {
          face(c, y, y + 1 - r / ROWS)
          const h = at0.h
          // (the lip is turf whatever lies below: the same cover as the ground it ends)
          const earth = r === 0 && !c.under ? 0 : Math.max(0, Math.min(1, 0.5 + (run.top - h - turf) / 0.9)) * (1 - run.pit) + 2 * run.pit
          const shade =
            1 + (p.rim ?? 0) * 0.6 * Math.max(0, 1 - (run.top - h) / 0.35) * (1 - run.shore) - p.ao * Math.max(0, 1 - (h - run.bottom) / 0.5) * (1 - run.shore)
          const topY = Math.max(y, Math.round(run.top) - 1)
          const v = bankVertex(at0.x, h, at0.z, at0.nx, at0.ny, at0.nz, topY, y, earth, shade)
          if (r === 0) c.wall = v
        }
        return c.wall
      }
      for (let cz = 0; cz < NZ - 1; cz++)
        for (let cx = 0; cx < NX - 1; cx++) {
          const n = cx + cz * NX
          const i00 = dist[n]! > 0
          const i10 = dist[n + 1]! > 0
          const i11 = dist[n + 1 + NX]! > 0
          const i01 = dist[n + NX]! > 0
          if (!i00 && !i10 && !i11 && !i01) continue
          const all = i00 && i10 && i11 && i01
          const hidden = distUp[n]! > 0 && distUp[n + 1]! > 0 && distUp[n + 1 + NX]! > 0 && distUp[n + NX]! > 0
          if (all) {
            if (hidden) continue
            const a = latVertex(cx, cz)
            const b = latVertex(cx + 1, cz)
            const c = latVertex(cx + 1, cz + 1)
            const d = latVertex(cx, cz + 1)
            ground.index.push(a, d, c, a, c, b)
            continue
          }
          // round the cell: the samples on land and the outline's crossings
          const poly: number[] = []
          let out = -1
          let into = -1
          const CX = [cx, cx, cx + 1, cx + 1]
          const CZ = [cz, cz + 1, cz + 1, cz]
          const IN = [i00, i01, i11, i10]
          // (no ground where the bank goes straight on up)
          let top = false
          const pieces: Array<[number, number]> = []
          for (let s = 0; s < 4; s++) {
            const t = (s + 1) % 4
            if (IN[s]) {
              poly.push(latVertex(CX[s]!, CZ[s]!))
              if (!(distUp[CX[s]! + CZ[s]! * NX]! > 0)) top = true
            }
            if (IN[s] === IN[t]) continue
            const id = IN[s] ? crossing(CX[s]!, CZ[s]!, CX[t]!, CZ[t]!) : crossing(CX[t]!, CZ[t]!, CX[s]!, CZ[s]!)
            if (!crossings[id]!.under) top = true
            poly.push(crossings[id]!.top)
            if (IN[s]) out = id
            else if (out !== -1) (pieces.push([out, id]), (out = -1))
            else into = id
          }
          if (out !== -1 && into !== -1) pieces.push([out, into])
          if (top) for (let s = 2; s < poly.length; s++) ground.index.push(poly[0]!, poly[s - 1]!, poly[s]!)
          for (const [a, b] of pieces) {
            const va = wallOf(a)
            const vb = wallOf(b)
            for (let r = 0; r < ROWS; r++) ground.index.push(va + r, va + r + 1, vb + r + 1, va + r, vb + r + 1, vb + r)
          }
        }
    }
    meshWater(y)
    const t = masks
    masks = above
    above = t
  }

  // --- the water -----------------------------------------------------------------------------------
  /** Share of the cells round a point (soft, over three blocks) that `test` says yes to. */
  function around(px: number, pz: number, test: (x: number, z: number) => number): number {
    const fx = px - 0.5
    const fz = pz - 0.5
    const ix = Math.floor(fx)
    const iz = Math.floor(fz)
    let sum = 0
    for (let dz = -1; dz <= 2; dz++)
      for (let dx = -1; dx <= 2; dx++) {
        const wx = dx === -1 ? 1 - (fx - ix) : dx === 2 ? fx - ix : 1
        const wz = dz === -1 ? 1 - (fz - iz) : dz === 2 ? fz - iz : 1
        const x = Math.max(-pad, Math.min(sx + pad - 1, ix + dx))
        const z = Math.max(-pad, Math.min(sz + pad - 1, iz + dz))
        sum += test(x, z) * wx * wz
      }
    return sum / 9
  }
  function meshWater(y: number): void {
    const surface = (x: number, z: number) =>
      x >= -pad && z >= -pad && x < sx + pad && z < sz + pad && liquid(x, y, z) && !liquid(x, y + 1, z) && !solid(x, y + 1, z)
    let any = false
    for (let z = -1; z <= sz && !any; z++) for (let x = -1; x <= sx; x++) if (surface(x, z)) ((any = true), (x = sx + 1))
    if (!any) return
    const ids = new Int32Array(NX * NZ).fill(-1)
    const landAt = (x: number, z: number) => (solid(x, y, z) ? 1 : 0)
    const depthAt = (x: number, z: number) => {
      let d = 0
      while (d < MAX_DEPTH && liquid(x, y - d, z)) d++
      return d
    }
    const put = (x: number, h: number, z: number, nx: number, ny: number, nz: number): number => {
      const v = water.count
      const shore = around(x, z, landAt)
      water.position.push(x, h, z)
      water.normal.push(nx, ny, nz)
      // how far the water stands over the ground drawn at its edge: it thins out to nothing right where
      // the sand comes through (the land's own outline and bend, see `bend`)
      softAt(x, z)
      const d = measure(masks, x - soft.dx, z - soft.dz).d
      const t = Math.max(0, 1 - d / SHORE_WIDTH)
      const over =
        p.shoreDrop - LIQUID_INSET + (d > 0 ? p.shoreDrop * (t * t - 1) : -d / Math.max(0.1, p.shoreLean)) - swellAt(ox + x, oz + z, swell, swellScale)
      water.color.push(Math.max(0, Math.min(1, over / FILM)), 1, 1)
      water.detail.push(shore)
      // the bed runs up to the shore: shallower the more land is round about
      water.wetness.push(Math.max(0.02, around(x, z, depthAt) * (1 - Math.min(1, shore * 1.7))), shore)
      return v
    }
    const point = (cx: number, cz: number): number => {
      const n = cx + cz * NX
      return ids[n] !== -1 ? ids[n]! : (ids[n] = put(coord(cx), y + 1 - LIQUID_INSET, coord(cz), 0, 1, 0))
    }
    for (let cz = 0; cz < NZ - 1; cz++)
      for (let cx = 0; cx < NX - 1; cx++) {
        const mx = (cx + 1) / k
        const mz = (cz + 1) / k
        const x = Math.floor(mx)
        const z = Math.floor(mz)
        let ok = surface(x, z)
        if (!ok && solid(x, y, z))
          // under the land's edge, as far as its outline may draw back
          for (let dz = -1; dz <= 1 && !ok; dz++)
            for (let dx = -1; dx <= 1; dx++)
              if (surface(x + dx, z + dz) && Math.hypot(Math.max(x + dx - mx, 0, mx - x - dx - 1), Math.max(z + dz - mz, 0, mz - z - dz - 1)) < RUN_UP)
                ok = true
        if (!ok) continue
        const a = point(cx, cz)
        const b = point(cx + 1, cz)
        const c = point(cx + 1, cz + 1)
        const d = point(cx, cz + 1)
        water.index.push(a, d, c, a, c, b)
      }
    // falls: water with nothing beside it runs down to what lies below
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++) {
        if (!surface(x, z)) continue
        for (let s = 0; s < 4; s++) {
          const dx = s === 0 ? 1 : s === 1 ? -1 : 0
          const dz = s === 2 ? 1 : s === 3 ? -1 : 0
          if (solid(x + dx, y, z + dz) || liquid(x + dx, y, z + dz)) continue
          let b = y
          while (b > 0 && !solid(x + dx, b - 1, z + dz) && !liquid(x + dx, b - 1, z + dz)) b--
          const ax = dx ? x + (dx > 0 ? 1 : 0) : dz > 0 ? x : x + 1
          const az = dz ? z + (dz > 0 ? 1 : 0) : dx > 0 ? z + 1 : z
          const rows = (y + 1 - b) * ROWS
          const first = water.count
          for (let q = 0; q <= k; q++)
            for (let r = 0; r <= rows; r++) {
              const f = r / rows
              const o = 0.32 * Math.sqrt(f)
              const along = q / k
              const px = ax + (dx ? 0 : dz > 0 ? along : -along) + dx * o
              const pz = az + (dz ? 0 : dx > 0 ? -along : along) + dz * o
              const ny = r === 0 ? 0.7 : 0.15
              put(px, y + 1 - LIQUID_INSET - f * (y + 1 - LIQUID_INSET - b), pz, dx * 0.9, ny, dz * 0.9)
            }
          for (let q = 0; q < k; q++)
            for (let r = 0; r < rows; r++) {
              const v = first + q * (rows + 1) + r
              const w = v + rows + 1
              water.index.push(v, v + 1, w + 1, v, w + 1, w)
            }
        }
      }
  }

  return { opaque: ground.buffers(false), transparent: water.buffers(true) }
}
