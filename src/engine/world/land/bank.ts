/**
 * The edge of the land (pure): how a terrace's lip and a shore bend down, how far a bank leans out, how a shore
 * wanders off its cells. One set of rules for the mesher that draws it, for what stands on the drawn ground
 * (`edge.ts`) and for the boulders at the foot of a bank.
 */
import { valueNoise } from '../mesher/mesher'
import { cornerMask, edgeAt, FAR, type Edge } from './contour'
import { BANK_OUT, PIT_DEPTH, SHORE_FILL, SHORE_OUT, SHORE_SAY, SHORE_WIDTH, type LandParams } from './landParams'

/** How the land's edges bend and its banks lean (see `LandParams`). */
export type BankShape = Pick<LandParams, 'lip' | 'lipWidth' | 'shoreDrop' | 'shoreLean'>
export type BankLean = Pick<LandParams, 'lip' | 'lean' | 'foot' | 'turf' | 'turfMax' | 'turfUneven' | 'turfThick' | 'bankRelief' | 'bankEven' | 'shoreLean'>

/** The banks' shape as `render.terrain` sets it (plain blocks have none). */
export const bankLean = (tr: {
  style: string
  edgeBend: number
  bankLean: number
  bankFoot: number
  bankRelief: number
  bankEven: number
  turf: number
  turfMax: number
  turfUneven: number
  turfThick: number
  shoreLean: number
}): BankLean => {
  const round = tr.style === 'round' ? 1 : 0
  return {
    lip: tr.edgeBend * round,
    lean: tr.bankLean * round,
    foot: tr.bankFoot * round,
    turf: tr.turf,
    turfMax: tr.turfMax,
    turfUneven: tr.turfUneven,
    turfThick: tr.turfThick * round,
    bankRelief: tr.bankRelief * round,
    bankEven: tr.bankEven * round,
    shoreLean: tr.shoreLean,
  }
}

/** The land's cells: which are ground, which water. `shut`: is an open one a dug hole, between ground on both sides (not asked: none is)? */
export interface LandCells {
  solid(x: number, y: number, z: number): boolean
  liquid(x: number, y: number, z: number): boolean
  shut?(x: number, y: number, z: number, dx: number, dz: number): boolean
}

/** The bank at a point: where it begins and ends (heights), whether it goes into water and whether it is the wall of a pit (0…1). */
export interface BankRun {
  top: number
  bottom: number
  shore: number
  pit: number
  /** Its face there (`bankFaceAt`): the height the turf hangs down to, how far it comes out to even a staircase of cells, and the way it faces, seen over a few cells. */
  rim: number
  bay: number
  nx: number
  nz: number
}
export const bankRun = (): BankRun => ({ top: 0, bottom: 0, shore: 0, pit: 0, rim: 0, bay: 0, nx: 0, nz: 0 })

/** The bank nearest to (px, pz) in the layer y of a world `sy` blocks high. */
export function bankRunAt(cells: LandCells, sy: number, y: number, px: number, pz: number, run: BankRun): BankRun {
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
    const sa = cells.solid(ax, y, az)
    if (sa === cells.solid(bx, y, bz)) continue
    const hx = sa ? ax : bx
    const hz = sa ? az : bz
    const lx = sa ? bx : ax
    const lz = sa ? bz : az
    let t = y
    while (t < sy && cells.solid(hx, t + 1, hz) && !cells.solid(lx, t + 1, lz)) t++
    let b = y
    while (b > 0 && cells.solid(hx, b - 1, hz) && !cells.solid(lx, b - 1, lz)) b--
    const mx = s === 1 ? i + 0.5 : s === 3 ? i - 0.5 : i
    const mz = s === 0 ? j - 0.5 : s === 2 ? j + 0.5 : j
    const d = Math.hypot(px - mx, pz - mz)
    const g = 1 / (d * d + 1e-9)
    run.top += (t + 1) * g
    run.bottom += b * g
    const sea = cells.liquid(lx, t, lz)
    if (sea) run.shore += g
    else if (t + 1 - b <= PIT_DEPTH && (cells.shut?.(lx, y, lz, 1, 0) || cells.shut?.(lx, y, lz, 0, 1))) run.pit += g
    w += g
  }
  if (!w) {
    run.top = y + 1
    run.bottom = y
    return run
  }
  run.top /= w
  run.bottom /= w
  run.shore /= w
  run.pit /= w
  return run
}

/** Under the lip a bank's face goes over into its own shape this soon (blocks). */
const GROW = 0.3
/** The turf thins out to its lower edge over this much (blocks). */
const TURF_ROUND = 0.24
/** The shortest it hangs, and the least of a block's layer that is left over and under its edge. */
const TURF_LEAST = 0.08
const RIM_ROOM = 0.14
/** How far out a wall comes per share of the ground round it that is over a half, and at most (blocks). */
const BAY = 1.5
const BAY_MOST = 0.16

const smooth = (t: number): number => t * t * (3 - 2 * t)

/**
 * What the face of a bank is like at (px, pz) beyond where it begins and ends: `run` as `bankRunAt` left it, `ox`, `oz`
 * the world's coordinates of the cells' origin. The same on every layer of the bank.
 */
export function bankFaceAt(p: BankLean, cells: LandCells, px: number, pz: number, ox: number, oz: number, run: BankRun): BankRun {
  const x = ox + px
  const z = oz + pz
  const uneven = p.turfUneven ?? 0
  // now long tongues, now hardly any; two sizes of them, so they keep no beat
  const long = (valueNoise(x * 0.43, z * 0.43, 163) * 0.55 + valueNoise(x * 1.31, z * 1.31, 167) * 0.45 - 0.5) * 2.6
  const length = Math.max(TURF_LEAST, Math.min((run.top - run.bottom) * p.turf, p.turfMax) * (1 + uneven * Math.max(-1, Math.min(1, long))))
  const rim = run.top - (p.lip + length) * (1 - run.shore) - 0.12 * run.shore
  const layer = Math.floor(rim)
  run.rim = Math.max(run.bottom, layer + Math.max(RIM_ROOM, Math.min(1 - RIM_ROOM, rim - layer)))
  run.bay = run.nx = run.nz = 0
  const even = (p.bankEven ?? 0) * (1 - run.shore) * (1 - run.pit)
  if (even <= 0) return run
  const y = Math.round(run.top) - 1
  let sum = 0
  let firm = 0
  const cx = Math.floor(px)
  const cz = Math.floor(pz)
  for (let j = cz - 2; j <= cz + 2; j++)
    for (let i = cx - 2; i <= cx + 2; i++) {
      const ex = i + 0.5 - px
      const ez = j + 0.5 - pz
      const w = Math.max(0, 1 - (ex * ex + ez * ez) / 4) ** 2
      if (w <= 0) continue
      const s = cells.solid(i, y, j) ? 1 : 0
      sum += w
      firm += w * s
      run.nx -= w * ex * (2 * s - 1)
      run.nz -= w * ez * (2 * s - 1)
    }
  const l = Math.hypot(run.nx, run.nz)
  const sure = (even * Math.min(1, (l / sum) * 3)) / (l || 1)
  run.nx *= sure
  run.nz *= sure
  run.bay = even * Math.max(-BAY_MOST, Math.min(BAY_MOST, (firm / sum - 0.5) * BAY))
  return run
}

/** How far the rock of a bank stands out (above 0) or in at a place, −1…1: broad noses and hollows, and lesser ones that lie in layers. */
function rockAt(x: number, h: number, z: number): number {
  const broad = valueNoise(x * 0.8 + h * 0.5, z * 0.8 - h * 0.4, 151)
  const layered = valueNoise(x * 1.7 + h * 3.1, z * 1.7 + h * 2.7, 157)
  return broad * 1.1 + layered * 0.9 - 1
}

/** How far a bank's face is out from the outline at height h, at the world's (x, z). */
export function bankOut(p: BankLean, run: Readonly<BankRun>, h: number, x: number, z: number): number {
  const down = run.top - h
  const up = h - run.bottom
  const foot = Math.max(0, 1 - up / 0.55)
  let bank = down * p.lean + p.foot * foot * foot
  const own = (1 - run.shore) * (1 - run.pit)
  if (own > 0) {
    const grow = smooth(Math.max(0, Math.min(1, (down - p.lip) / GROW))) * own
    let more = run.bay
    if (p.bankRelief) more += p.bankRelief * rockAt(x, h, z)
    if (p.turfThick && h > run.rim) {
      const t = 1 - Math.min(1, (h - run.rim) / TURF_ROUND)
      more += p.turfThick * (0.6 + 0.8 * valueNoise(x * 1.1, z * 1.1, 173)) * Math.sqrt(1 - t * t)
    }
    bank += more * grow
  }
  bank = Math.max(0, Math.min(BANK_OUT, bank))
  return bank + (Math.min(SHORE_OUT, down * p.shoreLean) - bank) * run.shore
}

const edge: Edge = { d: 0, nx: 0, nz: 0 }
const nearest = bankRun()

/**
 * How far a point at height y is from the land as it is drawn, its banks leaning out and all (blocks, sideways; below 0
 * — inside it). Further than half a block off is not told apart. Heights are the blocks': without swells and hills.
 */
export function clearOfLand(cells: LandCells, sy: number, p: BankLean, x: number, y: number, z: number): number {
  const layer = Math.floor(y)
  const i = Math.floor(x + 0.5)
  const j = Math.floor(z + 0.5)
  const { d } = edgeAt(
    cornerMask((cx, cz) => cells.solid(cx, layer, cz), i, j),
    x - i,
    z - j,
    edge,
  )
  if (d === -FAR) return FAR
  bankFaceAt(p, cells, x, z, 0, 0, bankRunAt(cells, sy, layer, x, z, nearest))
  return -d - bankOut(p, nearest, y, x, z)
}

/** How far the edge of the ground bends down, `d` inside the outline; `shore`: how much of it is a shore (0…1). */
export function bankBend(p: BankShape, d: number, shore: number): number {
  const inner = Math.max(0, 1 - d / p.lipWidth)
  const wet = Math.max(0, 1 - d / SHORE_WIDTH)
  return p.lip * inner * inner * (1 - shore) + p.shoreDrop * wet * wet * shore
}

/** The shore seen softly: which way the water lies (a unit vector times how sure that is, 0…1), and how far the shore is drawn off its cells. */
export interface ShoreSoft {
  nx: number
  nz: number
  dx: number
  dz: number
}

/**
 * The shore at (px, pz), `warp` blocks of wandering at most. A function of the place alone (`ox`, `oz`: the world's
 * coordinates of the cells' origin). `sea`: 1 — water in the cell, 0 — land, below 0 — not to be asked.
 */
export function shoreSoftAt(sea: (x: number, z: number) => number, px: number, pz: number, ox: number, oz: number, warp: number, out: ShoreSoft): void {
  let sum = 0
  let wet = 0
  let gx = 0
  let gz = 0
  const cx = Math.floor(px)
  const cz = Math.floor(pz)
  for (let z = cz - SHORE_SAY; z <= cz + SHORE_SAY; z++)
    for (let x = cx - SHORE_SAY; x <= cx + SHORE_SAY; x++) {
      const ex = x + 0.5 - px
      const ez = z + 0.5 - pz
      const w = 1 - (ex * ex + ez * ez) / (SHORE_SAY * SHORE_SAY)
      if (w <= 0) continue
      const in_ = sea(x, z)
      if (in_ < 0) continue
      const ww = w * w
      sum += ww
      wet += ww * in_
      gx += ww * ex * (2 * in_ - 1)
      gz += ww * ez * (2 * in_ - 1)
    }
  const share = wet / sum
  const l = Math.hypot(gx, gz) || 1
  // (none of it in the open water or inland)
  const sure = Math.min(1, share * (1 - share) * 8) * Math.min(1, (l / sum) * 3)
  out.nx = (gx / l) * sure
  out.nz = (gz / l) * sure
  const wind = valueNoise((ox + px) * 0.55, (oz + pz) * 0.55, 131) - 0.5
  const by = warp * Math.max(-1, Math.min(SHORE_FILL, (0.5 - share) * 7 + wind * 1.6))
  out.dx = out.nx * by
  out.dz = out.nz * by
}
