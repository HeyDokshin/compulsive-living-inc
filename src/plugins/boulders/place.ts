/**
 * Where the boulders go: along the island's banks (sea, rivers, ponds) and at the foot of cliffs
 * too high to climb, as on the concept art — big rocks under raised banks, smaller ones along
 * grassy shores, a pebble here and there on the beaches. They stand in the water or against the
 * cliff face, never on a cell one walks on.
 *
 * Deterministic: each spot is decided by a hash of its cell, its side and the world's seed (no
 * random sequence), so the same world always gets the same rocks, an edit only changes the rocks
 * next to it, and nothing has to be saved. Pure: no three.js, tested in Vitest.
 */

export interface Ground {
  sizeX: number
  sizeZ: number
  /** Per column (x + z·sizeX): Y above the highest solid block (where things stand). */
  land: Int16Array
  /** Per column: Y of the water's surface over it, or 0 when its top is not water. */
  water: Int16Array
  /** Per column: 1 where the top block is sand (beaches get pebbles, not boulders). */
  sand: Uint8Array
  /** Per column: 1 where nothing may go (stairs, buildings, things standing there). */
  blocked?: Uint8Array
}

export interface BoulderRules {
  /** Chance of a rock per bank cell side: under a raised bank, along a level grassy shore, on a beach. */
  raisedBank: number
  shore: number
  beach: number
  /** Rocky stretches of the beaches: their share (0…1), the chance there, and their size (a share of `size`). */
  rocky: number
  rockyChance: number
  rockyScale: number
  /** Chance of a rock per cliff cell side (cliffs at least `cliffHeight` blocks high). */
  cliff: number
  cliffHeight: number
  /** Size (blocks across) of a rock under a raised bank; level shores get `shoreScale` of it, beaches `beachScale`. */
  size: number
  shoreScale: number
  beachScale: number
  /** How far a rock may reach over ground one walks on (blocks): nobody should stand inside one. */
  overhang: number
  /** The same at the foot of a cliff. */
  cliffOut: number
  /** How much sizes vary (0…1). */
  sizeJitter: number
  /** Chance of a smaller second rock beside one. */
  companion: number
  /** Rocks come in clusters: scale of the cluster noise (per block) and how strongly it rules (0…1). */
  clusterScale: number
  clustering: number
  /** Rock shapes to choose from. */
  shapes: number
}

export interface RockSite {
  /** Where its bottom's middle is. */
  x: number
  y: number
  z: number
  /** Blocks across. */
  size: number
  rotY: number
  /** Lean (radians) around x and z. */
  tiltX: number
  tiltZ: number
  shape: number
  /** 0…1: a per-rock shade of the stone. */
  tone: number
}

const SIDES: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

/** A hash of integers to 0…1 (one stream per `k`). */
export function cellHash(x: number, z: number, k: number, seed: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(k | 0, 0x9e3779b1) ^ Math.imul(seed | 0, 0x85ebca77)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

/** Smooth value noise in 0…1 over the hash. */
function noise(x: number, z: number, seed: number): number {
  const x0 = Math.floor(x)
  const z0 = Math.floor(z)
  let fx = x - x0
  let fz = z - z0
  fx = fx * fx * (3 - 2 * fx)
  fz = fz * fz * (3 - 2 * fz)
  const a = cellHash(x0, z0, 7, seed)
  const b = cellHash(x0 + 1, z0, 7, seed)
  const c = cellHash(x0, z0 + 1, 7, seed)
  const d = cellHash(x0 + 1, z0 + 1, 7, seed)
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz
}

/** All the rocks of a piece of ground (pass `out` to reuse the list). */
export function placeBoulders(g: Ground, seed: number, r: BoulderRules, out: RockSite[] = []): RockSite[] {
  out.length = 0
  const { sizeX, sizeZ } = g
  const blocked = (i: number) => !!g.blocked && g.blocked[i] === 1
  /** Does a rock there reach too far over a cell one can stand in, or at all into something standing? */
  const over = (cx: number, y: number, cz: number, size: number, out: number): boolean => {
    const half = size / 2
    for (let z = Math.floor(cz - half); z <= Math.floor(cz + half); z++)
      for (let x = Math.floor(cx - half); x <= Math.floor(cx + half); x++) {
        if (x < 0 || z < 0 || x >= sizeX || z >= sizeZ) continue
        const i = x + z * sizeX
        const solid = blocked(i)
        // ground a cliff higher is the rock the stone leans on
        if (!solid && (g.water[i]! > 0 || g.land[i]! - y >= r.cliffHeight)) continue
        // how deep the rock's outline goes into the cell
        const gapX = Math.max(0, x - cx, cx - x - 1)
        const gapZ = Math.max(0, z - cz, cz - z - 1)
        if (half - Math.hypot(gapX, gapZ) > (solid ? 0 : out) + 1e-6) return true
      }
    return false
  }
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      if (blocked(i)) continue
      const wet = g.water[i]! > 0
      for (let s = 0; s < 4; s++) {
        const [dx, dz] = SIDES[s]!
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
        const j = nx + nz * sizeX
        if (blocked(j) || g.water[j]! > 0) continue
        let chance: number
        let size: number
        let y: number
        if (wet) {
          // a bank: this cell is water, the next one land
          const surface = g.water[i]!
          const rise = g.land[j]! - surface
          if (rise < 0) continue
          if (rise >= 1) {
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
          // its foot in the water, its top up the bank
          y = surface + Math.min(rise, 1.5) * 0.4 - size * 0.18
        } else {
          // a cliff: this cell is low ground, the next one at least `cliffHeight` higher
          const rise = g.land[j]! - g.land[i]!
          if (rise < r.cliffHeight) continue
          chance = r.cliff
          size = r.size * (0.8 + 0.1 * Math.min(rise, 4))
          y = g.land[i]! - 0.1
        }
        const cluster = 1 - r.clustering + r.clustering * 2 * noise(x * r.clusterScale, z * r.clusterScale, seed)
        if (cellHash(x, z, s, seed) >= chance * cluster) continue
        size *= 1 + (cellHash(x, z, s + 8, seed) - 0.5) * 2 * r.sizeJitter
        // on the cell's side towards the land, wandering along it: in the water a little off the bank
        // (over the bank's rounded lip only), at a cliff sunk into its face (the ground below stays free)
        const along = (cellHash(x, z, s + 16, seed) - 0.5) * 0.7
        const off = wet ? Math.min(0.5 - size * 0.22, 0.5 - size / 2 + r.overhang) : Math.max(0.5 + size * 0.12, 0.5 + size / 2 - r.cliffOut)
        const reach = wet ? r.overhang : r.cliffOut
        const cx = x + 0.5 + dx * off + dz * along
        const cz = z + 0.5 + dz * off + dx * along
        // round a corner of the bank it may still come over someone's ground, or something standing there
        if (over(cx, y, cz, size, reach)) continue
        out.push(rock(cx, y, cz, size, x, z, s, seed, r.shapes))
        if (cellHash(x, z, s + 24, seed) < r.companion) {
          // a cluster: 1–2 smaller companion stones nestled beside the main boulder
          const k = size * 0.52
          const side = cellHash(x, z, s + 32, seed) < 0.5 ? -1 : 1
          const bx = cx - dx * size * 0.34 + dz * side * size * 0.52
          const bz = cz - dz * size * 0.34 + dx * side * size * 0.52
          if (!over(bx, y, bz, k, reach)) out.push(rock(bx, y - size * 0.06, bz, k, x, z, s + 40, seed, r.shapes))
          if (cellHash(x, z, s + 36, seed) < r.companion * 0.85) {
            const k2 = size * 0.34
            const ex = cx - dx * size * 0.28 - dz * side * size * 0.44
            const ez = cz - dz * size * 0.28 - dx * side * size * 0.44
            if (!over(ex, y, ez, k2, reach)) out.push(rock(ex, y - size * 0.1, ez, k2, x, z, s + 44, seed, r.shapes))
          }
        }
      }
    }
  return out
}

function rock(x: number, y: number, z: number, size: number, cx: number, cz: number, k: number, seed: number, shapes: number): RockSite {
  return {
    x,
    y,
    z,
    size,
    rotY: cellHash(cx, cz, k + 48, seed) * Math.PI * 2,
    tiltX: (cellHash(cx, cz, k + 56, seed) - 0.5) * 0.5,
    tiltZ: (cellHash(cx, cz, k + 64, seed) - 0.5) * 0.5,
    shape: Math.min(shapes - 1, Math.floor(cellHash(cx, cz, k + 72, seed) * shapes)),
    tone: cellHash(cx, cz, k + 80, seed),
  }
}
