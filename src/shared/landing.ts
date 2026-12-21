/**
 * Where a new islander lands (pure, tested in tests/plugins/onboarding/onboarding.test.ts): a spot on a sandy beach with
 * open sea in front, deep enough for a pier and wide enough for a boat to come in, as close as can be
 * to where the island's life is (the shop). Plus the geometry of that pier.
 */

/** What a cell is to a landing: dry beach sand, open sea (outside the island counts too), or anything else. */
export type Cell = 'sand' | 'sea' | 'other'

export interface LandingQuery {
  sizeX: number
  sizeZ: number
  cell(x: number, z: number): Cell
}

export interface Landing {
  /** The beach cell the pier starts from, and the direction out to sea (one of the four). */
  x: number
  z: number
  dx: number
  dz: number
  /** Pier cells out from the beach (two wide). */
  length: number
}

export interface LandingOptions {
  length: number
  /** Open sea needed past the pier's end for the boat (cells), three lanes wide. */
  clear: number
  /** Prefer beaches close to this point. */
  near: { x: number; z: number }
  /** Reject shore cells that do not lead inland. */
  accept?: (landing: Landing) => boolean
}

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

/** The pier's second lane is to this side of the direction (the same rule the pier is built with). */
const side = (dx: number, dz: number) => ({ x: dz, z: dx })

export function findLanding(q: LandingQuery, o: LandingOptions): Landing | null {
  const at = (x: number, z: number): Cell => (x < 0 || z < 0 || x >= q.sizeX || z >= q.sizeZ ? 'sea' : q.cell(x, z))
  let best: Landing | null = null
  let bestD = Infinity
  for (let z = 1; z < q.sizeZ - 1; z++)
    for (let x = 1; x < q.sizeX - 1; x++) {
      if (q.cell(x, z) !== 'sand') continue
      const d = Math.hypot(x - o.near.x, z - o.near.z)
      if (d >= bestD) continue
      for (const [dx, dz] of DIRS) {
        const s = side(dx, dz)
        // both lanes start on the beach…
        if (at(x + s.x, z + s.z) !== 'sand') continue
        let ok = true
        // …the pier stands in the sea…
        for (let k = 1; k <= o.length && ok; k++) ok = at(x + dx * k, z + dz * k) === 'sea' && at(x + dx * k + s.x, z + dz * k + s.z) === 'sea'
        // …and past its end there is room for the boat (a lane on each side too)
        for (let k = o.length + 1; k <= o.length + o.clear && ok; k++)
          for (let l = -1; l <= 2 && ok; l++) ok = at(x + dx * k + s.x * l, z + dz * k + s.z * l) === 'sea'
        if (!ok) continue
        const landing = { x, z, dx, dz, length: o.length }
        if (o.accept && !o.accept(landing)) continue
        best = landing
        bestD = d
        break
      }
    }
  return best
}

/** The pier's cells (`k` 1…length out from the beach, `lane` 0 or 1). */
export function pierCells(l: Landing): Array<{ x: number; z: number; k: number; lane: number }> {
  const s = side(l.dx, l.dz)
  const out: Array<{ x: number; z: number; k: number; lane: number }> = []
  for (let k = 1; k <= l.length; k++) for (const lane of [0, 1]) out.push({ x: l.x + l.dx * k + s.x * lane, z: l.z + l.dz * k + s.z * lane, k, lane })
  return out
}

/** A point on the pier's middle line, `k` cells out from the beach cell's middle (0 = on the beach). */
export function pierPoint(l: Landing, k: number): { x: number; z: number } {
  const s = side(l.dx, l.dz)
  return { x: l.x + 0.5 + l.dx * k + s.x * 0.5, z: l.z + 0.5 + l.dz * k + s.z * 0.5 }
}
