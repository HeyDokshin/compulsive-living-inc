/** A museum hall's plan: parse the text layout (pure, tested in tests/plugins/museum/museum.test.ts). */

export interface Cell {
  x: number
  z: number
}

export type SlotKind = 'fish' | 'bug' | 'fossil' | 'mineral'
export const SLOT_KINDS: readonly SlotKind[] = ['fish', 'bug', 'fossil', 'mineral']

/** What the cells of one character show. */
export interface CaseDef {
  holds: SlotKind | 'archive' | 'artifact'
  /** Of its kind, only those that live there (`place` of a species); without it, whoever has no case of their own. */
  places?: string[]
  /** How it is built (`museum:stands`). */
  stand: string
}

/** Characters of a layout that show things unless it says otherwise. */
export const CASES: Record<string, CaseDef> = {
  F: { holds: 'fish', stand: 'museum:case' },
  B: { holds: 'bug', stand: 'museum:case' },
  O: { holds: 'fossil', stand: 'museum:dig' },
  M: { holds: 'mineral', stand: 'museum:niches' },
  E: { holds: 'archive', stand: 'museum:case' },
  A: { holds: 'artifact', stand: 'museum:plinth' },
}

/** What a layout says besides its rows. */
export interface PlanSpec {
  cases?: Record<string, CaseDef>
  /** Characters that are the back of a case: part of it, with nothing of their own. */
  behind?: Record<string, string>
  /** Doors to other halls: character → hall. */
  doors?: Record<string, string>
}

export type Side = 'north' | 'south' | 'west' | 'east'

/** Cells of one case side by side: one thing to build. */
export interface Run {
  /** The character of its case. */
  of: string
  /** Its cells, from the first up to (not including) the last. */
  x0: number
  z0: number
  x1: number
  z1: number
  /** The wall it stands against, if any: its back is to it. */
  wall: Side | null
  /** The way its front looks (radians round y, 0: +z). */
  rotY: number
}

export interface Way {
  to: string
  cells: Cell[]
  /** Where one comes out of it, and the way one looks then. */
  spawn: { x: number; z: number; rotY: number }
}

export interface HallPlan {
  width: number
  depth: number
  cases: Record<string, CaseDef>
  /** The cells of every case, in reading order. */
  slots: Record<string, Cell[]>
  runs: Run[]
  /** Runs of `E` cells side by side, in reading order: a thematic exhibit fills one. */
  showcases: Cell[][]
  /** Where the player appears (center of the S cells). */
  spawn: { x: number; z: number; rotY: number }
  /** Doors to the island, and to other halls. */
  doors: Cell[]
  ways: Way[]
  desks: Cell[]
  /** Where the curator stands (center of the C cells), if anywhere. */
  curator: { x: number; z: number } | null
  /** Decorations standing on the floor. */
  decor: Array<Cell & { kind: 'plant' | 'lamp' }>
  /** Benches, two cells each: the middle of one and the way it looks. */
  benches: Array<Cell & { rotY: number }>
  /** Cells you can't walk into (cases, decor, desk, walls). */
  blocked: Set<string>
  /** Whose case a cell is of (its back too), or undefined. */
  caseAt(x: number, z: number): string | undefined
  at(x: number, z: number): string
  /** The character whose floor lies there: what stands on a carpet leaves it whole. */
  floorOf(x: number, z: number): string
}

export const WALLS = '#w='
/** Benches: the way one sitting on it looks. */
const BENCH: Record<string, number> = { n: Math.PI, u: 0 }
const SOLID = 'pLRC' + WALLS + Object.keys(BENCH).join('')

/** The way out of a wall into the room. */
const INTO: Record<Side, number> = { north: 0, west: Math.PI / 2, south: Math.PI, east: -Math.PI / 2 }

export function parseHall(rows: readonly string[], spec: PlanSpec = {}): HallPlan {
  const depth = rows.length
  const width = Math.max(0, ...rows.map((r) => r.length))
  if (!depth || rows.some((r) => r.length !== width)) throw new Error('museum layout: all rows must have the same length')
  const cases = { ...CASES, ...spec.cases }
  const behind = spec.behind ?? {}
  const at = (x: number, z: number) => rows[z]?.[x] ?? ' '
  const caseAt = (x: number, z: number): string | undefined => {
    const ch = behind[at(x, z)] ?? at(x, z)
    return ch in cases ? ch : undefined
  }
  const plan: HallPlan = {
    width,
    depth,
    cases,
    slots: Object.fromEntries(Object.keys(cases).map((c) => [c, []])),
    runs: [],
    showcases: [],
    spawn: { x: width / 2, z: depth / 2, rotY: Math.PI },
    doors: [],
    ways: [],
    desks: [],
    curator: null,
    decor: [],
    benches: [],
    blocked: new Set(),
    caseAt,
    at,
    floorOf: (x, z) => {
      while (at(x, z) in BENCH) x--
      return at(x, z)
    },
  }
  const spawn: Cell[] = []
  const curator: Cell[] = []
  const ways = new Map<string, Cell[]>()
  rows.forEach((row, z) =>
    [...row].forEach((ch, x) => {
      const of = caseAt(x, z)
      if (of && ch === of) plan.slots[of]!.push({ x, z })
      if (ch === 'E') {
        if (row[x - 1] === 'E') plan.showcases.at(-1)!.push({ x, z })
        else plan.showcases.push([{ x, z }])
      }
      if (ch === 'S') spawn.push({ x, z })
      if (ch === 'D') plan.doors.push({ x, z })
      if (ch === 'R') plan.desks.push({ x, z })
      if (ch === 'C') curator.push({ x, z })
      if (ch === 'p' || ch === 'L') plan.decor.push({ x, z, kind: ch === 'p' ? 'plant' : 'lamp' })
      if (ch in BENCH && row[x - 1] === ch) plan.benches.push({ x: x - 0.5, z, rotY: BENCH[ch]! })
      const to = spec.doors?.[ch]
      if (to) ways.set(to, [...(ways.get(to) ?? []), { x, z }])
      if (of || SOLID.includes(ch)) plan.blocked.add(`${x},${z}`)
    }),
  )
  for (const [to, cells] of ways) {
    const { x, z } = center(cells)
    const side = sideAt(cells[0]!, width, depth)
    const rotY = side ? INTO[side] : Math.PI
    plan.ways.push({ to, cells, spawn: { x: x + Math.sin(rotY), z: z + Math.cos(rotY), rotY } })
  }
  plan.runs = findRuns(plan)
  if (spawn.length) plan.spawn = { ...center(spawn), rotY: Math.PI }
  else if (plan.ways.length) plan.spawn = { ...plan.ways[0]!.spawn }
  if (curator.length) plan.curator = center(curator)
  return plan
}

function sideAt({ x, z }: Cell, width: number, depth: number): Side | null {
  return z === 0 ? 'north' : z === depth - 1 ? 'south' : x === 0 ? 'west' : x === width - 1 ? 'east' : null
}

/** The cases' cells, gathered into rectangles: along the row, then down as far as it is as wide. */
function findRuns({ width, depth, caseAt }: HallPlan): Run[] {
  const taken = new Set<number>()
  const runs: Run[] = []
  const free = (x: number, z: number, of: string) => caseAt(x, z) === of && !taken.has(x + z * width)
  for (let z = 0; z < depth; z++)
    for (let x = 0; x < width; x++) {
      const of = caseAt(x, z)
      if (!of || taken.has(x + z * width)) continue
      let x1 = x + 1
      while (free(x1, z, of)) x1++
      let z1 = z + 1
      const whole = () => {
        for (let i = x; i < x1; i++) if (!free(i, z1, of)) return false
        return true
      }
      while (whole()) z1++
      for (let k = z; k < z1; k++) for (let i = x; i < x1; i++) taken.add(i + k * width)
      const along: Array<[Side, boolean, number]> = [
        ['north', z === 1, x1 - x],
        ['south', z1 === depth - 1, x1 - x],
        ['west', x === 1, z1 - z],
        ['east', x1 === width - 1, z1 - z],
      ]
      // (in a corner it stands along the wall it is longer by)
      const [wall] = along.filter(([, touches]) => touches).sort((a, b) => b[2] - a[2])[0] ?? [null]
      runs.push({ of, x0: x, z0: z, x1, z1, wall, rotY: wall ? INTO[wall] : 0 })
    }
  return runs
}

function center(cells: Cell[]): { x: number; z: number } {
  return {
    x: cells.reduce((s, c) => s + c.x + 0.5, 0) / cells.length,
    z: cells.reduce((s, c) => s + c.z + 0.5, 0) / cells.length,
  }
}

/** A run seen from its front: how long it is from left to right and how deep; and where a point of it (from its back left corner) is on the plan. */
export function runFrame({ x0, z0, x1, z1, rotY }: Pick<Run, 'x0' | 'z0' | 'x1' | 'z1' | 'rotY'>) {
  const c = Math.round(Math.cos(rotY))
  const s = Math.round(Math.sin(rotY))
  const ox = c + s > 0 ? x0 : x1
  const oz = c - s > 0 ? z0 : z1
  const [w, d] = [x1 - x0, z1 - z0]
  return {
    long: s ? d : w,
    deep: s ? w : d,
    place: (u: number, v: number): { x: number; z: number } => ({ x: ox + u * c + v * s, z: oz - u * s + v * c }),
  }
}

/** Floor block under a layout character (`floors['.']` is the default). */
export function floorBlock(ch: string, floors: Record<string, string>): string {
  return floors[ch] ?? floors['.'] ?? 'core:planks'
}
