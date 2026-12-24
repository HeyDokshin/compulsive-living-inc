/** The room inside the house: where the walls, the floor and the door are (pure, tested). */

export type CellKind = 'outside' | 'floor' | 'wall' | 'door'

export interface RoomPlan {
  /** First cell of the room inside the area. */
  x0: number
  z0: number
  w: number
  d: number
  /** The door: in the middle of the front wall (+z). */
  door: { x: number; z: number }
  /** Where you appear when coming in: just inside the door. */
  spawn: { x: number; z: number }
  kindAt(x: number, z: number): CellKind
  /** Which way a wall faces out (for camera-facing low walls): unit x/z, or 0 for corners' other axis. */
  outward(x: number, z: number): { x: number; z: number }
}

/** A w × d room (walls included) centered in an areaW × areaD area. */
export function planRoom(w: number, d: number, areaW = 16, areaD = 16): RoomPlan {
  const x0 = Math.floor((areaW - w) / 2)
  const z0 = Math.floor((areaD - d) / 2)
  const door = { x: x0 + Math.floor(w / 2), z: z0 + d - 1 }
  const inside = (x: number, z: number) => x >= x0 && x < x0 + w && z >= z0 && z < z0 + d
  return {
    x0,
    z0,
    w,
    d,
    door,
    spawn: { x: door.x + 0.5, z: door.z - 0.5 },
    kindAt(x, z) {
      if (!inside(x, z)) return 'outside'
      if (x === door.x && z === door.z) return 'door'
      return x === x0 || z === z0 || x === x0 + w - 1 || z === z0 + d - 1 ? 'wall' : 'floor'
    },
    outward(x, z) {
      return { x: x === x0 ? -1 : x === x0 + w - 1 ? 1 : 0, z: z === z0 ? -1 : z === z0 + d - 1 ? 1 : 0 }
    },
  }
}

/** Where something hanging on a wall of the old room hangs in the new one (area cells), or null. */
export function moveToWall(from: RoomPlan, to: RoomPlan, x: number, z: number): { x: number; z: number } | null {
  if (from.kindAt(x, z) !== 'wall') return null
  const out = from.outward(x, z)
  const at = { x: out.x < 0 ? to.x0 : out.x > 0 ? to.x0 + to.w - 1 : x, z: out.z < 0 ? to.z0 : out.z > 0 ? to.z0 + to.d - 1 : z }
  return to.kindAt(at.x, at.z) === 'wall' ? at : null
}

/**
 * Windows of a room (area cells on the wall ring): two in the back wall (one in a narrow room), one
 * in the middle of each side wall; never in the front wall with the door, never in a corner, never
 * in a `hidden` cell (behind the stairs).
 */
export function windowsOf(p: RoomPlan, hidden: ReadonlyArray<{ x: number; z: number }> = []): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = []
  if (p.w >= 8) out.push({ x: p.x0 + 2, z: p.z0 }, { x: p.x0 + p.w - 3, z: p.z0 })
  else out.push({ x: p.x0 + Math.floor(p.w / 2), z: p.z0 })
  if (p.d >= 5) {
    const z = p.z0 + Math.floor((p.d - 1) / 2)
    out.push({ x: p.x0, z }, { x: p.x0 + p.w - 1, z })
  }
  return out.filter((c) => !hidden.some((h) => h.x === c.x && h.z === c.z))
}

/** Loan: how much a payment really takes (never more than owed or held). */
export function payment(want: number, debt: number, bells: number): number {
  return Math.max(0, Math.min(Math.round(want), debt, bells))
}

export interface Cell {
  x: number
  z: number
}

/**
 * Stairs of a room (area cells). A flight goes up along a wall to a landing in the back left corner; a well
 * is the opening in the floor a flight below comes up through. Floors match: the way one walks into a well is
 * the way one goes on down the flight below it.
 */
export interface Steps {
  /** From the one stepped on first. */
  cells: Cell[]
  /** Where one stands before stepping on them. */
  beside: Cell
  /** The top of a flight. */
  landing: Cell | null
  /** The way the cells go on from `beside`. */
  dir: Cell
  /** Towards the wall they run along. */
  wall: Cell
  /** Blocks up (a well: down, negative) per cell. */
  rise: number
}

const NORTH: Cell = { x: 0, z: -1 }
const WEST: Cell = { x: -1, z: 0 }
const row = (from: Cell, dir: Cell, n: number): Cell[] => Array.from({ length: n }, (_, i) => ({ x: from.x + dir.x * i, z: from.z + dir.z * i }))

/** How many cells a flight may take: what is asked for, as far as the room has them (the landing and a step before it too). */
const fitting = (want: number, inner: number): number => Math.max(2, Math.min(want, inner - 2))

/** Up from the main room: along the back wall, to the left, `height` blocks in `length` cells. */
export function stairsUp(p: RoomPlan, height: number, length: number): Steps {
  const n = fitting(length, p.w - 2)
  const landing = { x: p.x0 + 1, z: p.z0 + 1 }
  const foot = { x: landing.x + n, z: landing.z }
  return { cells: row(foot, WEST, n), beside: { x: foot.x + 1, z: foot.z }, landing, dir: WEST, wall: NORTH, rise: height / n }
}

/** The opening in the attic floor they come up through: along the back wall, going down to the right. */
export function atticWell(p: RoomPlan, slope: number, length: number): Steps {
  const beside = { x: p.x0 + 1, z: p.z0 + 1 }
  const n = fitting(length, p.w - 2)
  return { cells: row({ x: beside.x + 1, z: beside.z }, { x: 1, z: 0 }, n), beside, landing: null, dir: { x: 1, z: 0 }, wall: NORTH, rise: -slope }
}

/** The opening in the main room's floor down to the basement: along the left wall, going down to the front. */
export function basementWell(p: RoomPlan, slope: number, length: number): Steps {
  const beside = { x: p.x0 + 1, z: p.z0 + 2 }
  const n = fitting(length, p.d - 3)
  return { cells: row({ x: beside.x, z: beside.z + 1 }, { x: 0, z: 1 }, n), beside, landing: null, dir: { x: 0, z: 1 }, wall: WEST, rise: -slope }
}

/** Up from the basement: along the left wall, to the back. */
export function basementStairs(p: RoomPlan, height: number, length: number): Steps {
  const n = fitting(length, p.d - 2)
  const landing = { x: p.x0 + 1, z: p.z0 + 1 }
  const foot = { x: landing.x, z: landing.z + n }
  return { cells: row(foot, NORTH, n), beside: { x: foot.x, z: foot.z + 1 }, landing, dir: NORTH, wall: WEST, rise: height / n }
}

/** The cells furniture may not stand in, or nobody gets to the stairs: before the first step and beside that, into the room. */
export const approach = (st: Steps): Cell[] => [st.beside, { x: st.beside.x - st.wall.x, z: st.beside.z - st.wall.z }]

/** Wall cells hidden behind a flight (nothing to hang or look out of there). */
export function behind(st: Steps): Cell[] {
  if (!st.landing) return []
  const cells = [...st.cells, st.landing].map((c) => ({ x: c.x + st.wall.x, z: c.z + st.wall.z }))
  // the wall the landing ends at
  return [...cells, { x: st.landing.x + st.dir.x, z: st.landing.z + st.dir.z }]
}

/**
 * Where one is (area coordinates, height above the floor) `s` cells along the way over the stairs: 0 — in the
 * middle of `beside`, 0.5 — at the first step. The end of the way is `wayLength`.
 */
export function onSteps(st: Steps, s: number, out: { x: number; y: number; z: number }): void {
  out.x = st.beside.x + 0.5 + st.dir.x * s
  out.z = st.beside.z + 0.5 + st.dir.z * s
  out.y = st.rise * Math.min(st.cells.length, Math.max(0, s - 0.5))
}

/** The way over the stairs: to the middle of the landing, or down to the last step in a well. */
export const wayLength = (st: Steps): number => st.cells.length + (st.landing ? 1 : 0)

/** The free cell nearest to (x, z) (area cells), or null. */
export function nearest(x: number, z: number, p: RoomPlan, free: (x: number, z: number) => boolean): Cell | null {
  let best: Cell | null = null
  let d = Infinity
  for (let cz = p.z0; cz < p.z0 + p.d; cz++)
    for (let cx = p.x0; cx < p.x0 + p.w; cx++) {
      const far = (cx - x) ** 2 + (cz - z) ** 2
      if (far < d && free(cx, cz)) {
        d = far
        best = { x: cx, z: cz }
      }
    }
  return best
}

/**
 * As `nearest`, but only on the floor of the room (a doorway is an open cell of the wall: no place for a chair), and
 * never one of the places that must stay clear themselves (the way to the stairs, the step at a door).
 */
export function nearestClear(x: number, z: number, p: RoomPlan, clear: ReadonlyArray<Cell>, free: (x: number, z: number) => boolean): Cell | null {
  return nearest(x, z, p, (cx, cz) => p.kindAt(cx, cz) === 'floor' && free(cx, cz) && !clear.some((c) => c.x === cx && c.z === cz))
}

/** May the next house be ordered: is there one, is the loan paid, are no works under way (`readyDay` ≥ 0)? */
export function mayOrder(debt: number, readyDay: number, next: boolean): 'ok' | 'max' | 'debt' | 'busy' {
  return !next ? 'max' : debt > 0 ? 'debt' : readyDay >= 0 ? 'busy' : 'ok'
}

/** Wall lamps of a room without windows: two on the back wall, one or two on each side (area cells). */
export const lampsOf = (p: RoomPlan): Cell[] => {
  const x1 = p.x0 + p.w - 1
  return [
    { x: p.x0 + Math.floor(p.w / 2) - 1, z: p.z0 },
    { x: x1 - 1, z: p.z0 },
    { x: x1, z: p.z0 + 3 },
    { x: x1, z: p.z0 + p.d - 3 },
    { x: p.x0, z: p.z0 + p.d - 2 },
    { x: p.x0 + 2, z: p.z0 + p.d - 1 },
    { x: x1 - 2, z: p.z0 + p.d - 1 },
  ]
}

/** Whether the cell is this one. */
export const onCell = (c: { x: number; z: number } | null, x: number, z: number): boolean => !!c && c.x === x && c.z === z
