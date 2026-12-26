/**
 * The stones at the foot of a cliff: a big one and two or three small beside it, or small ones alone, with bare bank
 * between the groups. They stand on the low ground against the bank as it is drawn, sunk a little; what would be
 * mostly inside it, or show its underside, is left out. A big one is in the way, so it never lies where it would cut
 * one place off from another. Pure.
 */
import { bankOut, bankRun, clearOfLand, type LandCells } from '@sdk'
import { cellHash, SIDES } from './hash'
import { clusterAt, reaches, rock, type Ground, type Lay, type RockSite } from './sites'

/** Streams of the hash: one per question, clear of those of the banks. */
const JOINS = 300
const FIRST = 301
const SMALL = 302
const SIZE = 303
const ALONG = 304
const COUNT = 310
const TURN = 320
/** A stone's own streams begin here (`rock` adds to them). */
const STONES = 20
/** A stone is measured by the bank this high over the ground (blocks). */
const FOOT = 0.12
/** Over any land there is. */
const HIGHEST = 256
/** The steps round a cell, in turn (every second one shares a side with it). */
const RING = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const

/** Is the column at (x, z) a cliff over ground at `low`, and one that nature made? */
function cliffOver(g: Ground, lay: Lay, x: number, z: number, low: number): boolean {
  if (x < 0 || z < 0 || x >= g.sizeX || z >= g.sizeZ) return false
  const i = x + z * g.sizeX
  return g.water[i] === 0 && g.made[i] === 0 && g.land[i]! - low >= lay.rules.cliffHeight
}

/** Would the cell have a group, were it alone? How much it wants to be the one its neighbours leave it to (0: it would not). */
function wants(g: Ground, lay: Lay, x: number, z: number): number {
  if (x < 1 || z < 1 || x >= g.sizeX - 1 || z >= g.sizeZ - 1) return 0
  const i = x + z * g.sizeX
  if (g.water[i]! > 0 || g.blocked[i] === 1 || g.kept[i] === 1) return 0
  const low = g.land[i]!
  if (!SIDES.some(([dx, dz]) => cliffOver(g, lay, x + dx, z + dz, low))) return 0
  // (on a ledge the ground bends down at its brink)
  if (SIDES.some(([dx, dz]) => g.land[x + dx + (z + dz) * g.sizeX]! < low)) return 0
  if (cellHash(x, z, JOINS, lay.seed) >= lay.rules.cliff * (g.place?.cliffs[i] ?? 1) * clusterAt(x, z, lay.seed, lay.rules)) return 0
  return cellHash(x, z, FIRST, lay.seed) + 1e-9
}

/**
 * May the cell be taken from those who walk? Those of the cells round it one can step to from it must be joined with one
 * another round it; and it is no landing before a step up or down, nor the way to something that stands beside it.
 * Groups being two cells apart at least, what holds for each alone holds for all together.
 */
export function spare(g: Ground, x: number, z: number): boolean {
  const height = (k: number): number => {
    const [dx, dz] = RING[k & 7]!
    const cx = x + dx
    const cz = z + dz
    if (cx < 0 || cz < 0 || cx >= g.sizeX || cz >= g.sizeZ) return -1
    const i = cx + cz * g.sizeX
    return g.water[i]! > 0 || g.blocked[i] === 1 ? -1 : g.land[i]!
  }
  const here = g.land[x + z * g.sizeX]!
  let ways = 0
  let joins = 0
  for (let k = 0; k < 8; k += 2) {
    const [dx, dz] = RING[k]!
    if (g.blocked[x + dx + (z + dz) * g.sizeX] === 1) return false
    const h = height(k)
    if (Math.abs(h - here) === 1) return false
    if (h !== here) continue
    ways++
    // on to the next side by the corner between the two
    if (height(k + 1) === here && height(k + 2) === here) joins++
  }
  // (one after another they make a chain; all four round make a ring)
  return ways - joins <= 1
}

/** Stand a stone's points up as the picture does (turned about y, then leant) and see how it lies. */
function lies(lay: Lay, cells: LandCells, r: RockSite, low: number): boolean {
  // its middle in front of the bank, not in it
  if (clearOfLand(cells, HIGHEST, lay.bank, r.x, low + FOOT, r.z) <= 0) return false
  const p = lay.points[r.shape]!
  const [a, b] = [Math.cos(r.tiltX), Math.sin(r.tiltX)]
  const [c, d] = [Math.cos(r.rotY), Math.sin(r.rotY)]
  const [e, f] = [Math.cos(r.tiltZ), Math.sin(r.tiltZ)]
  let seen = 0
  for (let i = 0; i < p.length; i += 3) {
    const [px, py, pz] = [p[i]! * r.size, p[i + 1]! * r.size, p[i + 2]! * r.size]
    const x = r.x + c * e * px - c * f * py + d * pz
    const y = r.y + (a * f + b * e * d) * px + (a * e - b * f * d) * py - b * c * pz
    const z = r.z + (b * f - a * e * d) * px + (b * e + a * f * d) * py + a * c * pz
    if (clearOfLand(cells, HIGHEST, lay.bank, x, y, z) <= 0) continue
    // its underside in the open: it would hang
    if (p[i + 1]! < 0.02) return false
    seen++
  }
  return seen * 3 >= p.length * lay.rules.cliffSeen
}

/** The stones of a cell, added to `out`. */
export function cliffGroup(g: Ground, lay: Lay, x: number, z: number, out: RockSite[]): void {
  const { rules: r, seed } = lay
  const mine = wants(g, lay, x, z)
  if (!mine) return
  for (let j = -r.cliffApart; j <= r.cliffApart; j++)
    for (let i = -r.cliffApart; i <= r.cliffApart; i++) {
      if (!i && !j) continue
      const other = wants(g, lay, x + i, z + j)
      if (other > mine || (other === mine && (j < 0 || (j === 0 && i < 0)))) return
    }
  const low = g.land[x + z * g.sizeX]!
  const cells: LandCells = {
    solid: (cx, y, cz) => cx >= 0 && cz >= 0 && cx < g.sizeX && cz < g.sizeZ && y < g.land[cx + cz * g.sizeX]!,
    liquid: () => false,
  }
  const walls = SIDES.filter(([dx, dz]) => cliffOver(g, lay, x + dx, z + dz, low))
  const bank = { ...bankRun(), bottom: low }
  /** How far from the cell's side a stone's middle is, against the wall there. */
  const off = (dx: number, dz: number, size: number): number => {
    // (the turf over it ends higher up)
    bank.top = bank.rim = g.land[x + dx + (z + dz) * g.sizeX]!
    return bankOut(lay.bank, bank, low + FOOT, x + 0.5 + dx * 0.5, z + 0.5 + dz * 0.5) + size * r.cliffOff
  }
  const h = (k: number) => cellHash(x, z, k, seed)
  const put = (k: number, px: number, pz: number, size: number, sink: number, [wx, wz]: readonly [number, number], bars: number, over: number): boolean => {
    const s = rock(g, x, z, STONES + k, seed, r.shapes)
    s.x = px
    s.z = pz
    s.size = size
    s.y = low - size * sink
    // its long side along the wall, more or less
    s.rotY = Math.atan2(wx, wz) + (h(TURN + k * 8) - 0.5) * 1.2 + (h(TURN + k * 8 + 1) < 0.5 ? Math.PI : 0)
    s.tiltX = (h(TURN + k * 8 + 2) - 0.5) * 2 * r.cliffTilt
    s.tiltZ = (h(TURN + k * 8 + 3) - 0.5) * 2 * r.cliffTilt
    s.bars = bars
    if (reaches(g, px, low, pz, size, over, r.cliffHeight, bars ? x + z * g.sizeX : -1) || !lies(lay, cells, s, low)) return false
    out.push(s)
    return true
  }
  const wall = walls[Math.floor(h(ALONG + 1) * walls.length)]!
  // the way along that wall, away from another one in a corner
  let way = h(ALONG + 2) < 0.5 ? -1 : 1
  const far = (w: number) => walls.some(([dx, dz]) => dx === wall[1] * w && dz === wall[0] * w)
  if (far(way)) way = -way
  const big = h(SMALL) >= r.cliffSmall && spare(g, x, z)
  const rise = g.land[x + wall[0] + (z + wall[1]) * g.sizeX]! - low
  let size = big ? r.cliffSize * (0.9 + 0.05 * Math.min(rise, 4)) * (1 - h(SIZE) * r.sizeJitter) : r.cliffSize * (0.3 + 0.14 * h(SIZE))
  // against every wall of the cell; along a wall it wanders
  let cx = 0
  let cz = 0
  const main = (): boolean => {
    const along = (h(ALONG) - 0.5) * (big ? 0.1 : 0.5)
    cx = x + 0.5 + (wall[0] ? 0 : along)
    cz = z + 0.5 + (wall[1] ? 0 : along)
    for (const [dx, dz] of walls) {
      if (dx === -wall[0] && dz === -wall[1]) continue
      if (dx) cx = x + 0.5 + dx * (0.5 - off(dx, dz, size))
      else cz = z + 0.5 + dz * (0.5 - off(dx, dz, size))
    }
    return put(0, cx, cz, size, r.cliffSink, wall, big ? Math.min(0.5, size * 0.46) : 0, big ? r.overhang : 0.5)
  }
  // where a big one has no room a lesser one may
  let tries = 3
  while (!main()) {
    if (!--tries) return
    size *= 0.84
  }
  // the small ones beside it, close up: now on one side, now on the other, the last a little in front
  const more = 1 + Math.floor(h(COUNT) * 2.6)
  for (let k = 1; k <= more; k++) {
    const s = big ? size * (0.3 + 0.26 * h(COUNT + k)) : size * (0.55 + 0.4 * h(COUNT + k))
    const w = k === 2 && !far(-way) ? -way : way
    const along = (k === 3 ? 0.62 : 0.94) * ((size + s) / 2)
    const front = k === 3 ? size * 0.3 : 0
    const px = wall[0] ? x + 0.5 + wall[0] * (0.5 - off(wall[0], wall[1], s) - front) : cx + wall[1] * w * along
    const pz = wall[1] ? z + 0.5 + wall[1] * (0.5 - off(wall[0], wall[1], s) - front) : cz + wall[0] * w * along
    put(k, px, pz, s, r.cliffSink * 1.3, wall, 0, 0.5)
  }
}
