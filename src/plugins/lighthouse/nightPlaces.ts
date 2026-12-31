/**
 * Where everybody is on the night of the lighthouse (pure, tested in tests/plugins/lighthouse/night-places.test.ts): cells
 * to stand on before the tower's door, one for each and none on the way to it, and the boat's way in: a lane of open sea
 * that ends at a shore near the door.
 */
import type { Ride } from '@shared/boatRide'

export interface Spot {
  x: number
  z: number
}

/** The height one stands at on a cell (null: nobody can). */
export type Stand = (x: number, z: number) => number | null

const SIDES = [
  [0, 1],
  [1, 0],
  [-1, 0],
  [0, -1],
] as const

const key = (x: number, z: number) => `${x},${z}`

/** Cells one walks to from the door, no further off than `reach`, nearest by the way first (the door is the first). */
export function around(door: Spot, stand: Stand, reach: number): Spot[] {
  const seen = new Set([key(door.x, door.z)])
  const out: Spot[] = [door]
  for (let i = 0; i < out.length; i++) {
    const c = out[i]!
    const y = stand(c.x, c.z)
    for (const [dx, dz] of SIDES) {
      const [x, z] = [c.x + dx, c.z + dz]
      if (seen.has(key(x, z)) || Math.hypot(x - door.x, z - door.z) > reach) continue
      const to = stand(x, z)
      if (to === null || (y !== null && Math.abs(to - y) > 1)) continue
      seen.add(key(x, z))
      out.push({ x, z })
    }
  }
  return out
}

/** So far from the middle of the gathering they like to stand (blocks). */
const ROUND = 3
/** Behind the line of the door one sees little of it: only when there is no better room. */
const BEHIND = 4

/**
 * `n` cells for those who come, best first, round the `hub` where the talking is: with an arm's length between them while
 * there is room, and on the cells of `ways` (to the door, from the boat) only when there is no other. Fewer, if the cape has fewer.
 */
export function standing(cells: readonly Spot[], hub: Spot, taken: readonly Spot[], ways: readonly Spot[], n: number): Spot[] {
  const no = new Set(taken.map((c) => key(c.x, c.z)))
  const way = new Set(ways.map((c) => key(c.x, c.z)))
  const cost = (c: Spot) => Math.abs(Math.hypot(c.x - hub.x, c.z - hub.z) - ROUND) + (c.z < hub.z - 1 ? BEHIND : 0)
  const free = cells.filter((c) => !no.has(key(c.x, c.z))).sort((a, b) => cost(a) - cost(b) || a.z - b.z || a.x - b.x)
  const out: Spot[] = []
  const got = new Set<string>()
  const beside = (c: Spot) => SIDES.some(([dx, dz]) => got.has(key(c.x + dx, c.z + dz)))
  for (const good of [(c: Spot) => !way.has(key(c.x, c.z)) && !beside(c), (c: Spot) => !way.has(key(c.x, c.z)), () => true])
    for (const c of free) {
      if (out.length >= n) return out
      if (got.has(key(c.x, c.z)) || !good(c)) continue
      got.add(key(c.x, c.z))
      out.push(c)
    }
  return out
}

export interface Berth {
  /** The cell of the shore one steps out onto. */
  shore: Spot
  ride: Ride
}

export interface Lane {
  /** How far out the boat comes from, and how much sea it needs to each side of its way (blocks). */
  length: number
  wide: number
  /** Half of the boat (blocks): its bow comes up to the shore. */
  half: number
  sway: number
}

/** Ways in that are tried from a cell of the shore. */
const WAYS = 16
/** The sea begins no further from the shore's cell than this (blocks): one steps over. */
const EDGE = 1.75

/** The nearest shore to the door (the first of `cells`) a boat can come up to; null: there is none. */
export function berthOf(cells: readonly Spot[], sea: (x: number, z: number) => boolean, low: (c: Spot) => boolean, lane: Lane): Berth | null {
  const wet = (x: number, z: number) => sea(Math.floor(x), Math.floor(z))
  for (const c of cells) {
    if (!low(c)) continue
    const [cx, cz] = [c.x + 0.5, c.z + 0.5]
    for (let k = 0; k < WAYS; k++) {
      const a = (k / WAYS) * Math.PI * 2
      const [dx, dz] = [Math.cos(a), Math.sin(a)]
      let edge = 0.5
      while (edge <= EDGE && !wet(cx + dx * edge, cz + dz * edge)) edge += 0.25
      if (edge > EDGE) continue
      let open = true
      for (let d = edge; open && d <= edge + lane.half * 2 + lane.length; d += 0.5) {
        // (the bow is narrow, and the shore on either side of it is no hindrance)
        const wide = Math.min(lane.wide, 0.5 + (d - edge) * 0.6)
        for (let o = -wide; open && o <= wide; o += 0.5) open = wet(cx + dx * d - dz * o, cz + dz * d + dx * o)
      }
      if (!open) continue
      const at = (d: number) => ({ x: cx + dx * d, z: cz + dz * d })
      return { shore: c, ride: { from: at(edge + lane.half + lane.length), to: at(edge + lane.half), sway: lane.sway } }
    }
  }
  return null
}
