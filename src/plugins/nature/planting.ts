/**
 * Where the trees, stumps and logs of an island with zones stand (pure): groves with a leading kind and open ground
 * between them, an orchard in loose rows, a tree or two by itself — and what each landmark is known by: the old tree in
 * its clearing, one tree on the islet of a lake, one on the highest rock in the sea.
 */
import type { Services } from '@sdk'
import type { PlantingRules } from './plantingConfig'
import type { TreeKind } from './kinds'
import { pickWeighted } from './looks'

type Zones = Services['terrain:zones']
type Zone = NonNullable<ReturnType<Zones['zoneAt']>>

export interface Ground {
  sizeX: number
  sizeZ: number
  zones: Pick<Zones, 'zoneAt' | 'landmarks'>
  /** The height one stands at, −1 in water. */
  stand(x: number, z: number): number
  /** May a tree stand there: on grass, off the brink? */
  soil(x: number, z: number): boolean
  /** …or at the very brink, where there is no more room: is it grass at all? */
  grass(x: number, z: number): boolean
  /** Is it dry sand? */
  sand(x: number, z: number): boolean
}

export interface PlannedTree {
  x: number
  y: number
  z: number
  kind: string
  /** Hundreds of years old, and as big. */
  old?: boolean
  /** The tree of an islet: it may stand right by the water. */
  shore?: boolean
}

/** Something wooden that lies there (a prefab), `along` the x or the z axis. */
export interface PlannedWood {
  x: number
  y: number
  z: number
  what: 'stump' | 'log' | 'drift'
  along: 'x' | 'z'
}

export interface Planting {
  trees: PlannedTree[]
  wood: PlannedWood[]
}

interface Cell {
  x: number
  z: number
}
/** One place of an island: the cells of a zone that hang together. */
interface Piece {
  zone: Zone
  cells: Cell[]
}

/** Pieces smaller than this are the edge of something else. */
const LEAST = 30

export function piecesOf(g: Pick<Ground, 'sizeX' | 'sizeZ' | 'zones'>): Piece[] {
  const { sizeX, sizeZ } = g
  const seen = new Uint8Array(sizeX * sizeZ)
  const out: Piece[] = []
  for (let z0 = 0; z0 < sizeZ; z0++)
    for (let x0 = 0; x0 < sizeX; x0++) {
      const zone = seen[x0 + z0 * sizeX] ? null : g.zones.zoneAt(x0, z0)
      if (!zone) continue
      const cells: Cell[] = [{ x: x0, z: z0 }]
      seen[x0 + z0 * sizeX] = 1
      for (let head = 0; head < cells.length; head++) {
        const { x, z } = cells[head]!
        for (const [nx, nz] of [
          [x + 1, z],
          [x - 1, z],
          [x, z + 1],
          [x, z - 1],
        ] as const) {
          if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ || seen[nx + nz * sizeX] || g.zones.zoneAt(nx, nz) !== zone) continue
          seen[nx + nz * sizeX] = 1
          cells.push({ x: nx, z: nz })
        }
      }
      if (cells.length >= LEAST) out.push({ zone, cells })
    }
  return out
}

/** The kinds that like a place, by how much; a grove's leader is the likelier the commoner the kind is there. */
const liking = (kinds: readonly TreeKind[], place: string, power: number) =>
  kinds.filter((k) => (k.places[place] ?? 0) > 0).map((k) => ({ id: k.id, weight: k.places[place]! ** power }))

export function plant(g: Ground, rules: PlantingRules, kinds: readonly TreeKind[], foreignShare: number, rng: () => number): Planting {
  const { sizeX } = g
  const { spread } = rules
  rng() // (its first number is much the same for seeds one after another)
  const trees: PlannedTree[] = []
  const wood: PlannedWood[] = []
  const stood = new Set<number>()
  const some = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]!
  const fruits = kinds.filter((k) => k.fruitItem && !k.away)
  const native = some(fruits.filter((k) => !k.exotic))?.id
  const marks = g.zones.landmarks()
  const open = marks.filter((l) => l.kind === 'old_tree')

  /** Is there no tree nearer than `apart` to the middle of a cell? */
  const roomy = (x: number, z: number, apart: number) => {
    const r = Math.ceil(apart)
    for (let dz = -r; dz <= r; dz++)
      for (let dx = -r; dx <= r; dx++) if (stood.has(x + dx + (z + dz) * sizeX) && dx * dx + dz * dz < apart * apart) return false
    return true
  }
  const inClearing = (x: number, z: number) => open.some((l) => Math.hypot(x - l.x, z - l.z) < l.r)
  const put = (x: number, z: number, kind: string | undefined, old = false) => {
    if (!kind) return
    stood.add(x + z * sizeX)
    trees.push({ x, y: g.stand(x, z), z, kind, ...(old ? { old } : {}), ...(g.soil(x, z) ? {} : { shore: true }) })
  }

  // what the landmarks are known by comes first: the rest makes room for it
  for (const l of marks) {
    const kind = () => pickWeighted(liking(kinds, l.kind, 1), rng())?.id
    if (!liking(kinds, l.kind, 1).length) continue
    const at = spotAt(g, l)
    if (at) put(at.x, at.z, kind(), l.kind === 'old_tree')
  }

  /** A grove round a cell: about `many` trees, none nearer than `apart`, most of them of its leading kind. */
  const grove = (c: Cell, many: number, apart: number, free: (x: number, z: number, apart: number) => boolean, kind: () => string): number => {
    const across = Math.sqrt(many / Math.PI) * apart * spread
    let left = Math.max(1, Math.round(many * (0.7 + rng() * 0.6)))
    const want = left
    for (let t = 0; t < want * 30 && left > 0; t++) {
      const a = rng() * Math.PI * 2
      const r = across * Math.sqrt(rng())
      const [x, z] = [Math.round(c.x + Math.cos(a) * r), Math.round(c.z + Math.sin(a) * r)]
      if (!free(x, z, apart * (0.8 + rng() * 0.4))) continue
      put(x, z, kind())
      left--
    }
    return want - left
  }

  const pieces = piecesOf(g)
  for (const { zone, cells } of pieces) {
    const rule = rules[zone]
    const here = new Set(cells.map((c) => c.x + c.z * sizeX))
    /** Is the cell so many cells inside the piece? */
    const within = (x: number, z: number, r: number) =>
      here.has(x - r + z * sizeX) && here.has(x + r + z * sizeX) && here.has(x + (z - r) * sizeX) && here.has(x + (z + r) * sizeX)
    const free = (x: number, z: number, apart: number) =>
      here.has(x + z * sizeX) && g.soil(x, z) && !inClearing(x, z) && !(zone === 'green' && within(x, z, rules.rim)) && roomy(x, z, apart)

    if (zone === 'orchard' && native) {
      // rows along one of the axes, each tree a little off its place, one missing here and there
      const { row, stray, gaps } = rules.rows
      const turned = rng() < 0.5
      const [ox, oz] = [Math.floor(rng() * row), Math.floor(rng() * (row + 1))]
      for (const c of cells) {
        const [a, b] = turned ? [c.z, c.x] : [c.x, c.z]
        if ((a + ox) % row || (b + oz) % (row + 1) || rng() < gaps) continue
        const off = () => (rng() < stray ? (rng() < 0.5 ? 1 : -1) : 0)
        const [x, z] = [c.x + off(), c.z + off()]
        if (free(x, z, row - 1.2)) put(x, z, rng() < foreignShare ? some(fruits).id : native)
      }
    } else {
      const want = Math.round((cells.length / 1000) * rule.per1000)
      const lone = Math.round(want * rules.lone)
      const groves = Math.max(1, Math.round((want - lone) / rule.grove))
      const leaders = liking(kinds, zone, 2)
      const mates = liking(kinds, zone, 1)
      if (!mates.length) continue
      // the groves keep off one another, so that there are glades between them
      const centres: Cell[] = []
      const across = Math.sqrt(rule.grove / Math.PI) * rule.apart * spread
      for (let n = 0; n < groves; n++) {
        let best: Cell | null = null
        let far = -1
        for (let t = 0; t < 24; t++) {
          const c = some(cells)
          if (!g.soil(c.x, c.z)) continue
          const d =
            centres.reduce((m, o) => Math.min(m, Math.hypot(o.x - c.x, o.z - c.z)), across * 2.6) + (within(c.x, c.z, Math.round(across * 0.7)) ? across : 0)
          if (d > far) ((far = d), (best = c))
        }
        if (best) centres.push(best)
      }
      for (const c of centres) {
        const lead = pickWeighted(leaders, rng())!.id
        grove(c, rule.grove, rule.apart, free, () => (rng() < rules.lead ? lead : pickWeighted(mates, rng())!.id))
      }
      for (let left = lone, t = 0; left > 0 && t < lone * 30; t++) {
        const c = some(cells)
        if (!free(c.x, c.z, rule.apart * 1.4)) continue
        put(c.x, c.z, pickWeighted(mates, rng())!.id)
        left--
      }
    }

    // stumps and logs lie between the trees, driftwood on the sand
    const lies = (what: PlannedWood['what'], density: number, ok: (x: number, z: number) => boolean) => {
      const each = (density * cells.length) / 1000
      let left = Math.floor(each) + (rng() < each % 1 ? 1 : 0)
      for (let t = 0; t < 60 * left && left > 0; t++) {
        const c = some(cells)
        const along = rng() < 0.5 ? 'x' : 'z'
        // (what lies takes two cells, on one level, and leaves a way round it)
        const second = what === 'stump' ? c : along === 'x' ? { x: c.x + 1, z: c.z } : { x: c.x, z: c.z + 1 }
        const y = g.stand(c.x, c.z)
        if (!ok(c.x, c.z) || !ok(second.x, second.z) || g.stand(second.x, second.z) !== y) continue
        if (!roomy(c.x, c.z, 1.9) || !roomy(second.x, second.z, 1.9) || inClearing(c.x, c.z)) continue
        stood.add(c.x + c.z * sizeX).add(second.x + second.z * sizeX)
        wood.push({ x: c.x, y, z: c.z, what, along })
        left--
      }
    }
    const { stumps, logs, drift } = rule
    if (stumps) lies('stump', stumps, g.soil)
    if (logs) lies('log', logs, g.soil)
    if (drift) lies('drift', drift, g.sand)
  }
  // an island with a small orchard, or none, has a few trees of its fruit in the meadows
  const bearing = new Set(fruits.map((k) => k.id))
  let short = Math.round((pieces.reduce((n, p) => n + p.cells.length, 0) / 1000) * rules.fruitPer1000) - trees.filter((t) => bearing.has(t.kind)).length
  const lawns = pieces.filter((p) => p.zone === 'meadow' || p.zone === 'orchard').flatMap((p) => p.cells)
  const tries = native && lawns.length ? 40 : 0
  for (let t = 0; short > 0 && t < tries; t++) {
    const { fruitGrove: many } = rules
    const free = (x: number, z: number, apart: number) => g.soil(x, z) && !inClearing(x, z) && g.zones.zoneAt(x, z) !== 'green' && roomy(x, z, apart)
    const c = some(lawns)
    if (free(c.x, c.z, 4)) short -= grove(c, Math.min(many, short), rules.meadow.apart, free, () => native)
  }
  return { trees, wood }
}

/** Where the tree of a landmark stands: nearest its middle, on the highest ground that will do. */
function spotAt(g: Ground, l: { kind: string; x: number; z: number; r: number }): Cell | null {
  let best: Cell | null = null
  let score = -Infinity
  // (an islet is no wider than this; a rock in the sea may be anywhere about the middle of them all)
  const reach = l.kind === 'stacks' ? l.r * 2 : l.kind === 'old_tree' ? l.r / 2 : l.r * 0.6
  for (let z = Math.floor(l.z - reach); z <= l.z + reach; z++)
    for (let x = Math.floor(l.x - reach); x <= l.x + reach; x++) {
      const far = Math.hypot(x - l.x, z - l.z)
      if (far > reach || !g.grass(x, z)) continue
      if (l.kind === 'stacks' && g.zones.zoneAt(x, z)) continue
      // (off the brink if there is any ground that is: an islet may be all brink)
      const s = (l.kind === 'stacks' ? g.stand(x, z) * 100 : 0) + (g.soil(x, z) ? 50 : 0) - far
      if (s > score) ((score = s), (best = { x, z }))
    }
  return best
}
