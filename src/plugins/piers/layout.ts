/** What a pier's deck stands on (pure, tested in tests/plugins/piers/piers.test.ts), and the piers of older islands, built of plank blocks. */

import type { WaterObstacle } from '@sdk'

export interface Cell {
  x: number
  z: number
}
/** A cell of a pier's deck; one stands at `y`. */
export interface DeckCell extends Cell {
  y: number
}
export type Part = 'post' | 'mooring' | 'leg'
export interface Piece {
  part: Part
  x: number
  y: number
  z: number
  rotY: number
}
export interface Sizes {
  /** A post every so many rows of the deck. */
  postEvery: number
  /** How far out of the deck's side a post's middle stands. */
  postOut: number
  /** How far below the deck's top a post's and a leg's models begin. */
  postDrop: number
  legDrop: number
}

/** How big a model is and what it is drawn from, in its own units (`api.render.models.info`). */
export interface Bulk {
  size: readonly [number, number, number]
  pivot: readonly [number, number, number]
  scale: number
}

/** What a post or a leg is to the water that runs round it: its box, turned as it stands. */
export function inWater(at: Piece, { size, pivot, scale }: Bulk): WaterObstacle {
  const halfW = (size[0] * scale) / 2
  const halfD = (size[2] * scale) / 2
  const c = Math.cos(at.rotY)
  const s = Math.sin(at.rotY)
  const low = at.y - pivot[1] * scale
  return {
    x: at.x,
    z: at.z,
    radius: Math.hypot(halfW, halfD),
    low,
    high: low + size[1] * scale,
    outline: [
      [-halfW, -halfD],
      [halfW, -halfD],
      [halfW, halfD],
      [-halfW, halfD],
    ].map(([x, z]) => ({ x: at.x + x! * c + z! * s, z: at.z - x! * s + z! * c })),
  }
}

const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

/** Cells that touch (by a side), at one height. */
export function groups<T extends DeckCell>(cells: readonly T[]): T[][] {
  const left = new Map(cells.map((c) => [`${c.x},${c.z}`, c]))
  const out: T[][] = []
  for (const first of cells) {
    if (!left.delete(`${first.x},${first.z}`)) continue
    const group = [first]
    for (const c of group)
      for (const [dx, dz] of SIDES) {
        const n = left.get(`${c.x + dx},${c.z + dz}`)
        if (!n || n.y !== c.y) continue
        left.delete(`${n.x},${n.z}`)
        group.push(n)
      }
    out.push(group)
  }
  return out
}

/** The posts and legs of every pier; `land`: can one step from the deck onto this cell? */
export function pieces(cells: readonly DeckCell[], land: (x: number, z: number, y: number) => boolean, s: Sizes): Piece[] {
  const out: Piece[] = []
  for (const group of groups(cells)) {
    const { y } = group[0]!
    const xs = group.map((c) => c.x)
    const zs = group.map((c) => c.z)
    const wide = Math.max(...xs) - Math.min(...xs)
    const deep = Math.max(...zs) - Math.min(...zs)
    // it goes out from the land; a square one the way the land lies
    const ashore = SIDES.filter(([dx, dz]) => group.some((c) => land(c.x + dx, c.z + dz, y)))
    const alongX = wide === deep ? ashore.some(([dx]) => dx !== 0) : wide > deep
    const way = (c: Cell) => (alongX ? c.x : c.z)
    const across = (c: Cell) => (alongX ? c.z : c.x)
    const back = ashore.some(([dx, dz]) => (alongX ? dx : dz) > 0) && !ashore.some(([dx, dz]) => (alongX ? dx : dz) < 0)
    const rotY = alongX ? Math.PI / 2 : 0
    const put = (part: Part, a: number, w: number, drop: number) => void out.push({ part, x: alongX ? w : a, y: y - drop, z: alongX ? a : w, rotY })
    const rows = new Map<number, number[]>()
    for (const c of group) rows.set(way(c), [...(rows.get(way(c)) ?? []), across(c)])
    const order = [...rows.keys()].sort((a, b) => (back ? b - a : a - b))
    order.forEach((w, k) => {
      const row = rows.get(w)!.sort((a, b) => a - b)
      const last = k === order.length - 1
      if (!last && (k + 1) % s.postEvery !== 0) return
      // (the last pair at the very end of the deck)
      const at = last ? w + (back ? 0 : 1) : w + 0.5
      for (const a of [row[0]! - s.postOut, row.at(-1)! + 1 + s.postOut]) {
        put(last ? 'mooring' : 'post', a, at, s.postDrop)
        put('leg', a, at, s.legDrop)
      }
    })
  }
  return out
}

/** Columns of the island, as older piers are looked for in them. */
export interface Columns {
  sizeX: number
  sizeZ: number
  /** The sea's surface. */
  sea: number
  surfaceY(x: number, z: number): number
  getBlock(x: number, y: number, z: number): string
}

/**
 * An island from before the pier model (HEY-152): each old pier's top planks become the deck block, and the
 * plank posts under them give way to the sea. Bridges are left alone. Returns how many deck cells were made.
 */
export function renewOldPiers(
  w: Columns & { setBlock(x: number, y: number, z: number, id: string): void },
  planks: string,
  water: string,
  deck: string,
): number {
  const cells = oldPiers(w, planks)
  for (const c of cells) {
    for (let y = c.y - 2; y > 0 && w.getBlock(c.x, y, c.z) === planks; y--) w.setBlock(c.x, y, c.z, water)
    w.setBlock(c.x, c.y - 1, c.z, deck)
  }
  return cells.length
}

/** Piers of plank blocks: decks in the sea's top layer, on posts of the same blocks (bridges have none). */
export function oldPiers(w: Columns, planks: string): DeckCell[] {
  const decks: DeckCell[] = []
  for (let z = 0; z < w.sizeZ; z++)
    for (let x = 0; x < w.sizeX; x++) if (w.surfaceY(x, z) === w.sea && w.getBlock(x, w.sea - 1, z) === planks) decks.push({ x, z, y: w.sea })
  return groups(decks)
    .filter((g) => g.some((c) => w.getBlock(c.x, c.y - 2, c.z) === planks))
    .flat()
}
