/**
 * Step 50: the island on paper (pure). Its outline and its big landmark come from the seed; then a few plans are drawn —
 * hills, water, small landmarks, zones — looked over for faults, and the best is what the steps after this build.
 */
import type { WorldGenContext } from '@sdk'
import { type Config, type IslandPlan, type LandmarkKind, LANDMARKS, type Silhouette, SILHOUETTES } from './genConfig'
import { disc, type Draft, fromKept, fromRaised, fromSea, fromWater, mark, pickCell, smooth, startDraft } from './genDraft'
import { trimmed } from './genGrid'
import { cutRavine, raiseHills } from './genHills'
import { outline, type Sheet } from './genOutline'
import { layBridges } from './genPaths'
import { fall, lake, lowSpring, outlet, river } from './genStreams'
import { zonesOf } from './genZones'

/** What the faults of a plan weigh. */
const WEIGHTS = { landmark: 12, small: 1.5, river: 6, pond: 4, alike: 5, kinds: 2, landing: 20, hills: 3, apart: 20 }

/** So many plans are drawn for the landmark the seed has chosen before another is. */
const INSIST = 4

export function plan(ctx: WorldGenContext, cfg: Config): IslandPlan {
  const { sizeX, sizeZ } = ctx
  const rng = ctx.rng('plan')
  rng() // (its first number is much the same for seeds one after another)
  const silhouette = SILHOUETTES[Math.floor(rng() * SILHOUETTES.length)]!
  const first = Math.floor(rng() * LANDMARKS.length)
  const noises = new Map<string, (x: number, z: number) => number>()
  let best: IslandPlan | null = null
  let least = Infinity
  for (let n = 0; n < cfg.plan.tries; n++) {
    // (what finds no room on this outline time after time gives way to the next)
    const big = LANDMARKS[(first + Math.max(0, n - INSIST + 1)) % LANDMARKS.length]!
    const noise = (name: string) => {
      const salt = `plan:${name}`
      let f = noises.get(salt)
      if (!f) noises.set(salt, (f = ctx.noise(salt)))
      // (every plan looks at another part of the same noise)
      return n ? (x: number, z: number) => f(x + n * 91.7, z - n * 57.3) : f
    }
    const p = draw({ sizeX, sizeZ, k: Math.min(sizeX, sizeZ) / 160, rng: ctx.rng(`plan:${n}`), noise }, cfg, silhouette, big)
    const bad = Object.values(p.faults).reduce((a, b) => a + b, 0)
    if (bad < least) ((least = bad), (best = p))
    if (bad <= cfg.plan.enough) break
  }
  return best!
}

function draw(s: Sheet, cfg: Config, silhouette: Silhouette, big: LandmarkKind): IslandPlan {
  const d = startDraft(s, cfg, outline(s, cfg, silhouette))
  const { k, rng } = d
  // the small ones: any but the big one
  const others = LANDMARKS.filter((l) => l !== big)
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[others[i], others[j]] = [others[j]!, others[i]!]
  }
  const small = others.slice(0, cfg.landmarks)
  const wants = (l: LandmarkKind) => l === big || small.includes(l)
  const faults: Record<string, number> = {}

  raiseHills(d)
  if (d.hills.length < 2) faults.hills = WEIGHTS.hills
  if (wants('ravine')) cutRavine(d, big === 'ravine')

  // water: the lake first (it needs the most room), then a river off a hill, others where they fit
  const { ponds, rivers } = cfg
  const water = wants('lake')
    ? lake(d, Math.round(ponds.lake * k * k * (big === 'lake' ? 0.9 + rng() * 0.35 : 0.65)), ponds.islet * k, 28 * k, (big === 'lake' ? 50 : 62) * k)
    : null
  if (water) mark(d, 'lake', water.x, water.z, water.r)
  const many = Math.max(1, Math.round((rivers.density * d.area) / 1000))
  const wide = big === 'falls' ? rivers.falls : wants('falls') ? Math.max(3, rivers.falls - 2) : Math.round(rivers.source)
  const spring = big === 'spring' ? 4.4 * k : wants('spring') ? 3.4 * k : 1.7
  let made = 0
  for (const [w, r] of [
    [wide, spring],
    [Math.min(wide, 3), 1.7],
    [Math.round(rivers.source), 1.5],
  ] as const) {
    const pool = fall(d, w, r)
    if (!pool) continue
    if (wants('falls')) mark(d, 'falls', pool.x, pool.z, pool.r + 2)
    if (wants('spring')) mark(d, 'spring', pool.x, pool.z, pool.r + r + 2)
    if (river(d, pool, pool.r + 6, wants('fork'))) made++
    break
  }
  if (made < many && water && outlet(d, water)) made++
  if (made < many) {
    const pool = d.waterfalls ? fall(d, Math.round(rivers.source), 1.5) : null
    if (pool && river(d, pool, pool.r + 6)) made++
  }
  for (let n = 0; made < many && n < 2; n++) {
    const from = lowSpring(d)
    if (from && river(d, from, 5)) made++
  }
  if (!made || !d.waterfalls) faults.river = WEIGHTS.river
  const pools = Math.max(water ? 0 : 1, Math.round((ponds.density * d.area) / 1000) - (water ? 1 : 0))
  let ponded = water ? 1 : 0
  for (let n = 0; n < pools; n++) if (lake(d, Math.round(Math.PI * ponds.radius ** 2 * (0.8 + rng() * 0.7)), 0, 24 * k, 90 * k)) ponded++
  if (!ponded) faults.pond = WEIGHTS.pond

  if (wants('stacks')) raiseStacks(d, big === 'stacks')
  if (wants('old_tree')) clearing(d, big === 'old_tree')
  slivers(d)
  smooth(d)

  const has = (l: LandmarkKind) => d.landmarks.some((m) => m.kind === l)
  if (!has(big)) faults.landmark = WEIGHTS.landmark
  const missing = small.filter((l) => !has(l)).length
  if (missing) faults.small = missing * WEIGHTS.small
  d.landmarks.sort((a, b) => Number(b.kind === big) - Number(a.kind === big))
  const { zones, alike, kinds } = zonesOf(d)
  if (alike) faults.alike = alike * WEIGHTS.alike
  if (kinds < 6) faults.kinds = (6 - kinds) * WEIGHTS.kinds
  if (!joined(d)) faults.apart = WEIGHTS.apart
  if (!openSea(d)) faults.landing = WEIGHTS.landing
  const { land, tier, stacks, lagoon, green, landing, landmarks, waterfalls } = d
  return { silhouette, land, tier, water: d.water, stacks, zones, lagoon, green, landing, landmarks, waterfalls, faults }
}

/** Can every part of the ground be walked to, with the bridges that will be laid? */
function joined(d: Draft): boolean {
  const { sizeX, sizeZ, land, tier, water } = d
  const up = (i: number) => (tier[i]! > 0 ? 2 : 0)
  const height = Int16Array.from(land, (v, i) => (v && !water[i] ? up(i) : -1))
  return layBridges({ sizeX, sizeZ, height, ground: 0 }, (i, deck) => up(i) <= deck, d.green, d.cfg.paths).regions === 1
}

/** Is there sea, and only sea, straight out from the landing for a boat to come in? */
function openSea(d: Draft): boolean {
  const { dx, dz } = d.out
  for (let t = 1; t <= 38 * d.k; t++)
    for (let s = -4; s <= 4; s++) {
      const x = d.landing.x + dx * t + Math.abs(dz) * s
      const z = d.landing.z + dz * t + Math.abs(dx) * s
      if (x < 0 || z < 0 || x >= d.sizeX || z >= d.sizeZ) continue
      if (t > 5 && d.land[x + z * d.sizeX]) return false
    }
  return true
}

/** Rocks in the sea off the point of the land that reaches out furthest, a few of them, no two as high. */
function raiseStacks(d: Draft, big: boolean): boolean {
  const { sizeX, sizeZ, k, rng } = d
  const sea = fromSea(d)
  const margin = 5
  const at = pickCell(d, 1500, (i, x, z) => {
    if (sea[i]! > 1.5 || Math.hypot(x - d.landing.x, z - d.landing.z) < 34 * k) return -Infinity
    let open = 0
    let all = 0
    const R = Math.round(9 * k)
    for (let dz = -R; dz <= R; dz += 2)
      for (let dx = -R; dx <= R; dx += 2) {
        const [cx, cz] = [x + dx, z + dz]
        if (cx < margin || cz < margin || cx >= sizeX - margin || cz >= sizeZ - margin) continue
        all++
        if (!d.land[cx + cz * sizeX] && !d.lagoon[cx + cz * sizeX]) open++
      }
    // (room for them before the world ends)
    return all < 60 * k * k ? -Infinity : (open / 100) * (1 / (k * k)) + rng() * 0.05
  })
  if (!at) return false
  const want = big ? 5 : 3
  const put: Array<{ x: number; z: number }> = []
  for (let t = 0; t < 400 && put.length < want; t++) {
    const a = rng() * Math.PI * 2
    const far = (4 + rng() * (big ? 13 : 9)) * k
    const r = put.length ? 1.5 + rng() * 1.1 : big ? 3.3 : 2.7
    const [x, z] = [Math.round(at.x + Math.cos(a) * far), Math.round(at.z + Math.sin(a) * far)]
    if (x < margin + r || z < margin + r || x >= sizeX - margin - r || z >= sizeZ - margin - r) continue
    if (put.some((p) => Math.hypot(p.x - x, p.z - z) < 7)) continue
    let free = true
    disc(d, x, z, r + 2.5, (i) => void (d.land[i] && (free = false)))
    if (!free) continue
    // (the first is the tallest)
    const high = put.length ? 2 + (put.length % 2) : 4
    disc(d, x, z, r, (i) => {
      d.land[i] = 1
      d.tier[i] = 1
      d.stacks[i] = high
    })
    put.push({ x, z })
  }
  if (put.length < 2) return false
  return mark(d, 'stacks', put.reduce((n, p) => n + p.x, 0) / put.length, put.reduce((n, p) => n + p.z, 0) / put.length, 9 * k)
}

/** Open ground for one old tree, off everything else. */
function clearing(d: Draft, big: boolean): boolean {
  const r = (big ? 9 : 7) * d.k
  const [sea, raised, kept, wet] = [fromSea(d), fromRaised(d), fromKept(d), fromWater(d)]
  const at = pickCell(d, 700, (i) => {
    if (d.tier[i] !== 0) return -Infinity
    const room = Math.min(sea[i]! - 3, raised[i]!, kept[i]!, wet[i]!)
    return room < r ? -Infinity : -Math.abs(kept[i]! - 14 * d.k) / 10 + d.rng() * 0.5
  })
  return !!at && mark(d, 'old_tree', at.x, at.z, r)
}

/** Strips of land one cell wide between waters are drawn mostly under them: they go to the water beside them. */
function slivers(d: Draft): void {
  const { sizeX, sizeZ } = d
  const dry = d.land.map((v, i) => (v && !d.water[i] ? 1 : 0))
  const wide = trimmed(dry, sizeX, sizeZ, 2)
  for (let i = 0; i < dry.length; i++) {
    if (!dry[i] || wide[i] || d.stacks[i]) continue
    const beside = [i + 1, i - 1, i + sizeX, i - sizeX].find((j) => d.water[j] && d.tier[j] === d.tier[i])
    if (beside !== undefined) d.water[i] = d.water[beside]!
    else if (d.tier[i] === 0) ((d.land[i] = 0), (d.tier[i] = -1))
  }
}
