/**
 * An expedition's islet, laid out from its shape and seed (pure, tested in tests/plugins/expeditions/expeditions.test.ts).
 * Nothing of it is saved: the same place comes out the same on every visit. Cells are local
 * (0…w-1, 0…d-1); the plugin builds blocks from them and puts the place's things on the spots.
 *
 *   caves  — a rocky islet: a stone hill with a winding roofed passage to a chamber in its heart,
 *            tide pools in the sand around it
 *   cape   — a long, narrowing grassy cape with rocks, its tip far from the landing
 *   spring — a round garden around a spring pond, a raised ring of terraces
 */

import { nearDrop } from '@sdk'

export type Shape = 'caves' | 'cape' | 'spring'

/** What a column is: its top and how high the land stands (0 = at the waterline). */
export const enum Top {
  Water = 0,
  Sand = 1,
  Grass = 2,
  Stone = 3,
  Planks = 4,
}

export interface Pt {
  x: number
  z: number
}

export interface Layout {
  w: number
  d: number
  /** Per cell (x + z * w): the top and the land's height above the waterline (water: depth below it). */
  top: Uint8Array
  height: Uint8Array
  /** Cells with a roof over them (the caves' passage): the roof's height above the waterline. */
  roof: Uint8Array
  /** Where the boat lands (a dock cell) and where one steps ashore. */
  dock: Pt
  shore: Pt
  /** The route's end. */
  goal: Pt
  /** Water cells next to land (fish), land cells for bugs, notes, puzzle things and decor. */
  water: Pt[]
  land: Pt[]
}

/** Integer hash → [0, 1). */
export function hash01(seed: number, x: number, z: number, salt = 0): number {
  let h = Math.imul(seed ^ 0x2c1b3c6d, 0x297a2d39) ^ Math.imul(x, 0x9e3779b1) ^ Math.imul(z, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  h ^= h >>> 15
  return (h >>> 0) / 4294967296
}

/** Smooth value noise in [0, 1) with cells of `size`. */
function noise(seed: number, x: number, z: number, size: number, salt: number): number {
  const fx = x / size
  const fz = z / size
  const x0 = Math.floor(fx)
  const z0 = Math.floor(fz)
  const tx = fx - x0
  const tz = fz - z0
  const sx = tx * tx * (3 - 2 * tx)
  const sz = tz * tz * (3 - 2 * tz)
  const a = hash01(seed, x0, z0, salt)
  const b = hash01(seed, x0 + 1, z0, salt)
  const c = hash01(seed, x0, z0 + 1, salt)
  const e = hash01(seed, x0 + 1, z0 + 1, salt)
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + e) * sx * sz
}

export function layout(shape: Shape, seed: number, w: number, d: number): Layout {
  const n = w * d
  const top = new Uint8Array(n)
  const height = new Uint8Array(n)
  const roof = new Uint8Array(n)
  const at = (x: number, z: number) => x + z * w
  const cx = (w - 1) / 2
  const cz = (d - 1) / 2
  const set = (x: number, z: number, t: Top, h: number) => {
    if (x < 0 || z < 0 || x >= w || z >= d) return
    top[at(x, z)] = t
    height[at(x, z)] = h
  }
  // everything starts as sea, two deep
  for (let i = 0; i < n; i++) height[i] = 2
  // the edge stays sea all round: the boat comes in through it
  const inside = (x: number, z: number) => x >= 2 && z >= 2 && x < w - 2 && z < d - 2

  let goal: Pt = { x: Math.round(cx), z: 4 }
  if (shape === 'caves') {
    for (let z = 0; z < d; z++)
      for (let x = 0; x < w; x++) {
        if (!inside(x, z)) continue
        const r = Math.hypot(x - cx, z - cz) / (Math.min(w, d) / 2)
        const wob = noise(seed, x, z, 6, 1) * 0.18
        if (r + wob > 0.86) continue
        // a stone hill in the middle, sand round it
        if (r + wob < 0.5) set(x, z, Top.Stone, 3 + (noise(seed, x, z, 4, 2) > 0.6 ? 1 : 0))
        else set(x, z, Top.Sand, 1)
      }
    // tide pools in the sand: small round hollows of water
    for (let i = 0; i < 9; i++) {
      const a = hash01(seed, i, 0, 3) * Math.PI * 2
      const rr = (0.6 + hash01(seed, i, 1, 3) * 0.16) * (Math.min(w, d) / 2)
      const px = Math.round(cx + Math.cos(a) * rr)
      const pz = Math.round(cz + Math.sin(a) * rr)
      // not on the landing side
      if (pz > cz + rr * 0.6 && Math.abs(px - cx) < 4) continue
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++)
          if (Math.abs(dx) + Math.abs(dz) < 2 + (hash01(seed, px + dx, pz + dz, 4) > 0.5 ? 1 : 0) && top[at(px + dx, pz + dz)] === Top.Sand)
            set(px + dx, pz + dz, Top.Water, 1)
    }
    // the passage: from the landing side of the hill, winding in to a chamber in its heart
    const chamber = { x: Math.round(cx), z: Math.round(cz) }
    let x = Math.round(cx)
    for (let z = d - 1; z > chamber.z; z--) {
      if (top[at(x, z)] !== Top.Stone) continue
      x += Math.round((noise(seed, 0, z, 3, 5) - 0.5) * 2)
      x = Math.max(Math.round(cx) - 3, Math.min(Math.round(cx) + 3, x))
      for (const xx of [x, x + 1]) if (top[at(xx, z)] === Top.Stone) ((top[at(xx, z)] = Top.Sand), (height[at(xx, z)] = 1), (roof[at(xx, z)] = 4))
    }
    // join the passage's last step to the chamber, then hollow the chamber out (open to the sky)
    for (let xx = Math.min(x, chamber.x); xx <= Math.max(x + 1, chamber.x); xx++)
      if (top[at(xx, chamber.z + 1)] === Top.Stone)
        ((top[at(xx, chamber.z + 1)] = Top.Sand), (height[at(xx, chamber.z + 1)] = 1), (roof[at(xx, chamber.z + 1)] = 4))
    for (let dz = -2; dz <= 2; dz++)
      for (let dx = -2; dx <= 2; dx++)
        if (dx * dx + dz * dz <= 5)
          ((top[at(chamber.x + dx, chamber.z + dz)] = Top.Sand),
            (height[at(chamber.x + dx, chamber.z + dz)] = 1),
            (roof[at(chamber.x + dx, chamber.z + dz)] = 0))
    goal = chamber
  } else if (shape === 'cape') {
    const z0 = 4
    const z1 = d - 4
    for (let z = z0; z < z1; z++) {
      const u = (z1 - z) / (z1 - z0) // 1 at the landing … 0 at the tip
      const half = 2 + u * (w * 0.32)
      const mid = cx + (noise(seed, 0, z, 9, 1) - 0.5) * w * 0.3 * (1 - u * 0.5)
      for (let x = 0; x < w; x++) {
        if (!inside(x, z)) continue
        const off = Math.abs(x - mid) - noise(seed, x, z, 4, 2) * 1.5
        if (off > half) continue
        const edge = off > half - 1.2
        const hill = 1 + (noise(seed, x, z, 7, 3) > 0.55 && !edge ? 1 : 0)
        set(x, z, edge ? Top.Sand : noise(seed, x, z, 3, 4) > 0.82 ? Top.Stone : Top.Grass, edge ? 1 : hill + (noise(seed, x, z, 3, 4) > 0.82 ? 1 : 0))
      }
    }
    // the tip: the land's cell furthest from the landing
    for (let z = 0; z < d && goal.z === 4; z++)
      for (let x = 0; x < w; x++)
        if (top[at(x, z)] !== Top.Water) {
          goal = { x, z }
          break
        }
  } else {
    for (let z = 0; z < d; z++)
      for (let x = 0; x < w; x++) {
        if (!inside(x, z)) continue
        const r = Math.hypot(x - cx, z - cz) / (Math.min(w, d) / 2)
        const wob = noise(seed, x, z, 7, 1) * 0.14
        if (r + wob > 0.88) continue
        if (r + wob > 0.8) set(x, z, Top.Sand, 1)
        // terraces: a raised ring
        else if (r > 0.42 && r < 0.62 && noise(seed, x, z, 5, 2) > 0.35) set(x, z, Top.Grass, 2)
        else set(x, z, Top.Grass, 1)
      }
    // the spring's pond in the middle
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) if (Math.hypot(x - cx, z - cz) < 3.6 + noise(seed, x, z, 3, 3)) set(x, z, Top.Water, 1)
    goal = { x: Math.round(cx), z: Math.round(cz - 5) }
  }

  // the landing: straight in from the sea on the near (high z) side, a short pier to the first land
  const lx = Math.round(cx)
  let lz = d - 1
  while (lz > 0 && (top[at(lx, lz)] === Top.Water || roof[at(lx, lz)])) lz--
  // keep the way up from the pier free of stone
  if (top[at(lx, lz)] === Top.Stone) set(lx, lz, Top.Sand, 1)
  const shore = { x: lx, z: lz }
  const dockZ = Math.min(d - 2, lz + 2)
  for (let z = lz + 1; z <= dockZ; z++) set(lx, z, Top.Planks, 1)
  const dock = { x: lx, z: dockZ }

  // spots: water next to land (not the pier), and land away from the landing and the goal
  const water: Pt[] = []
  const land: Pt[] = []
  const wet = (x: number, z: number) => x < 0 || z < 0 || x >= w || z >= d || top[at(x, z)] === Top.Water
  for (let z = 1; z < d - 1; z++)
    for (let x = 1; x < w - 1; x++) {
      const t = top[at(x, z)]!
      if (t === Top.Planks) continue
      if (t === Top.Water) {
        if (!wet(x + 1, z) || !wet(x - 1, z) || !wet(x, z + 1) || !wet(x, z - 1)) if (Math.abs(x - dock.x) > 2 || Math.abs(z - dock.z) > 3) water.push({ x, z })
        continue
      }
      if (Math.abs(x - shore.x) + Math.abs(z - shore.z) < 3) continue
      if (Math.abs(x - goal.x) + Math.abs(z - goal.z) < 2) continue
      if (t === Top.Stone && !roof[at(x, z)] && height[at(x, z)]! > 2) continue // up on the hill: out of reach
      land.push({ x, z })
    }
  // in a fixed but shuffled order, so the first few of a list are spread out
  const order = (list: Pt[], salt: number) => list.sort((a, b) => hash01(seed, a.x, a.z, salt) - hash01(seed, b.x, b.z, salt))
  // things keep off the edges: cells beside a drop or the water come last, for when there's no other room
  const dry = (x: number, z: number) => (wet(x, z) ? -1 : height[at(x, z)]!)
  const beside = (p: Pt) => nearDrop(dry, p.x, p.z, 1)
  const mixed = order(land, 8)
  return { w, d, top, height, roof, dock, shore, goal, water: order(water, 7), land: [...mixed.filter((p) => !beside(p)), ...mixed.filter(beside)] }
}

/** Up to `n` spots from `list`, at least `gap` cells apart from each other and from `taken`. */
export function spread(list: readonly Pt[], n: number, gap: number, taken: Pt[] = []): Pt[] {
  const out: Pt[] = []
  for (const p of list) {
    if (out.length >= n) break
    if ([...taken, ...out].some((q) => Math.abs(q.x - p.x) + Math.abs(q.z - p.z) < gap)) continue
    out.push(p)
  }
  return out
}

/** `n` spots from `list` (`gap` apart if there's room, closer if not), topped up from `rest`: a
 * puzzle always gets all of its things. */
export function spreadAll(list: readonly Pt[], rest: readonly Pt[], n: number, gap: number, taken: Pt[]): Pt[] {
  const out = spread(list, n, gap, taken)
  for (const [from, g] of [
    [list, 2],
    [list, 1],
    [rest, gap],
    [rest, 1],
  ] as const)
    if (out.length < n) out.push(...spread(from, n - out.length, g, [...taken, ...out]))
  return out
}

/** Can one walk from a to b over land (steps of at most one level, under roofs too), round what stands in the `blocked` cells? */
export function reachable(l: Layout, a: Pt, b: Pt, blocked: readonly Pt[] = []): boolean {
  const seen = new Uint8Array(l.w * l.d)
  for (const p of blocked) seen[p.x + p.z * l.w] = 1
  const q: number[] = [a.x + a.z * l.w]
  seen[q[0]!] = 1
  while (q.length) {
    const i = q.pop()!
    const x = i % l.w
    const z = (i - x) / l.w
    if (x === b.x && z === b.z) return true
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nz < 0 || nx >= l.w || nz >= l.d) continue
      const j = nx + nz * l.w
      if (seen[j] || l.top[j] === Top.Water || Math.abs(l.height[j]! - l.height[i]!) > 1) continue
      seen[j] = 1
      q.push(j)
    }
  }
  return false
}

/** Land spots of a kind: `water` — next to water (a pool, the pond, the shore), `cover` — under the
 * caves' roof, `open` — anything else, `any` — all of them. */
export function landBy(l: Layout, where: 'water' | 'cover' | 'open' | 'any'): Pt[] {
  if (where === 'any') return l.land
  const wet = (x: number, z: number) => x >= 0 && z >= 0 && x < l.w && z < l.d && l.top[x + z * l.w] === Top.Water
  return l.land.filter((p) => {
    const i = p.x + p.z * l.w
    if (where === 'cover') return l.roof[i]! > 0
    const nearWater = wet(p.x + 1, p.z) || wet(p.x - 1, p.z) || wet(p.x, p.z + 1) || wet(p.x, p.z - 1)
    return where === 'water' ? nearWater && !l.roof[i] : !nearWater && !l.roof[i]
  })
}

/** Rings of flat sea round a box, out to `far` cells, in tiles of at most `tile` cells a side (finer
 * near, coarser far): [x0, z0, x1, z1, cell] rects for the backdrop beyond the place's own world. */
export function seaAround(box: { x: number; z: number; w: number; d: number }, far: number, tile: number): Array<[number, number, number, number, number]> {
  const out: Array<[number, number, number, number, number]> = []
  const bands: Array<[number, number, number]> = [
    [0, 24, 1],
    [24, 64, 2],
    [64, far, 4],
  ]
  for (const [inner, outer, cell] of bands) {
    if (inner >= far) break
    const o = Math.min(outer, far)
    const x0 = box.x - o
    const x1 = box.x + box.w + o
    const z0 = box.z - o
    const z1 = box.z + box.d + o
    const rects: Array<[number, number, number, number]> = [
      [x0, z0, x1, box.z - inner],
      [x0, box.z + box.d + inner, x1, z1],
      [x0, box.z - inner, box.x - inner, box.z + box.d + inner],
      [box.x + box.w + inner, box.z - inner, x1, box.z + box.d + inner],
    ]
    const size = cell * tile
    for (const [a, b, c, d] of rects)
      for (let z = b; z < d; z += size) for (let x = a; x < c; x += size) out.push([x, z, Math.min(c, x + size), Math.min(d, z + size), cell])
  }
  return out
}

/**
 * Up to `n` cells for the islet's trees: on open grass or sand, `gap` cells off everything `taken` and
 * each other, and never in the way — from the shore one still walks to every place in `keep`.
 */
export function treeSites(l: Layout, n: number, gap: number, taken: readonly Pt[], keep: readonly Pt[]): Pt[] {
  const ways = keep.filter((p) => reachable(l, l.shore, p))
  const out: Pt[] = []
  for (const p of l.land) {
    if (out.length >= n) break
    const i = p.x + p.z * l.w
    if (l.roof[i] || (l.top[i] !== Top.Grass && l.top[i] !== Top.Sand)) continue
    if ([...taken, ...out].some((q) => Math.abs(q.x - p.x) + Math.abs(q.z - p.z) < gap)) continue
    const blocked = [...out, p]
    if (ways.every((w) => reachable(l, l.shore, w, blocked))) out.push(p)
  }
  return out
}
