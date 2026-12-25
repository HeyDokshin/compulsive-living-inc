/**
 * Where water lilies float: on ponds, on river water away from its falls, and in bays of the sea shut in by land —
 * never off an open beach. A lily keeps clear of the bank, of rocks and of the next one. Decided per cell by a hash of
 * it and the seed, as the rest of the meadow (`scatter.ts`), and at any quality level as many: they are few
 * (one more, where a low one leaves out the reeds). Pure.
 */
import { nearLand, Top, Water, type MeadowGround } from './land'
import { hash, patch } from './noise'

export interface LilyRules {
  /** Chance per cell of still water: on a pond, on a river, in a bay. */
  pond: number
  river: number
  bay: number
  /** They keep within this many cells of the bank. */
  bank: number
  /** No river is still within this many cells of a fall. */
  fall: number
  /** A bay: from there this share of the directions meets land within so many cells. */
  shut: number
  reach: number
  /** Half across of one of the usual size (blocks), and how much water it leaves between itself and the bank or a rock. */
  half: number
  clear: number
}

/** Spots of a cell tried for one clear of the rocks. */
const SPOTS = 4

/** Looks around a cell of the sea: this many directions, evenly. */
const WAYS = 16
const WAY_X = Array.from({ length: WAYS }, (_, i) => Math.cos((i / WAYS) * Math.PI * 2))
const WAY_Z = Array.from({ length: WAYS }, (_, i) => Math.sin((i / WAYS) * Math.PI * 2))

const inside = (g: MeadowGround, x: number, z: number) => x >= 0 && z >= 0 && x < g.sizeX && z < g.sizeZ
const dry = (g: MeadowGround, x: number, z: number) => inside(g, x, z) && g.top[x + z * g.sizeX] !== Top.Water

/** The share of the directions in which land lies within `reach` cells of (x, z). */
export function shutIn(g: MeadowGround, x: number, z: number, reach: number): number {
  let met = 0
  for (let i = 0; i < WAYS; i++)
    for (let d = 1; d <= reach; d++)
      if (dry(g, Math.round(x + WAY_X[i]! * d), Math.round(z + WAY_Z[i]! * d))) {
        met++
        break
      }
  return met / WAYS
}

/** Does the water keep one height within so many cells of (x, z)? */
function level(g: MeadowGround, x: number, z: number, reach: number): boolean {
  const s = g.surface[x + z * g.sizeX]
  for (let dz = -reach; dz <= reach; dz++)
    for (let dx = -reach; dx <= reach; dx++)
      if (inside(g, x + dx, z + dz) && !dry(g, x + dx, z + dz) && g.surface[x + dx + (z + dz) * g.sizeX] !== s) return false
  return true
}

/** Is any cell round this one dry? */
function beside(g: MeadowGround, x: number, z: number): boolean {
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dry(g, x + dx, z + dz)) return true
  return false
}

/** How likely a lily is in a cell of water: 0 where the water is not still. */
function chance(g: MeadowGround, x: number, z: number, r: LilyRules): number {
  const kind = g.water[x + z * g.sizeX]
  if (kind === Water.Pond) return r.pond
  if (kind === Water.River) return r.river > 0 && level(g, x, z, r.fall) ? r.river : 0
  // (the surf runs up the cells right by the shore)
  return r.bay > 0 && !beside(g, x, z) && shutIn(g, x, z, r.reach) >= r.shut ? r.bay : 0
}

/** Would a lily grow here, were there none beside it? */
function wants(g: MeadowGround, x: number, z: number, seed: number, r: LilyRules): boolean {
  if (!inside(g, x, z) || dry(g, x, z) || (g.blocked && g.blocked[x + z * g.sizeX])) return false
  // (they gather: more of them in some parts of the water than in others)
  const roll = hash(x, z, 120, seed) / Math.min(1, 0.3 + 1.2 * patch(x * 0.3 + 23, z * 0.3 - 7, seed))
  if (roll >= Math.max(r.pond, r.river, r.bay)) return false
  return nearLand(g, x, z, r.bank) && roll < chance(g, x, z, r)
}

export interface Lily {
  x: number
  z: number
  size: number
}

/** The lily of a cell of water, into `out`; false if it has none. */
export function lilyAt(g: MeadowGround, x: number, z: number, seed: number, r: LilyRules, out: Lily): boolean {
  if (!wants(g, x, z, seed, r)) return false
  // of two side by side only one grows
  const mine = hash(x, z, 120, seed)
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) if ((dx || dz) && hash(x + dx, z + dz, 120, seed) < mine && wants(g, x + dx, z + dz, seed, r)) return false
  // smaller by the bank, and as far from it as it is wide
  const w = dry(g, x - 1, z)
  const e = dry(g, x + 1, z)
  const n = dry(g, x, z - 1)
  const s = dry(g, x, z + 1)
  out.size = (w || e || n || s ? 0.55 : 0.75) + 0.35 * hash(x, z, 124, seed)
  const off = r.half * out.size + r.clear
  const place = (lo: number, hi: number, k: number) => (lo > hi ? (lo + hi) / 2 : lo + (hi - lo) * hash(x, z, k, seed))
  const y = g.surface[x + z * g.sizeX]!
  for (let i = 0; i < SPOTS; i++) {
    out.x = x + place(w ? off : 0.2, e ? 1 - off : 0.8, 121 + i * 10)
    out.z = z + place(n ? off : 0.2, s ? 1 - off : 0.8, 122 + i * 10)
    if (!g.rock?.(out.x, out.z, off, y - 0.3, y + 0.3)) return true
  }
  return false
}

/** How many cells away a change of the ground may still tell a lily from none. */
export const lilyReach = (r: LilyRules): number => Math.max(r.reach, r.bank, r.fall) + 1
