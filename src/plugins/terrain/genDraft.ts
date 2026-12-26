/** A plan being drawn (pure): its maps so far, what is to be left open, and how far every cell is from what matters. */
import { type Config, fromStretch, type IslandPlan, type Landmark } from './genConfig'
import { distanceTo, pieces } from './genGrid'
import type { Outline, Sheet } from './genOutline'

export interface Hill {
  x: number
  z: number
  /** About how far its cliffs are from its middle. */
  r: number
}

export interface Draft extends Omit<IslandPlan, 'zones' | 'faults'>, Sheet {
  cfg: Config
  out: Outline['out']
  /** 1: the village green; 2: kept low and dry round it, and on the way to the sea. */
  keep: Uint8Array
  hills: Hill[]
  /** Land cells. */
  area: number
}

export const cellOf = (d: Pick<Sheet, 'sizeX'>, x: number, z: number) => Math.floor(x) + Math.floor(z) * d.sizeX
export const inside = (d: Pick<Sheet, 'sizeX' | 'sizeZ'>, x: number, z: number) => x >= 1 && z >= 1 && x < d.sizeX - 1 && z < d.sizeZ - 1

/** An empty plan on an outline: all of it on the ground, the green and the way to the landing kept. */
export function startDraft(s: Sheet, cfg: Config, o: Outline): Draft {
  const { sizeX, sizeZ, k } = s
  const n = sizeX * sizeZ
  const g = o.at(0, 0)
  const l = { ...g }
  while (inside(s, l.x, l.z) && o.land[cellOf(s, l.x, l.z)]) ((l.x += o.out.dx), (l.z += o.out.dz))
  const keep = new Uint8Array(n)
  const { width, depth, clear, way } = cfg.green
  const along = Math.abs(o.out.dx) > 0
  const hx = ((along ? depth : width) / 2) * k
  const hz = ((along ? width : depth) / 2) * k
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      if (!o.land[i]) continue
      // (a square with round corners)
      const q = (Math.abs(x - g.x) / hx) ** 4 + (Math.abs(z - g.z) / hz) ** 4
      const wide = (Math.abs(x - g.x) / (hx + clear * k)) ** 4 + (Math.abs(z - g.z) / (hz + clear * k)) ** 4
      keep[i] = q <= 1 ? 1 : wide <= 1 || fromStretch(x, z, g.x, g.z, l.x, l.z) <= (way * k) / 2 ? 2 : 0
    }
  return {
    ...s,
    cfg,
    out: o.out,
    silhouette: o.silhouette,
    land: o.land,
    lagoon: o.lagoon,
    tier: Int8Array.from(o.land, (v) => v - 1),
    water: new Uint8Array(n),
    stacks: new Uint8Array(n),
    keep,
    green: g,
    landing: l,
    landmarks: [],
    waterfalls: 0,
    hills: [],
    area: o.land.reduce((a, b) => a + b, 0),
  }
}

/** How far each cell is from the sea; from raised land, from what is kept open, from fresh water. */
export const fromSea = (d: Draft) =>
  distanceTo(
    d.land.map((v) => 1 - v),
    d.sizeX,
    d.sizeZ,
  )
export const fromRaised = (d: Draft) => distanceTo(Uint8Array.from(d.tier, (v) => (v > 0 ? 1 : 0)), d.sizeX, d.sizeZ)
export const fromLow = (d: Draft) => distanceTo(Uint8Array.from(d.tier, (v) => (v > 0 ? 0 : 1)), d.sizeX, d.sizeZ)
export const fromKept = (d: Draft) => distanceTo(d.keep, d.sizeX, d.sizeZ)
export const fromWater = (d: Draft) => distanceTo(d.water, d.sizeX, d.sizeZ)

/** The best of some random cells of the land; `score`: −Infinity turns one down. */
export function pickCell(d: Draft, tries: number, score: (i: number, x: number, z: number) => number): { x: number; z: number } | null {
  let best = -Infinity
  let at: { x: number; z: number } | null = null
  for (let t = 0; t < tries; t++) {
    const x = 2 + Math.floor(d.rng() * (d.sizeX - 4))
    const z = 2 + Math.floor(d.rng() * (d.sizeZ - 4))
    const i = x + z * d.sizeX
    if (!d.land[i]) continue
    const s = score(i, x, z)
    if (s > best) ((best = s), (at = { x, z }))
  }
  return at
}

/** Every cell within `r` of a place. */
export function disc(d: Pick<Sheet, 'sizeX' | 'sizeZ'>, x: number, z: number, r: number, each: (i: number, far: number) => void): void {
  for (let cz = Math.max(1, Math.floor(z - r)); cz <= Math.min(d.sizeZ - 2, Math.ceil(z + r)); cz++)
    for (let cx = Math.max(1, Math.floor(x - r)); cx <= Math.min(d.sizeX - 2, Math.ceil(x + r)); cx++) {
      const far = Math.hypot(cx - x, cz - z)
      if (far <= r) each(cx + cz * d.sizeX, far)
    }
}

/** A line with its corners cut, twice over. */
export function rounded(way: ReadonlyArray<{ x: number; z: number }>): Array<{ x: number; z: number }> {
  let out = [...way]
  for (let pass = 0; pass < 2; pass++)
    out = out.flatMap((p, i) => {
      const q = out[i + 1]
      if (!q) return [p]
      const cut = [
        { x: p.x * 0.75 + q.x * 0.25, z: p.z * 0.75 + q.z * 0.25 },
        { x: p.x * 0.25 + q.x * 0.75, z: p.z * 0.25 + q.z * 0.75 },
      ]
      return i ? cut : [p, ...cut]
    })
  return out
}

export const mark = (d: Draft, kind: Landmark['kind'], x: number, z: number, r: number): true => {
  d.landmarks.push({ kind, x: Math.round(x), z: Math.round(z), r: Math.round(r) })
  return true
}

/** Walls without teeth: a raised cell held on one side only goes down, a notch one cell wide is filled. */
export function smooth(d: Draft): void {
  const { sizeX, tier } = d
  const sides = [1, -1, sizeX, -sizeX]
  for (let pass = 0, changed = true; changed && pass < 12; pass++) {
    changed = false
    for (let i = sizeX; i < tier.length - sizeX; i++) {
      if (!d.land[i] || d.stacks[i] || d.water[i]) continue
      let up = 0
      for (const j of sides) if (tier[i + j]! > 0 && !d.stacks[i + j]) up++
      if (tier[i]! > 0 ? up < 2 : up > 2 && d.keep[i] !== 1) ((tier[i] = tier[i]! > 0 ? 0 : 1), (changed = true))
    }
  }
}

/** Hollows shut in by cliffs and crumbs of hills go; what is left of the ground is one piece per shore it is cut into by water. */
export function tidy(d: Draft): void {
  const { sizeX, sizeZ } = d
  const least = d.cfg.tiers.least * d.k * d.k
  for (const [of, to] of [
    [1, 0],
    [0, 1],
  ] as const) {
    const { label, sizes } = pieces(
      d.tier.map((v, i) => (v === of && !d.stacks[i] ? 1 : 0)),
      sizeX,
      sizeZ,
    )
    for (let i = 0; i < label.length; i++) if (label[i]! >= 0 && sizes[label[i]!]! < least && (to === 0 || (!d.keep[i] && !d.water[i]))) d.tier[i] = to
  }
  smooth(d)
}
