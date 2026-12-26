/** What the placement of the boulders works on: the ground, the rules, the rocks; and what the banks (`place.ts`) and the cliffs (`cliffs.ts`) share. Pure. */
import type { BankLean } from '@sdk'
import { cellHash, noise } from './hash'

export interface Ground {
  sizeX: number
  sizeZ: number
  /** Per column (x + z·sizeX): Y above the highest solid block (where things stand). */
  land: Int16Array
  /** Per column: Y of the water's surface over it, or 0 when its top is not water. */
  water: Int16Array
  /** Per column: 1 where the top block is sand (beaches get pebbles, not boulders). */
  sand: Uint8Array
  /** Per column: 1 where nothing may go and nobody walks (buildings, things standing there, dug holes). */
  blocked: Uint8Array
  /** Per column: 1 where one walks and no rock may lie: paths, what lies there, the ground before a building. */
  kept: Uint8Array
  /** Per column: 1 where the wall it makes was built, or its land put on, by the player: no rock leans on it. */
  made: Uint8Array
  /** Per column: what its place makes of the stones (`places.ts`); none: the island has no zones. */
  place?: { banks: Float32Array; cliffs: Float32Array; loose: Float32Array }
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
  /** Chance that a cell at the foot of a cliff at least `cliffHeight` blocks high takes part, and how far apart (cells) groups there are. */
  cliff: number
  cliffHeight: number
  cliffApart: number
  /** The main stone of a group (blocks across), and how many of the groups have none, only small ones. */
  cliffSize: number
  cliffSmall: number
  /** The big stone of a loose group in the open (blocks across). */
  looseSize: number
  /** How deep in the ground a stone there sits (a share of its size), how far it stands from the bank (the same), how it leans at most (radians). */
  cliffSink: number
  cliffOff: number
  cliffTilt: number
  /** Share of a stone that has to be seen: more of it in the bank or the ground, and it is left out. */
  cliffSeen: number
  /** Size (blocks across) of a rock under a raised bank; level shores get `shoreScale` of it, beaches `beachScale`. */
  size: number
  shoreScale: number
  beachScale: number
  /** How far a rock may reach over ground one walks on (blocks): nobody should stand inside one. */
  overhang: number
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

/** What the rocks are placed by besides the ground: the stones' own points (per shape, x y z…), and how the drawn banks lean out. */
export interface Lay {
  seed: number
  rules: BoulderRules
  points: readonly Float32Array[]
  bank: BankLean
}

export interface RockSite {
  /** Which rock it is: its cell, then its place among those of the cell. Rocks are kept in this order. */
  id: number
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
  /** On dry land it stands in the way of its cell: a circle of this radius (0: it does not). */
  bars: number
}

/** Rocks a cell can have at most (`RockSite.id`). */
export const PER_CELL = 128

/** What decides about a rock lies no further (cells) from its cell than this. */
export const REACH = 5

/** Does a rock there reach further than `over` over a cell one can stand in (but `own`, which it takes), or at all into one where none may lie? */
export function reaches(g: Ground, cx: number, y: number, cz: number, size: number, over: number, cliffHeight: number, own = -1): boolean {
  const half = size / 2
  for (let z = Math.floor(cz - half); z <= Math.floor(cz + half); z++)
    for (let x = Math.floor(cx - half); x <= Math.floor(cx + half); x++) {
      if (x < 0 || z < 0 || x >= g.sizeX || z >= g.sizeZ) continue
      const i = x + z * g.sizeX
      if (i === own) continue
      const shut = g.blocked[i] === 1 || g.kept[i] === 1
      // ground a cliff higher is the rock the stone leans on
      if (!shut && (g.water[i]! > 0 || g.land[i]! - y >= cliffHeight)) continue
      // how deep the rock's outline goes into the cell
      const gapX = Math.max(0, x - cx, cx - x - 1)
      const gapZ = Math.max(0, z - cz, cz - z - 1)
      if (half - Math.hypot(gapX, gapZ) > (shut ? 0 : over) + 1e-6) return true
    }
  return false
}

/** How many of the rocks there might be there are at a cell (0…2 of the usual). */
export function clusterAt(x: number, z: number, seed: number, r: Pick<BoulderRules, 'clustering' | 'clusterScale'>): number {
  return 1 - r.clustering + r.clustering * 2 * noise(x * r.clusterScale, z * r.clusterScale, seed)
}

/** The `k`-th rock of a cell: what is the rock's own, wherever it stands. */
export function rock(g: Ground, cx: number, cz: number, k: number, seed: number, shapes: number): RockSite {
  return {
    id: (cx + cz * g.sizeX) * PER_CELL + k,
    x: 0,
    y: 0,
    z: 0,
    size: 0,
    rotY: cellHash(cx, cz, k + 48, seed) * Math.PI * 2,
    tiltX: 0,
    tiltZ: 0,
    shape: Math.min(shapes - 1, Math.floor(cellHash(cx, cz, k + 72, seed) * shapes)),
    tone: cellHash(cx, cz, k + 80, seed),
    bars: 0,
  }
}
