/**
 * The rounded corners of soft voxels (pure, no three.js). Where edges of a voxel solid meet, turn or run into a
 * wall, the piece of surface round that lattice point depends only on which of the eight voxels about it are
 * filled: 256 cases, worked out once each. Coordinates are in rounding radii from the point.
 */

/** How far a rounded edge bulges out of the straight cut between its two faces' borders. */
export const BULGE = 1 - Math.SQRT1_2

export interface Corner {
  /**
   * `pass`: nothing is rounded here, the faces run on through the point; `edge`: one straight rounded edge runs
   * through; `patch`: a piece of its own (`tris`).
   */
  kind: 'pass' | 'edge' | 'patch'
  tris: Tri[]
  /** The same piece cut along the borders of the voxels, for where they have different colours: no triangle lies on two of them. */
  cut: Tri[]
}

export interface Tri {
  /** Nine numbers: its corners; then nine: their normals. */
  at: number[]
  normal: number[]
  /** The filled voxel (0…7) it belongs to. */
  owner: number
  /** The axes (bits 1, 2, 4) along which the surface runs on level from its voxel to the next one. */
  level: number
}

type P3 = readonly [number, number, number]
interface Knot {
  at: P3
  /** The surfaces that meet here (one but where two walls meet inside a corner). */
  normals: P3[]
}

/** Is the voxel on this side of the point (−1/1 along x, y, z) filled? Bit x + 2y + 4z. */
const bitOf = (s: readonly number[]) => (s[0]! > 0 ? 1 : 0) | (s[1]! > 0 ? 2 : 0) | (s[2]! > 0 ? 4 : 0)

const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (a: P3): P3 => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

/** The border of the piece on one side of the point: runs of knots, solid to their inner side. `convex`: a rounded edge leaves here. */
function side(config: number, axis: 0 | 1 | 2, sign: 1 | -1): { runs: Knot[][]; filled: number } {
  const a = ((axis + 1) % 3) as 0 | 1 | 2
  const b = ((axis + 2) % 3) as 0 | 1 | 2
  const vec = (va: number, vb: number, vc: number): P3 => {
    const o = [0, 0, 0]
    o[a] = va
    o[b] = vb
    o[axis] = vc
    return [o[0]!, o[1]!, o[2]!]
  }
  // the four voxels round this direction, one after another, and the borders between them
  const ring = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ] as const
  const full = ring.map(([qa, qb]) => (config >> bitOf(vec(qa, qb, sign))) & 1)
  const rim = [
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 0],
  ] as const // rim[i] lies between ring[i] and ring[i + 1]
  const filled = full[0]! + full[1]! + full[2]! + full[3]!
  const runs: Knot[][] = []
  /** The surface round the voxels `from`…`to` (steps round the ring, all alike): their two borders. */
  const run = (from: number, to: number, solid: boolean, convex: boolean) => {
    const i0 = (from + 3) % 4
    const i1 = to % 4
    const knot = (i: number, step: 1 | -1): Knot => {
      const [ra, rb] = rim[i]!
      // out of the solid, across the border: along the ring for a solid run, against it for a gap
      const na = step * (solid ? 1 : -1) * -rb
      const nb = step * (solid ? 1 : -1) * ra
      return { at: vec(ra, rb, sign), normals: [vec(na, nb, 0)] }
    }
    const k0 = knot(i0, -1)
    const k1 = knot(i1, 1)
    const mid: Knot[] = []
    if (convex) {
      const n = unit([k0.normals[0]![0] + k1.normals[0]![0], k0.normals[0]![1] + k1.normals[0]![1], k0.normals[0]![2] + k1.normals[0]![2]])
      const [qa, qb] = ring[from % 4]!
      mid.push({ at: vec(qa * BULGE, qb * BULGE, sign), normals: [n] })
    } else if (from === to) mid.push({ at: vec(0, 0, sign), normals: [k0.normals[0]!, k1.normals[0]!] })
    // counted so that the solid lies under the run seen from outside: direction = outward normal × this axis
    const out: P3 = [k0.normals[0]![0] + k1.normals[0]![0], k0.normals[0]![1] + k1.normals[0]![1], k0.normals[0]![2] + k1.normals[0]![2]]
    const along = cross(out, vec(0, 0, sign))
    const forward = dot(sub(k1.at, k0.at), along) > 0
    runs.push(forward ? [k0, ...mid, k1] : [k1, ...mid.reverse(), k0])
  }
  if (filled === 1) run(full.indexOf(1), full.indexOf(1), true, true)
  else if (filled === 3) run(full.indexOf(0), full.indexOf(0), false, false)
  else if (filled === 2) {
    const i = full.indexOf(1)
    if (full[(i + 1) % 4]) run(i, i + 1, true, false)
    else if (full[(i + 3) % 4]) run(i + 3, i + 4, true, false)
    // two voxels touching by an edge: joined, a crease on both open sides (rounded, light would shine through between them)
    else for (let k = 0; k < 4; k++) if (!full[k]) run(k, k, false, false)
  }
  return { runs, filled }
}

/** The surface with the least area that closes a loop of knots (the true one is made of flat pieces, so it is that one or next to it). */
function closeLoop(loop: Knot[]): Array<[number, number, number]> {
  const n = loop.length
  const cost: number[][] = Array.from({ length: n }, () => Array.from({ length: n }, () => 0))
  const via: number[][] = Array.from({ length: n }, () => Array.from({ length: n }, () => -1))
  const area = (i: number, j: number, k: number) => Math.hypot(...cross(sub(loop[j]!.at, loop[i]!.at), sub(loop[k]!.at, loop[i]!.at)))
  for (let span = 2; span < n; span++)
    for (let i = 0; i + span < n; i++) {
      const k = i + span
      cost[i]![k] = Infinity
      for (let j = i + 1; j < k; j++) {
        const c = cost[i]![j]! + cost[j]![k]! + area(i, j, k)
        if (c < cost[i]![k]! - 1e-9) {
          cost[i]![k] = c
          via[i]![k] = j
        }
      }
    }
  const out: Array<[number, number, number]> = []
  const take = (i: number, k: number) => {
    const j = via[i]![k]!
    if (j < 0) return
    if (area(i, j, k) > 1e-6) out.push([i, j, k])
    take(i, j)
    take(j, k)
  }
  take(0, n - 1)
  return out
}

function work(config: number): Corner {
  if (config === 0 || config === 255) return { kind: 'pass', tris: [], cut: [] }
  const runs: Knot[][] = []
  let rounded = 0
  for (const axis of [0, 1, 2] as const)
    for (const sign of [1, -1] as const) {
      const s = side(config, axis, sign)
      runs.push(...s.runs)
      if (s.filled === 1) rounded++
    }
  if (!rounded) return { kind: 'pass', tris: [], cut: [] }
  let count = 0
  for (let b = config; b; b >>= 1) count += b & 1
  if (rounded === 2 && count === 2) return { kind: 'edge', tris: [], cut: [] }
  // runs end where the next begins
  const key = (p: P3) => p.join()
  const from = new Map(runs.map((r) => [key(r[0]!.at), r]))
  const tris: Tri[] = []
  const cut: Tri[] = []
  while (from.size) {
    const loop: Knot[] = []
    let r = from.values().next().value!
    while (from.delete(key(r[0]!.at))) {
      loop.push(...r.slice(0, -1))
      r = from.get(key(r.at(-1)!.at)) ?? r
    }
    for (const t of closeLoop(loop)) {
      const [a, b, c] = t.map((i) => loop[i]!) as [Knot, Knot, Knot]
      const n = unit(cross(sub(b.at, a.at), sub(c.at, a.at)))
      const spots = [a, b, c].map((k): Spot => ({ at: k.at, normal: k.normals.reduce((best, m) => (dot(m, n) > dot(best, n) ? m : best)) }))
      tris.push(triOf(config, spots, n))
      for (const piece of cutUp(spots))
        for (let i = 2; i < piece.length; i++) {
          const part = [piece[0]!, piece[i - 1]!, piece[i]!]
          if (Math.hypot(...cross(sub(part[1]!.at, part[0]!.at), sub(part[2]!.at, part[0]!.at))) > 1e-6) cut.push(triOf(config, part, n))
        }
    }
  }
  return { kind: 'patch', tris, cut }
}

interface Spot {
  at: P3
  normal: P3
}

/** A triangle cut along the three planes between the voxels. */
function cutUp(tri: Spot[]): Spot[][] {
  let pieces = [tri]
  for (const k of [0, 1, 2] as const)
    pieces = pieces.flatMap((piece) => {
      const sides: [Spot[], Spot[]] = [[], []]
      piece.forEach((p, i) => {
        const q = piece[(i + 1) % piece.length]!
        if (p.at[k] <= 0) sides[0].push(p)
        if (p.at[k] >= 0) sides[1].push(p)
        if (p.at[k] * q.at[k] >= 0) return
        // from the same end whichever triangle asks: both sides of an edge get the very same point
        const [lo, hi] = p.at[k] < 0 ? [p, q] : [q, p]
        const t = lo.at[k] / (lo.at[k] - hi.at[k])
        const mix = (a: P3, b: P3, d: number) => a[d]! + (b[d]! - a[d]!) * t
        const at = [0, 1, 2].map((d) => (d === k ? 0 : mix(lo.at, hi.at, d))) as unknown as P3
        const mid = { at, normal: unit([mix(lo.normal, hi.normal, 0), mix(lo.normal, hi.normal, 1), mix(lo.normal, hi.normal, 2)]) }
        sides[0].push(mid)
        sides[1].push(mid)
      })
      // (one that lies in the plane itself is no two pieces)
      return piece.every((p) => p.at[k] === 0) ? [piece] : sides.filter((s) => s.some((p) => p.at[k] !== 0))
    })
  return pieces
}

function triOf(config: number, spots: Spot[], n: P3): Tri {
  const [a, b, c] = spots as [Spot, Spot, Spot]
  const owner = ownerOf(config, a.at, b.at, c.at, n)
  const filled = (v: number) => (config >> v) & 1
  let level = 0
  for (let k = 0; k < 3; k++) {
    const next = owner ^ (1 << k)
    // (what the surface looks at stands on it: no neighbour of its own level) and nothing stands on the next voxel there
    if (Math.abs(n[k]!) < 0.5 && filled(next) && [0, 1, 2].every((d) => d === k || Math.abs(n[d]!) < 1e-6 || !filled(next ^ (1 << d)))) level |= 1 << k
  }
  return { at: spots.flatMap((s) => s.at), normal: spots.flatMap((s) => s.normal), owner, level }
}

/** The filled voxel right under a triangle. */
function ownerOf(config: number, a: P3, b: P3, c: P3, n: P3): number {
  // a flat one (over a voxel's rounded-off corner there may be none under it) goes with the level round it, not with what stands on that
  const deep = Math.max(...n) > 1 - 1e-6 || Math.min(...n) < 1e-6 - 1 ? 1 : 1e-3
  let best = 0
  let far = Infinity
  for (let v = 0; v < 8; v++) {
    if (!((config >> v) & 1)) continue
    let d = 0
    for (let k = 0; k < 3; k++) {
      const p = (a[k]! + b[k]! + c[k]!) / 3 - n[k]! * deep
      // how far outside the voxel's octant
      const out = (v >> k) & 1 ? -p : p
      d += Math.max(0, out) ** 2 - Math.min(0, out) * -1e-3
    }
    if (d < far) {
      far = d
      best = v
    }
  }
  return best
}

const known = new Map<number, Corner>()
/** The surface round a lattice point whose voxels are filled as the bits say (voxel at +x: 1, +y: 2, +z: 4). */
export function cornerOf(config: number): Corner {
  let corner = known.get(config)
  if (!corner) known.set(config, (corner = work(config)))
  return corner
}
