/**
 * Carpentry of anything laid of boards (paths, a trail, a pier): from the cells alone, which boards lie where, on what
 * beams, with which nails. Boards lie across the way one walks, one to three cells long, their joints over a beam. What
 * lies in a cell depends only on the cells near it, so taking one up changes the boards round it and no others.
 * Pure; tested in tests/shared/decking.test.ts. How it is drawn: `deckingMesh.ts`, `deckingView.ts`.
 */

export interface DeckCell {
  /** The top of its block. */
  y: number
  /** What it is made of: a board never runs from one look into another. */
  look: string
}
export type DeckAt = (x: number, z: number) => DeckCell | undefined

export interface DeckSizes {
  /** How high the boards' tops lie over the blocks' tops, and how thick they are. */
  top: number
  thick: number
  /** Between two boards. */
  gap: number
  /** How far boards reach out over an open side, and how differently (±). */
  out: number
  uneven: number
  /** The beams: how wide, how far down they go under the boards; the boards' last nails are so far in from their ends. */
  beam: number
  drop: number
  inset: number
}

/** The way something lies: along x or along z. In all that follows `a` runs along it and `w` across. */
export type Way = 'x' | 'z'

export interface Board {
  look: string
  way: Way
  /** From end to end, from side to side. */
  a0: number
  a1: number
  w0: number
  w1: number
  /** Its top. */
  y: number
  /** 0…1, its own: the tone, the grain. */
  luck: number
  /** Ends and sides with nothing beyond them (a0, a1, w0, w1). */
  open: readonly [boolean, boolean, boolean, boolean]
  /** Where along it the nails are. */
  nails: number[]
}
export interface Beam {
  look: string
  way: Way
  a0: number
  a1: number
  /** Its middle. */
  w: number
  /** Its top. */
  y: number
  /** It runs along an open side, flush with it: the edge board. */
  edge: boolean
}
export interface Decking {
  boards: Board[]
  beams: Beam[]
}

/** Cells looked at each way to tell which way a path goes, and how far off neighbours have a say. */
const FAR = 6
const SAY = 2
/** Boards are no longer than this (cells). */
const LONG = 3
/** Wider floors: which third of the cells the joints of each row fall on, no two neighbours the same. */
const JOINTS = [0, 2, 1, 2, 0, 1]
/** Nails at a joint are this far from the board's end. */
const NAIL = 0.055

/** What changes in one cell may move boards this far off (cells). */
export const DECK_REACH = FAR + SAY + LONG

const mod = (n: number, m: number) => ((n % m) + m) % m

/** 0…1, the same for the same numbers. */
export function luck(a: number, b: number, c: number): number {
  let h = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(c, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const alike = (a: DeckCell | undefined, b: DeckCell | undefined) => !!a && !!b && a.y === b.y && a.look === b.look

/** How much further the path goes along x than along z at a cell of it (a wide floor goes no way more than the other). */
function lean(at: DeckAt, x: number, z: number): number {
  const c = at(x, z)
  let alongX = 0
  let alongZ = 0
  for (const s of [-1, 1]) {
    for (let i = 1; i <= FAR && alike(at(x + s * i, z), c); i++) alongX++
    for (let i = 1; i <= FAR && alike(at(x, z + s * i), c); i++) alongZ++
  }
  return Math.min(FAR, alongX) - Math.min(FAR, alongZ)
}

/** Which way the boards of a cell lie: across the way its path goes. */
export function boardsWay(at: DeckAt, x: number, z: number): Way {
  const c = at(x, z)
  let n = 0
  for (let dz = -SAY; dz <= SAY; dz++)
    for (let dx = -SAY; dx <= SAY; dx++) if (Math.abs(dx) + Math.abs(dz) <= SAY && alike(at(x + dx, z + dz), c)) n += lean(at, x + dx, z + dz)
  return n > 0 ? 'z' : 'x'
}

/** The boards and beams that begin in the cells from (x0, z0) up to (x1, z1); `boards(look)`: how many side by side in a cell. */
export function layDecking(at: DeckAt, x0: number, z0: number, x1: number, z1: number, s: DeckSizes, boards: (look: string) => number): Decking {
  const out: Decking = { boards: [], beams: [] }
  const ways = new Map<string, Way>()
  const wayOf = (x: number, z: number): Way => {
    const key = `${x},${z}`
    let way = ways.get(key)
    if (!way) ways.set(key, (way = boardsWay(at, x, z)))
    return way
  }
  /** Beams by the line they lie on: the cells across it, to be made one. */
  const lines = new Map<string, Omit<Beam, 'a0' | 'a1'> & { from: number[] }>()

  for (let z = z0; z < z1; z++)
    for (let x = x0; x < x1; x++) {
      const cell = at(x, z)
      if (!cell) continue
      const way = wayOf(x, z)
      const a = way === 'x' ? x : z
      const w = way === 'x' ? z : x
      const seen = (aa: number, ww: number) => (way === 'x' ? at(aa, ww) : at(ww, aa))
      const level = (aa: number, ww: number) => seen(aa, ww)?.y === cell.y
      const same = (aa: number) => alike(seen(aa, w), cell) && (way === 'x' ? wayOf(aa, w) : wayOf(w, aa)) === way
      // the row of cells whose boards lie end to end
      let from = a
      let to = a + 1
      while (same(from - 1)) from--
      while (same(to)) to++
      const openFrom = !level(from - 1, w)
      const openTo = !level(to, w)
      const n = boards(cell.look)

      for (let i = 0; i < n; i++) {
        const row = w * n + i
        const joint = (c: number) => to - from > LONG && mod(c, LONG) === JOINTS[mod(row, JOINTS.length)]
        if (a !== from && !joint(a)) continue
        let end = a + 1
        while (end < to && !joint(end)) end++
        const first = a === from
        const last = end === to
        const own = luck(a, row, way === 'x' ? 1 : 2)
        const away = (k: number) => s.out + (luck(row, a, k) * 2 - 1) * s.uneven
        const nails = [first ? from + s.inset : a + NAIL]
        for (let c = a + 1; c < end; c++) nails.push(c)
        nails.push(last ? to - s.inset : end - NAIL)
        const bare = (side: number) => {
          for (let c = a; c < end; c++) if (level(c, side)) return false
          return true
        }
        out.boards.push({
          look: cell.look,
          way,
          a0: first && openFrom ? a - away(3) : a + s.gap / 2,
          a1: last && openTo ? end + away(4) : end - s.gap / 2,
          w0: w + i / n + s.gap * (0.35 + 0.3 * luck(row, a, 5)),
          w1: w + (i + 1) / n - s.gap * (0.35 + 0.3 * luck(row, a, 6)),
          y: cell.y + s.top,
          luck: own,
          open: [first && openFrom, last && openTo, i === 0 && bare(w - 1), i === n - 1 && bare(w + 1)],
          nails,
        })
      }

      const beam = (at: number, edge: boolean) => {
        const key = `${way},${at},${cell.y},${cell.look},${edge}`
        const line = lines.get(key) ?? { look: cell.look, way: way === 'x' ? 'z' : 'x', w: at, y: cell.y + s.top - s.thick, edge, from: [] }
        line.from.push(w)
        lines.set(key, line)
      }
      if (a === from) beam(from + s.beam / 2, openFrom)
      if (a + 1 === to) beam(to - s.beam / 2, openTo)
      else beam(a + 1, false)
    }

  for (const { from, ...line } of lines.values()) {
    from.sort((p, q) => p - q)
    for (let i = 0; i < from.length;) {
      let n = 1
      while (from[i + n] === from[i]! + n) n++
      out.beams.push({ ...line, a0: from[i]!, a1: from[i]! + n })
      i += n
    }
  }
  return out
}
