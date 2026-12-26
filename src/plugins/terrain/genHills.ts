/** Raised land of a plan (pure): a few hills with calm cliffs, some reaching into the sea as bluffs, all off the green; a ravine through one. */
import { clamp, smin } from './genConfig'
import { cellOf, type Draft, fromKept, fromSea, inside, mark, pickCell, rounded, tidy } from './genDraft'
import { calm, pieces } from './genGrid'

/** How the raised land is shared out among the hills, the biggest first. */
const SHARES = [0.5, 0.27, 0.15, 0.08]
/** Ground left between two hills, and between a hill and a shore it does not reach (cells). */
const VALLEY = 8
const STRAND = 6

export function raiseHills(d: Draft): void {
  if (d.cfg.tiers.count < 2) return
  const { sizeX, sizeZ, k, rng } = d
  const sea = fromSea(d)
  const kept = fromKept(d)
  const waves = d.noise('cliffs')
  const ripples = d.noise('cliff-ripples')
  const up = new Uint8Array(sizeX * sizeZ)
  for (const [n, part] of SHARES.entries()) {
    // three rounds run together, no two hills alike: a bean, a boot, a clover
    const turn = rng() * Math.PI * 2
    const long = 0.45 + rng() * 0.3
    const lobes = [
      { a: turn, far: long, r: 0.72 },
      { a: turn + Math.PI + (rng() - 0.5) * 1.6, far: long, r: 0.55 + rng() * 0.2 },
      { a: turn + Math.PI / 2 + rng() * 0.8, far: rng() * 0.55, r: 0.6 },
    ]
    const bluff = n === 1 || (n > 1 && rng() < 0.4)
    let r = Math.sqrt((d.area * d.cfg.tiers.raised * part) / Math.PI)
    for (let tries = 0; tries < 6; tries++, r *= 0.88) {
      const at = pickCell(d, 260, (i, x, z) => {
        if (kept[i]! < r * 0.95 + 1 || d.hills.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + r + VALLEY * k)) return -Infinity
        // the sea a little inside a bluff's line; any other hill clear of the shore, if it can be
        const want = bluff ? r * 0.55 : r + STRAND * k
        return -Math.abs(Math.min(sea[i]!, want) - want) / r - (bluff && sea[i]! > want ? (sea[i]! - want) / r : 0) + rng() * 0.35
      })
      if (!at) continue
      d.hills.push({ ...at, r })
      const reach = Math.ceil(r * 1.6 + d.cfg.tiers.waves * k)
      for (let z = Math.max(1, at.z - reach); z < Math.min(sizeZ - 1, at.z + reach); z++)
        for (let x = Math.max(1, at.x - reach); x < Math.min(sizeX - 1, at.x + reach); x++) {
          const i = x + z * sizeX
          let far = Infinity
          for (const l of lobes) far = smin(far, Math.hypot(x - at.x - Math.cos(l.a) * l.far * r, z - at.z - Math.sin(l.a) * l.far * r) - l.r * r, r * 0.35)
          const rough = (waves((x / k) * 0.035, (z / k) * 0.035) + ripples((x / k) * 0.09, (z / k) * 0.09) * 0.35) * d.cfg.tiers.waves * k
          if (far + rough < 0 && d.land[i] && !d.keep[i] && (bluff || sea[i]! > (STRAND - 1) * k)) up[i] = 1
        }
      break
    }
  }
  const even = calm(up, sizeX, sizeZ, d.cfg.tiers.calm)
  for (let i = 0; i < even.length; i++) if (d.land[i]) d.tier[i] = even[i] && !d.keep[i] ? 1 : 0
  tidy(d)
  joinLowland(d)
}

/** Ground cut off by a hill (not by water) gets a pass to the rest of it, by the shortest way. */
export function joinLowland(d: Draft): void {
  const { sizeX, sizeZ } = d
  const n = sizeX * sizeZ
  const from = new Int32Array(n)
  const queue = new Int32Array(n)
  for (let pass = 0; pass < 6; pass++) {
    const { label } = pieces(
      d.tier.map((v) => (v === 0 ? 1 : 0)),
      sizeX,
      sizeZ,
    )
    const main = label[cellOf(d, d.green.x, d.green.z)]!
    from.fill(-1)
    let tail = 0
    for (let i = 0; i < n; i++) if (label[i] === main) ((from[i] = i), (queue[tail++] = i))
    let found = -1
    for (let head = 0; head < tail && found < 0; head++) {
      const i = queue[head]!
      for (const j of [i + 1, i - 1, i + sizeX, i - sizeX]) {
        if (from[j] !== -1 || !d.land[j]) continue
        from[j] = i
        queue[tail++] = j
        if (d.tier[j] === 0) found = j
      }
    }
    if (found < 0) return
    const way: Array<{ x: number; z: number }> = []
    for (let i = found; ; i = from[i]!) {
      way.push({ x: i % sizeX, z: Math.floor(i / sizeX) })
      if (from[i] === i) break
    }
    lowerAlong(d, [way[0]!, way[way.length - 1]!], 3)
    lowerAlong(d, way, 2.5)
  }
}

/** Raised land within `r` of a line goes down to the ground. */
function lowerAlong(d: Draft, way: ReadonlyArray<{ x: number; z: number }>, r: number): void {
  for (let n = 1; n < way.length; n++) {
    const [a, b] = [way[n - 1]!, way[n]!]
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)) + 1
    for (let t = 0; t <= steps; t++) {
      const cx = Math.round(a.x + ((b.x - a.x) * t) / steps)
      const cz = Math.round(a.z + ((b.z - a.z) * t) / steps)
      for (let z = Math.floor(cz - r); z <= cz + r; z++)
        for (let x = Math.floor(cx - r); x <= cx + r; x++)
          if (inside(d, x, z) && Math.hypot(x - cx, z - cz) <= r && d.tier[x + z * d.sizeX]! > 0) d.tier[x + z * d.sizeX] = 0
    }
  }
}

/** A winding way on the ground right through the biggest hill, a wall on either side. */
export function cutRavine(d: Draft, big: boolean): boolean {
  const { k, rng } = d
  for (const h of [...d.hills].sort((a, b) => b.r - a.r)) {
    if (h.r < 10 * k) return false
    // from the green's side to the far one: it leads somewhere
    const turn = Math.atan2(h.z - d.green.z, h.x - d.green.x) + (rng() - 0.5) * 0.9
    const [c, s] = [Math.cos(turn), Math.sin(turn)]
    const bend = (rng() < 0.5 ? -1 : 1) * h.r * 0.42
    const at = (t: number, side: number) => ({ x: h.x + c * t - s * side, z: h.z + s * t + c * side })
    const out = h.r * 1.5 + 6
    const [first, last] = [at(-out, -bend * 0.4), at(out, bend * 0.4)]
    const ends = [first, last].map((p) => d.land[cellOf(d, clamp(p.x, 1, d.sizeX - 2), clamp(p.z, 1, d.sizeZ - 2))])
    if (!ends[0]) continue
    const before = d.tier.slice()
    // (an S through the hill, its bends rounded)
    lowerAlong(d, rounded([first, at(-h.r * 0.5, bend), at(h.r * 0.5, -bend), last]), big ? 3.2 : 2.6)
    const cut = before.reduce((n, v, i) => n + (v > 0 && d.tier[i] === 0 ? 1 : 0), 0)
    tidy(d)
    // two walls worth the name, or it was only a bite out of the hill
    const halves = pieces(
      d.tier.map((v) => (v > 0 ? 1 : 0)),
      d.sizeX,
      d.sizeZ,
    )
    const near = new Set<number>()
    for (let z = Math.floor(h.z - h.r); z <= h.z + h.r; z++)
      for (let x = Math.floor(h.x - h.r); x <= h.x + h.r; x++) {
        const l = inside(d, x, z) ? halves.label[x + z * d.sizeX]! : -1
        if (l >= 0 && halves.sizes[l]! >= 100 * k * k) near.add(l)
      }
    if (near.size >= 2 && cut > 60 * k * k) return mark(d, 'ravine', h.x, h.z, h.r)
    d.tier.set(before)
  }
  return false
}
