/**
 * What grows where on the meadow, decided per cell from a hash of the cell and the world's seed (no
 * random sequence): grass tufts thick on lawns in drifting patches, clover in clumps, a pebble here
 * and there, shells on the beaches, reeds in the shallows along the banks, lilies on still water
 * (`lilies.ts`). The same world always gets the same meadow, an edit changes only the cells it
 * touches, and nothing has to be saved.
 *
 * Plants keep off a cell's rounded edges where the ground drops away (the rounded mesh sinks there),
 * so nothing floats. Pure: no three.js, tested in Vitest.
 */

import { tallness, thickness } from './growth'
import { Top, nearLand, type Area, type MeadowGround } from './land'
import { lilyAt, type Lily, type LilyRules } from './lilies'
import { hash, patch } from './noise'
import { ANYWHERE, type PlaceRules, type Spot } from './places'
import { growWild } from './wild'

/** What can be taken out of a cell of the meadow. */
export const Took = { Grass: 1, Stone: 2, Bush: 4, Bloom: 8, All: 15 } as const

export interface MeadowRules {
  /** Tufts per lawn cell at the thickest (before `density`). */
  tufts: number
  /** Patches across a block (smaller = larger patches), and how much the thin parts thin out (0…1). */
  patchScale: number
  patchiness: number
  /** Chance per lawn cell of a clover clump, a pebble; per sand cell of a shell or a pebble. */
  clover: number
  pebbles: number
  shells: number
  /** Chance per bank cell (water beside land) of reeds. */
  reeds: number
  /** Where lilies float (none if left out). */
  lily?: LilyRules
  /** Overall share (the quality level's vegetation density). */
  density: number
  /** The grass alone, over that: how many times thicker its tufts stand (the quality level's; 1 if absent). */
  grass?: number
  /**
   * 0…1: how much a cell's tufts gather into clumps around a spot of their own instead of spreading
   * evenly (no grid of grass), and how much larger patches of tall grass stand out.
   */
  clump?: number
  /** How much thicker the grass grows along the edges of a lawn (sand, banks, trails). */
  edging?: number
  tall?: number
  /**
   * Bushes: chance per lawn cell at the foot of a terrace, next to something standing (a tree, a rock,
   * a house), and anywhere (in patches).
   */
  bushEdge?: number
  bushNear?: number
  bushField?: number
  /** Wildflowers: the share of the lawn their patches cover, flowers per cell there, how many colours a patch mixes (0…1). */
  bloomShare?: number
  bloomPer?: number
  bloomMix?: number
  /** …and how far they stray from the patch's colour (0…1). */
  bloomStray?: number
  /** More of them in each cell that has any: they stand in clumps, and no more cells have them. */
  bloomClump?: number
  /** Where a lawn ends (a path, sand, a bank, beside a trail): added to the chance of a bush, and to the flowers per cell. */
  borderBush?: number
  borderBloom?: number
  /** Short grass all over the lawns (`Kind.Turf`): how tall it stands (a share of its height; 0 = none). */
  turf?: number
  /** The share of lawn cells whose grass has gone to seed. */
  plumes?: number
  /** Snow lies about: no wildflower is in bloom. Where they grew a dry stalk stands in this share of the cells (left out: they bloom). */
  withered?: number
  /** What each of the island's places makes of all this (by `MeadowGround.place`), and what is about its landmarks; none: it is alike everywhere. */
  byPlace?: readonly PlaceRules[]
  spots?: readonly Spot[]
  /** Mushrooms: how many of them there are at this time of the year (0…1). */
  mushrooms?: number
  /** Of how many models the places' flowers and bushes are. */
  bloomModels?: number
  shrubModels?: number
}

/** One thing that grows or lies there: kinds are drawn one mesh each. */
export const enum Kind {
  Tuft = 0,
  Clover = 1,
  Pebble = 2,
  Shell = 3,
  Reed = 4,
  Lily = 5,
  Bush = 6,
  Bloom = 7,
  /** A whole cell of short grass (`size` is its height: the mesh covers the cell). */
  Turf = 8,
  /** Tall grass with seed heads. */
  Plume = 9,
  // …and what grows only in some places (`wild.ts`)
  Fern = 10,
  Mushroom = 11,
  Iris = 12,
  /** Beach grass. */
  Marram = 13,
  Moss = 14,
}
export const KINDS = 15

/**
 * Per kind, 6 numbers per item: x, y, z (where its base stands), turn (radians), size (1 = usual),
 * tint (0…1: which way its colour leans — dry or lush, light or dark).
 */
export interface Meadow {
  items: Float32Array[]
  counts: Int32Array
}

export const STRIDE = 6

/** How far in from a side where the ground drops away (or water starts) things keep. */
const EDGE = 0.28
/** …unless it is a straight edge, no corner of it cut round: there the grass goes nearly to the brink. */
const BRINK = 0.1
/** A bush keeps its middle this far from a rock (blocks, for one of the usual size). */
const BUSH_OFF = 0.12
/** …and from any side at all. */
const INSET = 0.04
const MAX_PER_CELL = 10
/** Worn this much (0…1) the ground is a trail: no bush or flower stands on it. */
const TRAIL = 0.2

/**
 * Where lawns end: cells of lawn beside a drop, water, sand, a path or a trodden trail (1 each). More bushes and flowers
 * grow there, but not where something stands or lies already (`taken`). Pass `out` to reuse its array.
 */
export function lawnEdges(g: MeadowGround, taken?: Uint8Array, out?: Uint8Array): Uint8Array {
  const { sizeX, sizeZ } = g
  const edges = out && out.length === sizeX * sizeZ ? out : new Uint8Array(sizeX * sizeZ)
  const ends = (x: number, z: number, h: number) => {
    if (x < 0 || z < 0 || x >= sizeX || z >= sizeZ) return true
    const j = x + z * sizeX
    if (g.land[j]! < h || g.top[j] === Top.Water) return true
    return g.land[j] === h && (g.top[j] !== Top.Lawn || (!!g.worn && g.worn[j]! / 255 >= TRAIL))
  }
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      const h = g.land[i]!
      const lawn = g.top[i] === Top.Lawn && !taken?.[i]
      edges[i] = lawn && (ends(x - 1, z, h) || ends(x + 1, z, h) || ends(x, z - 1, h) || ends(x, z + 1, h)) ? 1 : 0
    }
  return edges
}

/** Grow the meadow over a piece of ground, or over an `area` of it alone. Pass `out` to reuse its arrays. */
export function growMeadow(g: MeadowGround, seed: number, r: MeadowRules, out?: Meadow, area?: Area): Meadow {
  const m: Meadow = out ?? { items: Array.from({ length: KINDS }, () => new Float32Array(0)), counts: new Int32Array(KINDS) }
  m.counts.fill(0)
  const { sizeX, sizeZ } = g
  const at = (x: number, z: number) => x + z * sizeX
  const inside = (x: number, z: number) => x >= 0 && z >= 0 && x < sizeX && z < sizeZ
  const free = (i: number) => !g.blocked || g.blocked[i] === 0
  const push = (k: Kind, x: number, y: number, z: number, turn: number, size: number, tint: number) => {
    // nothing grows out of a rock (reeds and lilies have looked for a free place already; turf is the ground of its cell)
    if (k !== Kind.Turf && k !== Kind.Reed && k !== Kind.Lily && g.rock?.(x, z, k === Kind.Bush ? BUSH_OFF * size : 0, y, y + 0.5)) return
    const n = m.counts[k]!
    let a = m.items[k]!
    if ((n + 1) * STRIDE > a.length) {
      const b = new Float32Array(Math.max(64 * STRIDE, a.length * 2))
      b.set(a)
      m.items[k] = a = b
    }
    const o = n * STRIDE
    a[o] = x
    a[o + 1] = y
    a[o + 2] = z
    a[o + 3] = turn
    a[o + 4] = size
    a[o + 5] = tint
    m.counts[k] = n + 1
  }
  // the part of a cell things may stand on: in from the sides where the ground drops or water starts
  const box = [0, 0, 0, 0]
  /** Does the ground keep its height (and stay dry) on all sides of the cell? */
  let level = true
  const span = (x: number, z: number) => {
    const i = at(x, z)
    const h = g.land[i]!
    const low = (nx: number, nz: number) => {
      if (!inside(nx, nz)) return true
      const j = at(nx, nz)
      return g.land[j]! < h || g.top[j] === Top.Water
    }
    const w = low(x - 1, z)
    const e = low(x + 1, z)
    const n = low(x, z - 1)
    const s = low(x, z + 1)
    level = !(w || e || n || s)
    const edge = (w || e) && (n || s) ? EDGE : BRINK
    box[0] = x + (w ? edge : INSET)
    box[1] = x + 1 - (e ? edge : INSET)
    box[2] = z + (n ? edge : INSET)
    box[3] = z + 1 - (s ? edge : INSET)
  }
  const lily: Lily = { x: 0, z: 0, size: 1 }
  const places = r.byPlace
  const rulesAt = (i: number) => places?.[g.place?.[i] ?? 0] ?? ANYWHERE
  /** What the place on the bank of a cell of water makes of it. */
  const bankOf = (x: number, z: number): PlaceRules => {
    if (!places) return ANYWHERE
    for (let d = 0; d < 5; d++) {
      const nx = x + (d === 1 ? 1 : d === 2 ? -1 : 0)
      const nz = z + (d === 3 ? 1 : d === 4 ? -1 : 0)
      if (inside(nx, nz) && g.place?.[at(nx, nz)]) return rulesAt(at(nx, nz))
    }
    return ANYWHERE
  }
  const edges = r.borderBush || r.borderBloom ? (g.edges ?? lawnEdges(g)) : null

  const { x0, z0, x1, z1 } = area ?? { x0: 0, z0: 0, x1: sizeX, z1: sizeZ }
  for (let z = z0; z < z1; z++)
    for (let x = x0; x < x1; x++) {
      const i = at(x, z)
      if (!free(i)) continue
      const top = g.top[i]
      const took = g.took ? g.took[i]! : 0
      const y = g.land[i]!
      const here = rulesAt(i)
      if (top === Top.Lawn) {
        span(x, z)
        // thick in some places, thin in others, never bare — except where it is trodden bare
        const p = patch(x * r.patchScale, z * r.patchScale, seed)
        const thick = 1 - r.patchiness + r.patchiness * Math.min(1, p * 1.6)
        const bare = g.worn ? g.worn[i]! / 255 : 0
        const trodden = bare <= 0.25 ? 1 : bare >= 0.55 ? 0 : 1 - (bare - 0.25) / 0.3
        const borderSand =
          (inside(x - 1, z) && g.top[at(x - 1, z)] === Top.Sand) ||
          (inside(x + 1, z) && g.top[at(x + 1, z)] === Top.Sand) ||
          (inside(x, z - 1) && g.top[at(x, z - 1)] === Top.Sand) ||
          (inside(x, z + 1) && g.top[at(x, z + 1)] === Top.Sand)
        // the edges of lawns grow over: along sand, water and trails
        // (the box keeps further in from a side that drops or is water)
        const inset = (INSET + BRINK) / 2
        const bank = box[0]! - x > inset || x + 1 - box[1]! > inset || box[2]! - z > inset || z + 1 - box[3]! > inset
        const edging = borderSand || bank || (bare > 0.08 && bare < 0.5) ? (r.edging ?? 0) : 0
        const want = r.tufts * Math.min(1.3, thick + edging) * r.density * (r.grass ?? 1) * trodden * here.tufts
        // the cell's tufts gather around a spot of their own; tall grass in larger patches
        // (thicker grass spreads over the cell: more of it in one clump is not seen)
        const clump = (r.clump ?? 0) / Math.max(1, r.grass ?? 1)
        const cu = hash(x, z, 80, seed)
        const cv = hash(x, z, 81, seed)
        const tall = here.tall + (r.tall ?? 0) * (patch(x * r.patchScale * 0.6 + 41, z * r.patchScale * 0.6 - 13, seed) - 0.4) * 1.5
        let n = Math.floor(want)
        if (hash(x, z, 1, seed) < want - n) n++
        n = Math.min(n, MAX_PER_CELL)
        // what was pulled up comes back: few and short at first
        const grown = took & Took.Grass ? 0 : (g.grown ? g.grown[i]! : 255) / 255
        n = Math.round(n * thickness(grown))
        const height = tallness(grown)
        for (let k = 0; k < n; k++) {
          const u = hash(x, z, 10 + k, seed)
          const v = hash(x, z, 20 + k, seed)
          push(
            Kind.Tuft,
            box[0]! + (box[1]! - box[0]!) * (u + (cu - u) * clump),
            y,
            box[2]! + (box[3]! - box[2]!) * (v + (cv - v) * clump),
            hash(x, z, 30 + k, seed) * Math.PI * 2,
            (0.75 + 0.5 * hash(x, z, 40 + k, seed) * (0.5 + 0.5 * thick)) * Math.max(0.5, tall) * height,
            patch(x * r.patchScale * 2.3 + 17, z * r.patchScale * 2.3, seed),
          )
        }
        if (r.turf && grown > 0 && level && bare < 0.9) {
          const lush = 0.75 + 0.5 * p
          push(
            Kind.Turf,
            x + 0.5,
            y,
            z + 0.5,
            Math.floor(hash(x, z, 180, seed) * 4) * (Math.PI / 2),
            r.turf * lush * height * here.turf,
            patch(x * r.patchScale * 2.3 + 17, z * r.patchScale * 2.3, seed),
          )
        }
        // where it is let be it goes to seed, in the taller patches first
        if (r.plumes && grown >= 1 && bare < 0.1 && hash(x, z, 181, seed) < r.plumes * Math.max(0, tall - 0.6) * r.density * here.plumes) {
          push(
            Kind.Plume,
            mid(box, 0, hash(x, z, 182, seed)),
            y,
            mid(box, 2, hash(x, z, 183, seed)),
            hash(x, z, 184, seed) * 6.283,
            0.8 + 0.4 * hash(x, z, 185, seed),
            hash(x, z, 186, seed),
          )
        }
        // clover in clumps where the patches are lush
        if (grown >= 0.5 && hash(x, z, 2, seed) < r.clover * r.density * (p * 2 + edging) * trodden * here.clover) {
          push(
            Kind.Clover,
            mid(box, 0, hash(x, z, 3, seed)),
            y,
            mid(box, 2, hash(x, z, 4, seed)),
            hash(x, z, 5, seed) * 6.283,
            0.8 + 0.4 * hash(x, z, 6, seed),
            hash(x, z, 7, seed),
          )
        }
        // pebbles & seam details: richer along grass/sand transitions and trails
        if (!(took & Took.Stone) && hash(x, z, 8, seed) < r.pebbles * r.density * (1 + bare * 8 + (borderSand ? 2.5 : 0)) * here.pebbles) {
          push(
            Kind.Pebble,
            mid(box, 0, hash(x, z, 9, seed)),
            y,
            mid(box, 2, hash(x, z, 50, seed)),
            hash(x, z, 51, seed) * 6.283,
            0.55 + 0.65 * hash(x, z, 52, seed),
            hash(x, z, 53, seed),
          )
        }
        // a bush the player planted stands whatever is trodden there
        const planted = !!g.planted && g.planted[i] !== 0
        if (planted)
          push(
            Kind.Bush,
            x + 0.5,
            y,
            z + 0.5,
            hash(x, z, 93, seed) * 6.283,
            0.8 + 0.4 * hash(x, z, 94, seed),
            oneOf(here.shrubs, hash(x, z, 95, seed), r.shrubModels),
          )
        if (bare < TRAIL) {
          // bushes: at the foot of terraces, by what stands on the lawn, now and then in the open
          let wallX = 0
          let wallZ = 0
          let near = false
          for (let d = 0; d < 4; d++) {
            const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0)
            const nz = z + (d === 2 ? 1 : d === 3 ? -1 : 0)
            if (!inside(nx, nz)) continue
            const j = at(nx, nz)
            if (g.land[j]! > y) ((wallX += nx - x), (wallZ += nz - z))
            if (g.blocked && g.blocked[j] === 1) near = true
          }
          const wall = wallX !== 0 || wallZ !== 0
          const border = edges ? edges[i]! : 0
          const chance =
            border * (r.borderBush ?? 0) + (wall ? (r.bushEdge ?? 0) : 0) + (near ? (r.bushNear ?? 0) : 0) + (r.bushField ?? 0) * Math.max(0, p - 0.35) * 3
          if (!planted && !(took & Took.Bush) && chance > 0 && hash(x, z, 90, seed) < chance * r.density * here.bushes) {
            push(
              Kind.Bush,
              x + 0.5 + wallX * 0.22 + (hash(x, z, 91, seed) - 0.5) * 0.3,
              y,
              z + 0.5 + wallZ * 0.22 + (hash(x, z, 92, seed) - 0.5) * 0.3,
              hash(x, z, 93, seed) * 6.283,
              0.75 + 0.5 * hash(x, z, 94, seed),
              oneOf(here.shrubs, hash(x, z, 95, seed), r.shrubModels),
            )
          }
          // wildflowers in patches, each patch mostly one or two colours
          const share = here.blooms < 0 ? (r.bloomShare ?? 0) : here.blooms
          const fringe = border * (r.borderBloom ?? 0)
          if ((share > 0 || fringe > 0) && !(took & Took.Bloom)) {
            const bp = patch(x * 0.11 + 57, z * 0.11 - 31, seed)
            const inPatch = Math.max(0, (bp - (1 - share)) / Math.max(0.05, share))
            if (inPatch > 0 || fringe > 0) {
              // (thicker along trails and banks, where they get the sun)
              const want = ((r.bloomPer ?? 2) * Math.min(1, inPatch * 2.5) * (1 + edging) + fringe) * r.density * here.bloomPer
              let n = Math.floor(want)
              if (hash(x, z, 100, seed) < want - n) n++
              if (n) n += Math.floor((r.bloomClump ?? 0) * r.density + hash(x, z, 101, seed))
              const hue = patch(x * 0.045 + 300, z * 0.045 + 17, seed)
              if (r.withered !== undefined) {
                if (n && grown >= 1 && hash(x, z, 171, seed) < r.withered)
                  push(
                    Kind.Plume,
                    mid(box, 0, hash(x, z, 130, seed)),
                    y,
                    mid(box, 2, hash(x, z, 140, seed)),
                    hash(x, z, 150, seed) * 6.283,
                    0.6 + 0.45 * hash(x, z, 160, seed),
                    hash(x, z, 172, seed),
                  )
                n = 0
              }
              for (let k = 0; k < Math.min(n, 5); k++) {
                const own = hash(x, z, 110 + k, seed)
                // (a few of the kinds next to the patch's own)
                const c = own < (r.bloomMix ?? 0.25) ? Math.abs(hue + (hash(x, z, 120 + k, seed) - 0.5) * (r.bloomStray ?? 1)) : hue
                push(
                  Kind.Bloom,
                  mid(box, 0, hash(x, z, 130 + k, seed)),
                  y,
                  mid(box, 2, hash(x, z, 140 + k, seed)),
                  hash(x, z, 150 + k, seed) * 6.283,
                  0.8 + 0.45 * hash(x, z, 160 + k, seed),
                  oneOf(here.flowers, c < 1 ? c : 1.998 - c, r.bloomModels),
                )
              }
            }
          }
        }
      } else if (top === Top.Sand) {
        span(x, z)
        if (!(took & Took.Stone) && hash(x, z, 60, seed) < r.shells * r.density) {
          push(
            Kind.Shell,
            mid(box, 0, hash(x, z, 61, seed)),
            y,
            mid(box, 2, hash(x, z, 62, seed)),
            hash(x, z, 63, seed) * 6.283,
            0.7 + 0.5 * hash(x, z, 64, seed),
            hash(x, z, 65, seed),
          )
        }
        if (!(took & Took.Stone) && hash(x, z, 66, seed) < r.pebbles * r.density * 1.5 * here.pebbles) {
          push(
            Kind.Pebble,
            mid(box, 0, hash(x, z, 67, seed)),
            y,
            mid(box, 2, hash(x, z, 68, seed)),
            hash(x, z, 69, seed) * 6.283,
            0.5 + 0.5 * hash(x, z, 70, seed),
            hash(x, z, 71, seed),
          )
        }
      } else if (top === Top.Bare && places) span(x, z)
      if (top === Top.Water) {
        const s = g.surface[i]!
        const depth = Math.ceil(s) - y
        if (depth <= 0) continue
        // reeds stand in the shallows right by the bank, in clumps along it
        if (depth <= 2 && nearLand(g, x, z, 1) && hash(x, z, 80, seed) < r.reeds * r.density * patch(x * 0.35 + 5, z * 0.35, seed) * 2 * bankOf(x, z).reeds) {
          const n = 2 + Math.floor(hash(x, z, 81, seed) * 3)
          for (let k = 0; k < n; k++) {
            const rx = x + 0.15 + 0.7 * hash(x, z, 82 + k, seed)
            const rz = z + 0.15 + 0.7 * hash(x, z, 90 + k, seed)
            if (g.rock?.(rx, rz, 0, y, s + 1)) continue
            push(Kind.Reed, rx, y, rz, hash(x, z, 98 + k, seed) * 6.283, 0.7 + 0.6 * hash(x, z, 106 + k, seed), depth / 2)
          }
        } else if (r.lily && lilyAt(g, x, z, seed, r.lily, lily)) {
          push(Kind.Lily, lily.x, s, lily.z, hash(x, z, 123, seed) * 6.283, lily.size, hash(x, z, 125, seed))
        }
      } else if (places) growWild(g, x, z, seed, r, here, box, push)
    }
  return m
}

/** The tint of a plant that is one of a few looks (`list`, numbers of `of` models): as `kindOf` reads it with none left out. */
const oneOf = (list: readonly number[], tint: number, of = 1): number =>
  list.length ? (list[Math.min(list.length - 1, Math.floor(tint * list.length))]! + 0.5) / of : tint

/** Which of `n` kinds a plant is, by its tint: of `few` neighbouring ones, picked anew for each region `at`. */
export function kindOf(tint: number, n: number, few: number, at: number, seed: number): number {
  if (few >= n) return Math.min(n - 1, Math.floor(tint * n))
  return (Math.floor(hash(at, 0, 190, seed) * n) + Math.min(few - 1, Math.floor(tint * few))) % n
}

/**
 * In place of `kindOf` where patches should run on from one region into the next: each region keeps the `few` kinds
 * most of its plants are of, and the rest become the nearest of those. `counts`: plants per region and kind
 * (region · n + kind); returns the kind drawn for each.
 */
export function commonKinds(counts: Int32Array, n: number, few: number): Int32Array {
  const to = new Int32Array(counts.length)
  const kept: number[] = []
  for (let r = 0; r < counts.length; r += n) {
    kept.length = 0
    while (kept.length < Math.min(few, n)) {
      let best = -1
      for (let k = 0; k < n; k++) if (!kept.includes(k) && (best < 0 || counts[r + k]! > counts[r + best]!)) best = k
      if (kept.length && !counts[r + best]!) break
      kept.push(best)
    }
    for (let k = 0; k < n; k++) to[r + k] = kept.reduce((a, b) => (Math.abs(b - k) < Math.abs(a - k) ? b : a))
  }
  return to
}

/** What stands in each cell (`Took` flags; a shell counts as a stone), so it can be taken: added to what `cells` holds. */
export function cellsOf(m: Meadow, sizeX: number, sizeZ: number, cells = new Uint8Array(sizeX * sizeZ)): Uint8Array {
  for (let k = 0; k < KINDS; k++) {
    const flag = FLAG[k]!
    if (!flag) continue
    const a = m.items[k]!
    for (let i = 0; i < m.counts[k]!; i++) {
      const x = Math.floor(a[i * STRIDE]!)
      const z = Math.floor(a[i * STRIDE + 2]!)
      if (x >= 0 && z >= 0 && x < sizeX && z < sizeZ) cells[x + z * sizeX]! |= flag
    }
  }
  return cells
}
/** Per `Kind`. */
const FLAG = [Took.Grass, Took.Grass, Took.Stone, Took.Stone, 0, 0, Took.Bush, Took.Bloom, 0, Took.Grass, Took.Grass, Took.Grass, Took.Grass, 0, 0]

const mid = (box: number[], o: number, t: number) => box[o]! + (box[o + 1]! - box[o]!) * (0.15 + 0.7 * t)
