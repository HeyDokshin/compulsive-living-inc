/**
 * Stones by the places of a new island (`terrain:zones`): more of them under the cliffs of the heights and about a
 * waterfall, fewer on the soft banks of a wetland, and loose groups on open rocky ground. An island from before there
 * were zones keeps the stones it had. Pure.
 */
import { cellHash, noise, SIDES } from './hash'
import { reaches, rock, type Ground, type Lay, type RockSite } from './sites'
import { spare } from './cliffs'

/** Shares of the usual for stones at banks and under cliffs, and the chance per cell of a loose group. */
export interface PlaceStones {
  banks: number
  cliffs: number
  loose: number
}
export interface AboutStones extends PlaceStones {
  /** So many times as far as the landmark reaches. */
  wide: number
}

interface Zones {
  zoneAt(x: number, z: number): string | null
  landmarks(): ReadonlyArray<{ kind: string; x: number; z: number; r: number }>
}

/** What each column is told by its place; undefined: the island has no zones. `bare`: where rock tops the ground, and how many times more loose groups lie there. */
export function stonesOf(
  sizeX: number,
  sizeZ: number,
  zones: Zones,
  bare: { at(x: number, z: number): boolean; more: number },
  places: Record<string, PlaceStones>,
  about: Record<string, AboutStones>,
): Ground['place'] {
  const place = { banks: new Float32Array(sizeX * sizeZ).fill(1), cliffs: new Float32Array(sizeX * sizeZ).fill(1), loose: new Float32Array(sizeX * sizeZ) }
  let any = false
  const marks = zones.landmarks().filter((l) => about[l.kind])
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      const zone = zones.zoneAt(x, z)
      const own = zone ? places[zone] : undefined
      if (zone) any = true
      if (own) ((place.banks[i] = own.banks), (place.cliffs[i] = own.cliffs), (place.loose[i] = own.loose))
      for (const l of marks) {
        const a = about[l.kind]!
        if (Math.hypot(x + 0.5 - l.x, z + 0.5 - l.z) >= l.r * a.wide) continue
        place.banks[i] = Math.max(place.banks[i]!, a.banks)
        place.cliffs[i] = Math.max(place.cliffs[i]!, a.cliffs)
        if (zone && zone !== 'green') place.loose[i] = Math.max(place.loose[i]!, a.loose)
      }
    }
  if (!any) return undefined
  // (where the rock itself comes through the grass they lie thickest)
  for (let i = 0; i < place.loose.length; i++) if (place.loose[i] && bare.at(i % sizeX, Math.floor(i / sizeX))) place.loose[i]! *= bare.more
  return place
}

/** Streams of the hash, clear of those of the banks and the cliffs. */
const JOINS = 400
const FIRST = 401
const SIZE = 402
const COUNT = 403
const TURN = 404
const BESIDE = 410
/** A loose stone's own streams begin here (`rock` adds to them), and its number among those of its cell. */
export const LOOSE = 100
/** Groups keep this far apart (cells). */
const APART = 1
/** They come in outcrops: how large those are (per block), and over which of its noise there is one. */
const OUTCROP = 0.11
const FROM = 0.5

/** How much a cell wants to have a loose group (0: it does not): open level ground, all of it walked on, round it. */
function wants(g: Ground, { seed }: Lay, x: number, z: number): number {
  if (x < 2 || z < 2 || x >= g.sizeX - 2 || z >= g.sizeZ - 2) return 0
  const i = x + z * g.sizeX
  const chance = g.place!.loose[i]!
  if (!chance || cellHash(x, z, JOINS, seed) >= chance * Math.min(1, Math.max(0, noise(x * OUTCROP + 83, z * OUTCROP - 47, seed) - FROM) * 5)) return 0
  const low = g.land[i]!
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      const j = i + dx + dz * g.sizeX
      if (g.water[j]! > 0 || g.blocked[j] === 1 || g.kept[j] === 1 || g.sand[j] === 1 || g.land[j] !== low) return 0
    }
  return cellHash(x, z, FIRST, seed) + 1e-9
}

/** The loose stones of a cell, added to `out`: a big one, in the way, and a few small ones leaning about it. */
export function looseGroup(g: Ground, lay: Lay, x: number, z: number, out: RockSite[]): void {
  if (!g.place) return
  const mine = wants(g, lay, x, z)
  if (!mine) return
  for (let j = -APART; j <= APART; j++) for (let i = -APART; i <= APART; i++) if ((i || j) && wants(g, lay, x + i, z + j) > mine) return
  if (!spare(g, x, z)) return
  const { rules: r, seed } = lay
  const low = g.land[x + z * g.sizeX]!
  const h = (k: number) => cellHash(x, z, k, seed)
  const put = (k: number, px: number, pz: number, size: number, bars: number) => {
    if (reaches(g, px, low, pz, size, bars ? r.overhang : 0.5, r.cliffHeight, bars ? x + z * g.sizeX : -1)) return
    const s = rock(g, x, z, LOOSE + k, seed, r.shapes)
    s.x = px
    s.z = pz
    s.size = size
    s.y = low - size * r.cliffSink * 1.25
    s.tiltX = (h(TURN + 60 + k * 2) - 0.5) * 2 * r.cliffTilt
    s.tiltZ = (h(TURN + 61 + k * 2) - 0.5) * 2 * r.cliffTilt
    s.bars = bars
    out.push(s)
  }
  const size = r.looseSize * (1 - h(SIZE) ** 2 * r.sizeJitter)
  put(0, x + 0.5, z + 0.5, size, Math.min(0.5, size * 0.46))
  const more = 1 + Math.floor(h(COUNT) * 3)
  const from = h(TURN) * SIDES.length
  for (let k = 1; k <= more; k++) {
    const a = ((from + k * 1.25 + h(BESIDE + k) * 0.5) / SIDES.length) * Math.PI * 2
    const s = size * (0.3 + 0.24 * h(BESIDE + 10 + k))
    const off = (size + s) * 0.47
    put(k, x + 0.5 + Math.cos(a) * off, z + 0.5 + Math.sin(a) * off, s, 0)
  }
}
