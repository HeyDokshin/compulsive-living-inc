/**
 * Where the boulders go: along the island's banks (sea, rivers, ponds) and at the foot of cliffs
 * too high to climb, as on the concept art — big rocks under raised banks, smaller ones along
 * grassy shores, a pebble here and there on the beaches, groups of stones under the cliffs (`cliffs.ts`);
 * on an island with zones more here, fewer there, and loose ones on the heights (`places.ts`).
 *
 * Deterministic: each spot is decided by a hash of its cell, its side and the world's seed (no
 * random sequence), so the same world always gets the same rocks, an edit only changes the rocks
 * next to it, and nothing has to be saved. Pure: no three.js, tested in Vitest.
 */
import { cliffGroup } from './cliffs'
import { cellHash, noise, SIDES } from './hash'
import { looseGroup } from './places'
import { clusterAt, reaches, rock, type Ground, type Lay, type RockSite } from './sites'

/** All the rocks of a piece of ground (pass `out` to reuse the list). */
export function placeBoulders(g: Ground, lay: Lay, out: RockSite[] = []): RockSite[] {
  out.length = 0
  for (let z = 0; z < g.sizeZ; z++) for (let x = 0; x < g.sizeX; x++) placeCell(g, lay, x, z, out)
  return out
}

/** The rocks a cell decides about, added to `out`. */
export function placeCell(g: Ground, lay: Lay, x: number, z: number, out: RockSite[]): void {
  const i = x + z * g.sizeX
  if (g.blocked[i] === 1) return
  if (g.water[i]! > 0) bankRocks(g, lay, x, z, out)
  else {
    cliffGroup(g, lay, x, z, out)
    looseGroup(g, lay, x, z, out)
  }
}

/** The rocks in the water of a cell, at the banks round it. */
function bankRocks(g: Ground, { seed, rules: r }: Lay, x: number, z: number, out: RockSite[]): void {
  const { sizeX, sizeZ } = g
  const surface = g.water[x + z * sizeX]!
  for (let s = 0; s < 4; s++) {
    const [dx, dz] = SIDES[s]!
    const nx = x + dx
    const nz = z + dz
    if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
    const j = nx + nz * sizeX
    if (g.blocked[j] === 1 || g.water[j]! > 0) continue
    const rise = g.land[j]! - surface
    if (rise < 0) continue
    let chance: number
    let size: number
    if (rise >= 1) {
      if (g.made[j] === 1) continue
      chance = r.raisedBank
      size = r.size
    } else if (g.sand[j] === 1) {
      const rocky = r.rocky > 0 && noise(x * r.clusterScale + 31, z * r.clusterScale - 17, seed) > 1 - r.rocky
      chance = rocky ? r.rockyChance : r.beach
      size = r.size * (rocky ? r.rockyScale : r.beachScale)
    } else {
      chance = r.shore
      size = r.size * r.shoreScale
    }
    if (cellHash(x, z, s, seed) >= chance * (g.place?.banks[j] ?? 1) * clusterAt(x, z, seed, r)) continue
    // its foot in the water however high the bank is (seen from low down, one set higher hangs over the sea)
    const y = surface - size * 0.18
    size *= 1 + (cellHash(x, z, s + 8, seed) - 0.5) * 2 * r.sizeJitter
    // on the cell's side towards the land, wandering along it, a little off the bank (over the bank's rounded lip only)
    const along = (cellHash(x, z, s + 16, seed) - 0.5) * 0.7
    const off = Math.min(0.5 - size * 0.22, 0.5 - size / 2 + r.overhang)
    const cx = x + 0.5 + dx * off + dz * along
    const cz = z + 0.5 + dz * off + dx * along
    // round a corner of the bank it may still come over someone's ground, or something standing there
    if (reaches(g, cx, y, cz, size, r.overhang, r.cliffHeight)) continue
    const add = (k: number, px: number, py: number, pz: number, across: number) => {
      const lean = (n: number) => (cellHash(x, z, k + n, seed) - 0.5) * 0.5
      out.push({ ...rock(g, x, z, k, seed, r.shapes), x: px, y: py, z: pz, size: across, tiltX: lean(56), tiltZ: lean(64) })
    }
    add(s, cx, y, cz, size)
    if (cellHash(x, z, s + 24, seed) >= r.companion) continue
    // a cluster: 1–2 smaller companion stones nestled beside the main boulder
    const k = size * 0.52
    const side = cellHash(x, z, s + 32, seed) < 0.5 ? -1 : 1
    const bx = cx - dx * size * 0.34 + dz * side * size * 0.52
    const bz = cz - dz * size * 0.34 + dx * side * size * 0.52
    if (!reaches(g, bx, y, bz, k, r.overhang, r.cliffHeight)) add(s + 40, bx, y - size * 0.06, bz, k)
    if (cellHash(x, z, s + 36, seed) >= r.companion * 0.85) continue
    const k2 = size * 0.34
    const ex = cx - dx * size * 0.28 - dz * side * size * 0.44
    const ez = cz - dz * size * 0.28 - dx * side * size * 0.44
    if (!reaches(g, ex, y, ez, k2, r.overhang, r.cliffHeight)) add(s + 44, ex, y - size * 0.1, ez, k2)
  }
}
