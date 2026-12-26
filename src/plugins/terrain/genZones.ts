/**
 * The land of a plan shared out into places (pure): the green, and round it zones of a few hundred cells each, every hill
 * its own, with borders that wander. Then what each of them is — dunes by the sea, a wetland by water, an orchard by the
 * village — so that no two of a kind lie side by side.
 */
import { WATER_POND, type ZoneKind, ZONES } from './genConfig'
import { type Draft, fromSea } from './genDraft'
import { pieces } from './genGrid'

export const zoneNumber = (kind: ZoneKind): number => ZONES.indexOf(kind)

interface Zone {
  cells: number
  raised: boolean
  /** Shares of its cells: near the sea, near fresh water, near a pond. */
  coast: number
  wet: number
  pond: number
  /** How far its middle is from the green. */
  far: number
  near: Set<number>
  /** The clearing of the old tree is in it: no sand there. */
  lawn: boolean
}

/** Cells reached from several places at once, each by whichever comes first: `cost` per cell (0: closed). */
function spread(cost: Uint8Array, sizeX: number, sites: readonly number[]): Int16Array {
  const owner = new Int16Array(cost.length).fill(-1)
  const far = new Int32Array(cost.length).fill(0x7fffffff)
  const heaps: number[][] = Array.from({ length: 12 }, () => [])
  let waiting = 0
  sites.forEach((i, s) => {
    owner[i] = s
    far[i] = 0
    heaps[0]!.push(i)
    waiting++
  })
  for (let c = 0; waiting > 0; c++) {
    const heap = heaps[c % heaps.length]!
    for (let head = 0; head < heap.length; head++) {
      const i = heap[head]!
      waiting--
      if (far[i] !== c) continue
      for (const j of [i + 1, i - 1, i + sizeX, i - sizeX]) {
        const w = cost[j]
        if (!w || far[j]! <= c + w) continue
        far[j] = c + w
        owner[j] = owner[i]!
        heaps[(c + w) % heaps.length]!.push(j)
        waiting++
      }
    }
    heap.length = 0
  }
  return owner
}

/** Which zone every cell of the land is of (−1: the sea, the green). */
function shareOut(d: Draft): { of: Int16Array; count: number } {
  const { sizeX, sizeZ, k, rng } = d
  const n = sizeX * sizeZ
  const least = d.cfg.zones.least * k * k
  const size = d.cfg.zones.size * k * k
  const warp = d.noise('zone-borders')
  const hills = pieces(
    d.tier.map((v, i) => (v > 0 && !d.stacks[i] ? 1 : 0)),
    sizeX,
    sizeZ,
  )
  const of = new Int16Array(n).fill(-1)
  let count = 0
  const own = hills.sizes.map((s) => s >= least)
  const groups = [-1, ...hills.sizes.keys()].filter((g) => g < 0 || own[g])
  for (const g of groups) {
    const cost = new Uint8Array(n)
    const cells: number[] = []
    for (let z = 1; z < sizeZ - 1; z++)
      for (let x = 1; x < sizeX - 1; x++) {
        const i = x + z * sizeX
        const hill = hills.label[i]!
        const mine = d.stacks[i] ? false : g < 0 ? d.land[i] === 1 && (hill < 0 || !own[hill]) : hill === g
        if (mine && d.keep[i] !== 1) {
          cost[i] = d.water[i] ? 6 : 2 + Math.round((warp((x / k) * 0.07, (z / k) * 0.07) + 1) * 1.5)
          cells.push(i)
          // (across a strait an islet is of the shore opposite, and round the green one is not of the other side)
        } else if (g < 0 && !d.land[i]) cost[i] = 9
      }
    if (!cells.length) continue
    const want = Math.max(1, Math.round(cells.length / size))
    let sites: number[] = [cells[Math.floor(rng() * cells.length)]!]
    const apart = (a: number, b: number) => ((a % sizeX) - (b % sizeX)) ** 2 + (Math.floor(a / sizeX) - Math.floor(b / sizeX)) ** 2
    while (sites.length < want) {
      let best = -1
      let at = cells[0]!
      for (let t = 0; t < 40; t++) {
        const c = cells[Math.floor(rng() * cells.length)]!
        const far = sites.reduce((m, s) => Math.min(m, apart(c, s)), Infinity)
        if (far > best) ((best = far), (at = c))
      }
      sites.push(at)
    }
    let owner = spread(cost, sizeX, sites)
    // each site to the middle of what it got, a few times: they come out about as big
    for (let pass = 0; pass < 4; pass++) {
      const sum = sites.map(() => [0, 0, 0] as [number, number, number])
      for (const i of cells) {
        const s = sum[owner[i]!]
        if (s) ((s[0] += i % sizeX), (s[1] += Math.floor(i / sizeX)), s[2]++)
      }
      const best = sites.map(() => Infinity)
      const next = [...sites]
      for (const i of cells) {
        const o = owner[i]!
        const s = sum[o]
        if (!s) continue
        const far = ((i % sizeX) - s[0] / s[2]) ** 2 + (Math.floor(i / sizeX) - s[1] / s[2]) ** 2
        if (far < best[o]!) ((best[o] = far), (next[o] = i))
      }
      sites = next
      owner = spread(cost, sizeX, sites)
    }
    for (const i of cells) if (owner[i]! >= 0) of[i] = count + owner[i]!
    count += sites.length
  }
  return { of, count }
}

function look(d: Draft, of: Int16Array, count: number): Zone[] {
  const { sizeX } = d
  const zones: Zone[] = Array.from({ length: count }, () => ({ cells: 0, raised: false, coast: 0, wet: 0, pond: 0, far: 0, near: new Set(), lawn: false }))
  const sea = fromSea(d)
  const up = zones.map(() => 0)
  for (let i = 0; i < of.length; i++) {
    const o = of[i]!
    if (o < 0) continue
    const z = zones[o]!
    z.cells++
    if (d.tier[i]! > 0) up[o]!++
    if (sea[i]! < 6 * d.k) z.coast++
    if (d.water[i]) z.wet++
    if (d.water[i] === WATER_POND) z.pond++
    z.far += Math.hypot((i % sizeX) - d.green.x, Math.floor(i / sizeX) - d.green.z)
    for (const j of [i + 1, i + sizeX, i + 3, i + 3 * sizeX]) {
      const p = of[j] ?? -1
      if (p >= 0 && p !== o) (z.near.add(p), zones[p]!.near.add(o))
    }
  }
  for (const l of d.landmarks) {
    const o = l.kind === 'old_tree' ? of[l.x + l.z * sizeX]! : -1
    if (o >= 0) zones[o]!.lawn = true
  }
  zones.forEach((z, o) => {
    z.raised = up[o]! > z.cells / 2
    z.coast /= z.cells || 1
    z.far /= z.cells || 1
  })
  return zones
}

/** Zones too small to be places join the smallest of their neighbours (a hill the ground round it only if it must). */
function join(d: Draft, of: Int16Array, count: number): number {
  const least = d.cfg.zones.least * d.k * d.k
  for (let pass = 0; pass < count; pass++) {
    const zones = look(d, of, count)
    let small = -1
    zones.forEach((z, o) => void (z.cells && z.cells < least && z.near.size && (small < 0 || z.cells < zones[small]!.cells) && (small = o)))
    if (small < 0) break
    const to = [...zones[small]!.near].sort(
      (a, b) => Number(zones[a]!.raised !== zones[small]!.raised) - Number(zones[b]!.raised !== zones[small]!.raised) || zones[a]!.cells - zones[b]!.cells,
    )[0]!
    for (let i = 0; i < of.length; i++) if (of[i] === small) of[i] = to
  }
  // numbered anew, without gaps
  const now = new Map<number, number>()
  for (let i = 0; i < of.length; i++) {
    const o = of[i]!
    if (o < 0) continue
    if (!now.has(o)) now.set(o, now.size)
    of[i] = now.get(o)!
  }
  return now.size
}

const KINDS = ['meadow', 'wood', 'orchard', 'wetland', 'heights', 'dunes'] as const
/** How many zones of a kind an island has at the least and at the most, on 14 zones. */
const MANY: Record<(typeof KINDS)[number], readonly [number, number]> = {
  meadow: [2, 5],
  wood: [2, 5],
  orchard: [1, 2],
  wetland: [1, 3],
  heights: [1, 4],
  dunes: [1, 2],
}

/** How ill a kind suits a zone (0: well). */
function unfit(kind: (typeof KINDS)[number], z: Zone): number {
  switch (kind) {
    case 'heights':
      return z.raised ? 0 : 30
    case 'dunes':
      return z.raised || z.lawn ? 30 : z.coast > 0.3 ? 0.6 - z.coast : 6
    case 'wetland':
      return z.raised ? 8 : z.pond > 12 ? 0 : z.wet > 30 ? 0.5 : 2.5
    case 'orchard':
      return (z.raised ? 5 : 0) + z.far / 30
    case 'wood':
      return z.raised ? 0.7 : 0.4 + z.coast
    case 'meadow':
      return z.raised ? 1 : 0.5
  }
}

/** What each zone is: the best of many draws in which no two neighbours are alike. */
function name(d: Draft, zones: readonly Zone[]): { kinds: Array<(typeof KINDS)[number]>; alike: number } {
  let best = Infinity
  let kinds: Array<(typeof KINDS)[number]> = []
  let alike = 0
  const order = zones.map((_, i) => i)
  for (let t = 0; t < 80; t++) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(d.rng() * (i + 1))
      ;[order[i], order[j]] = [order[j]!, order[i]!]
    }
    const drawn: Array<(typeof KINDS)[number] | undefined> = zones.map(() => undefined)
    const have = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<(typeof KINDS)[number], number>
    let bad = 0
    let same = 0
    for (const o of order) {
      const z = zones[o]!
      let low = Infinity
      let pick: (typeof KINDS)[number] = 'meadow'
      for (const kind of KINDS) {
        const twin = [...z.near].some((p) => drawn[p] === kind)
        const [least, most] = MANY[kind]
        const v = unfit(kind, z) + (twin ? 40 : 0) + (have[kind] >= most ? 9 : have[kind] < least ? -1 : 0) + d.rng() * 1.2
        if (v < low) ((low = v), (pick = kind))
      }
      if ([...z.near].some((p) => drawn[p] === pick)) same++
      drawn[o] = pick
      have[pick]++
      bad += unfit(pick, z)
    }
    for (const kind of KINDS) bad += have[kind] < 1 ? 5 : have[kind] < MANY[kind][0] ? 1 : 0
    bad += same * 40
    if (bad < best) ((best = bad), (kinds = drawn as typeof kinds), (alike = same))
  }
  return { kinds, alike }
}

/** The map of zones, and what is wrong with it: neighbours alike, kinds an island should have and has not. */
export function zonesOf(d: Draft): { zones: Uint8Array; alike: number; kinds: number } {
  const { of, count } = shareOut(d)
  const left = join(d, of, count)
  const { kinds, alike } = name(d, look(d, of, left))
  const zones = new Uint8Array(of.length)
  for (let i = 0; i < of.length; i++)
    zones[i] = !d.land[i] || d.stacks[i] ? 0 : d.keep[i] === 1 ? zoneNumber('green') : of[i]! >= 0 ? zoneNumber(kinds[of[i]!]!) : 0
  return { zones, alike, kinds: new Set(kinds).size }
}
