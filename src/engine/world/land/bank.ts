/**
 * The edge of the land (pure): how a terrace's lip and a shore bend down, how far a bank leans out, how a shore
 * wanders off its cells. One set of rules for the mesher that draws it, for what stands on the drawn ground
 * (`edge.ts`) and for the boulders at the foot of a bank.
 */
import { valueNoise } from '../mesher/mesher'
import { cornerMask, edgeAt, FAR, type Edge } from './contour'
import { BANK_OUT, PIT_DEPTH, SHORE_FILL, SHORE_OUT, SHORE_SAY, SHORE_WIDTH, type LandParams } from './landParams'

/** How the land's edges bend and its banks lean (see `LandParams`). */
export type BankShape = Pick<LandParams, 'lip' | 'lipWidth' | 'lean' | 'foot' | 'shoreDrop' | 'shoreLean'>
export type BankLean = Pick<BankShape, 'lean' | 'foot' | 'shoreLean'>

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
}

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

/** How far a bank's face is out from the outline at height h. */
export function bankOut(p: BankLean, run: Readonly<BankRun>, h: number): number {
  const down = run.top - h
  const up = h - run.bottom
  const foot = Math.max(0, 1 - up / 0.55)
  const bank = Math.min(BANK_OUT, down * p.lean + p.foot * foot * foot)
  return bank + (Math.min(SHORE_OUT, down * p.shoreLean) - bank) * run.shore
}

const edge: Edge = { d: 0, nx: 0, nz: 0 }
const nearest: BankRun = { top: 0, bottom: 0, shore: 0, pit: 0 }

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
  return d === -FAR ? FAR : -d - bankOut(p, bankRunAt(cells, sy, layer, x, z, nearest), y)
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
