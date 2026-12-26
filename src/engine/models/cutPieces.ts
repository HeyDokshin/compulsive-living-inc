/**
 * Pieces cut out of a mesh that turn apart from the rest: a door's leaf, a chest's lid. The cut goes straight through
 * along an outline, so both sides of it stay as they were drawn; what is seen in the opening is made here too.
 * Pure: no three.js, tested in tests/engine/models/cut-pieces.test.ts.
 */
import { z } from 'zod'

type Point3 = [number, number, number]
const Flat = z.tuple([z.number(), z.number()])

/** A model's piece that turns (`cut`), in voxels counted from where the thing stands. */
export const CutSchema = z.object({
  /** Its outline: bulging everywhere, seen from the front (x, y), or from above (x, z) when it is `level`. */
  outline: z.array(Flat).min(3).max(32),
  /** Seen from above: a lid (else from the front: a door). */
  level: z.boolean().default(false),
  /** What of the thing is taken, along the way one looks: from the far end to the near one. */
  from: z.number(),
  to: z.number(),
  /** The point it turns about (a door's hollow begins as deep as that), and how it is turned wide open (radians round x, y, z). */
  hinge: z.tuple([z.number(), z.number(), z.number()]),
  open: z.tuple([z.number(), z.number(), z.number()]),
  /** The room behind it: how deep, what its floor and its walls are painted with; `mouth`: narrower than the outline, the rim between is closed. */
  hole: z
    .object({
      deep: z.number().positive(),
      wall: z.string(),
      floor: z.string(),
      glow: z.number().min(0).max(1).default(0),
      /** A door's floor comes out over the threshold by this (counted from the cut's far end). */
      sill: z.number().min(0).default(0),
      mouth: z.array(Flat).min(3).max(32).optional(),
    })
    .optional(),
  /** The piece is hollow too, so deep under its own mouth (a lid with an arch). */
  hollow: z.number().positive().optional(),
})
export type Cut = z.infer<typeof CutSchema>

export interface Points {
  array: ArrayLike<number>
  size: number
}
export interface PieceMesh {
  index: ArrayLike<number>
  /** `position` and `normal` (three numbers a point) and any others. */
  attributes: Record<string, Points>
}
export interface Piece {
  index: number[]
  attributes: Record<string, { array: number[]; size: number }>
}

/** Points nearer to the cut than this (voxels) lie on it. */
const ON = 1e-5
/** …and an edge is one the saw left when both its ends are so near. */
const SAWN = 1e-3

/** Straight walls: the points of `outline` in order, whichever way round they were written, and which side is in. */
function wallsOf(outline: ReadonlyArray<readonly [number, number]>): Array<{ a: number; b: number; d: number }> {
  let area = 0
  outline.forEach(([x, y], i) => {
    const [u, v] = outline[(i + 1) % outline.length]!
    area += x * v - u * y
  })
  const s = Math.sign(area) || 1
  return outline.map(([x, y], i) => {
    const [u, v] = outline[(i + 1) % outline.length]!
    const long = Math.hypot(u - x, v - y) || 1
    // (inwards is positive)
    const a = (-(v - y) * s) / long
    const b = ((u - x) * s) / long
    return { a, b, d: -(a * x + b * y) }
  })
}

/** Where a surface was sawn, two points after another: at the far end (`from`), and along the outline. */
export interface Sawn {
  end: number[]
  sides: number[]
}

/** What of `mesh` is within the cut and what is left of it, each with the edges the saw left. */
export function cutPieces(
  mesh: PieceMesh,
  cut: Pick<Cut, 'outline' | 'level' | 'from' | 'to'>,
): { piece: Piece; rest: Piece; pieceSawn: Sawn; restSawn: Sawn } {
  const names = Object.keys(mesh.attributes)
  const all: Piece['attributes'] = {}
  for (const n of names) all[n] = { array: Array.from(mesh.attributes[n]!.array), size: mesh.attributes[n]!.size }
  const pos = all.position!.array
  const [across, up, along] = cut.level ? [0, 2, 1] : [0, 1, 2]
  const walls = wallsOf(cut.outline)
  // (the far end last: what is sawn there is the rim)
  const sides = [
    ...walls.map(
      ({ a, b, d }) =>
        (i: number) =>
          a * pos[i * 3 + across]! + b * pos[i * 3 + up]! + d,
    ),
    (i: number) => cut.to - pos[i * 3 + along]!,
    (i: number) => pos[i * 3 + along]! - cut.from,
  ]
  const crossings = sides.map(() => new Map<string, number>())
  const cross = (side: number, a: number, b: number): number => {
    // (the same point from both sides of an edge)
    const [lo, hi] = a < b ? [a, b] : [b, a]
    const key = `${lo},${hi}`
    let at = crossings[side]!.get(key)
    if (at === undefined) {
      const da = sides[side]!(lo)
      const k = da / (da - sides[side]!(hi))
      at = pos.length / 3
      for (const n of names) {
        const { array, size } = all[n]!
        for (let c = 0; c < size; c++) array.push(array[lo * size + c]! * (1 - k) + array[hi * size + c]! * k)
      }
      crossings[side]!.set(key, at)
    }
    return at
  }
  const taken: number[] = []
  const left: number[] = []
  const end: number[] = []
  const edge: number[] = []
  const fan = (out: number[], poly: readonly number[]) => {
    for (let k = 2; k < poly.length; k++) out.push(poly[0]!, poly[k - 1]!, poly[k]!)
  }
  for (let f = 0; f < mesh.index.length; f += 3) {
    let poly = [mesh.index[f]!, mesh.index[f + 1]!, mesh.index[f + 2]!]
    const beyond: number[][] = []
    for (let s = 0; s < sides.length && poly.length; s++) {
      const on = poly.map((i) => sides[s]!(i))
      if (on.every((d) => d >= -ON)) continue
      if (on.every((d) => d <= ON)) {
        poly = []
        break
      }
      const inside: number[] = []
      const outside: number[] = []
      for (let k = 0; k < poly.length; k++) {
        const [i, j] = [poly[k]!, poly[(k + 1) % poly.length]!]
        const [di, dj] = [on[k]!, on[(k + 1) % poly.length]!]
        if (di >= -ON) inside.push(i)
        if (di <= ON) outside.push(i)
        if ((di > ON && dj < -ON) || (di < -ON && dj > ON)) {
          const at = cross(s, i, j)
          inside.push(at)
          outside.push(at)
        }
      }
      beyond.push(outside)
      poly = inside
    }
    if (poly.length < 3) {
      left.push(mesh.index[f]!, mesh.index[f + 1]!, mesh.index[f + 2]!)
      continue
    }
    fan(taken, poly)
    for (const b of beyond) fan(left, b)
    // (its edges that lie on a cut)
    poly.forEach((i, k) => {
      const j = poly[(k + 1) % poly.length]!
      const s = sides.findIndex((side) => Math.abs(side(i)) < SAWN && Math.abs(side(j)) < SAWN)
      if (s >= 0) (s === sides.length - 1 ? end : edge).push(i, j)
    })
  }
  const pieceSawn = { end: [...end], sides: [...edge] }
  const restSawn = { end, sides: edge }
  return { piece: compact(all, taken, pieceSawn), rest: compact(all, left, restSawn), pieceSawn, restSawn }
}

/** Only the points these triangles use, renumbered (those of the sawn edges too, in place). */
function compact(all: Piece['attributes'], index: readonly number[], also: Sawn): Piece {
  const now = new Map<number, number>()
  const attributes: Piece['attributes'] = {}
  for (const n in all) attributes[n] = { array: [], size: all[n]!.size }
  const of = (i: number) => {
    let at = now.get(i)
    if (at === undefined) {
      now.set(i, (at = now.size))
      for (const n in all) {
        const { array, size } = all[n]!
        for (let c = 0; c < size; c++) attributes[n]!.array.push(array[i * size + c]!)
      }
    }
    return at
  }
  const own = index.map(of)
  for (const list of [also.end, also.sides]) list.forEach((i, k) => (list[k] = of(i)))
  return { index: own, attributes }
}

/** The point of the mouth nearest to one outside it. */
function onto(mouth: ReadonlyArray<readonly [number, number]>, x: number, y: number): [number, number] {
  let best: [number, number] = [x, y]
  let far = Infinity
  mouth.forEach(([ax, ay], i) => {
    const [bx, by] = mouth[(i + 1) % mouth.length]!
    const long = (bx - ax) ** 2 + (by - ay) ** 2 || 1
    const k = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long))
    const p: [number, number] = [ax + (bx - ax) * k, ay + (by - ay) * k]
    const d = (p[0] - x) ** 2 + (p[1] - y) ** 2
    if (d < far) {
      far = d
      best = p
    }
  })
  return best
}

/** Close the sawn edge of a lid or of what it lay on, from the rim in to the mouth of the hollow; drawn as the rim is. `up`: it looks up. */
export function closeRim(part: Piece, rim: readonly number[], mouth: ReadonlyArray<readonly [number, number]>, up: boolean): void {
  const position = part.attributes.position!
  const add = (i: number, x: number, z: number) => {
    const at = position.array.length / 3
    const y = position.array[i * 3 + 1]!
    for (const n in part.attributes) {
      const { array, size } = part.attributes[n]!
      if (n === 'position') array.push(x, y, z)
      else if (n === 'normal') array.push(0, up ? 1 : -1, 0)
      else for (let c = 0; c < size; c++) array.push(array[i * size + c]!)
    }
    return at
  }
  const p = position.array
  for (let k = 0; k < rim.length; k += 2) {
    const [i, j] = [rim[k]!, rim[k + 1]!]
    const [a, b] = [add(i, p[i * 3]!, p[i * 3 + 2]!), add(j, p[j * 3]!, p[j * 3 + 2]!)]
    const c = add(i, ...onto(mouth, p[i * 3]!, p[i * 3 + 2]!))
    const d = add(j, ...onto(mouth, p[j * 3]!, p[j * 3 + 2]!))
    // (whichever way round the surface went: it is turned to look out)
    for (const [u, v, w] of [
      [a, b, d],
      [a, d, c],
    ] as const) {
      const turn = (p[v * 3 + 2]! - p[u * 3 + 2]!) * (p[w * 3]! - p[u * 3]!) - (p[v * 3]! - p[u * 3]!) * (p[w * 3 + 2]! - p[u * 3 + 2]!)
      if (turn > 0 === up) part.index.push(u, v, w)
      else part.index.push(u, w, v)
    }
  }
}

/** Give a sheet cut out of a wall a back, `thick` behind its front, and edges between them: a door's leaf. Drawn as its front is. */
export function thicken(part: Piece, sides: readonly number[], thick: number): void {
  const count = part.attributes.position!.array.length / 3
  const add = (i: number, back: boolean, normal?: Point3) => {
    const at = part.attributes.position!.array.length / 3
    for (const n in part.attributes) {
      const { array, size } = part.attributes[n]!
      for (let c = 0; c < size; c++) {
        const v = array[i * size + c]!
        array.push(n === 'position' ? v - (back && c === 2 ? thick : 0) : n === 'normal' ? (normal ? normal[c]! : -v) : v)
      }
    }
    return at
  }
  for (let i = 0; i < count; i++) add(i, true)
  const faces = part.index.length
  for (let k = 0; k < faces; k += 3) part.index.push(part.index[k]! + count, part.index[k + 2]! + count, part.index[k + 1]! + count)
  const p = part.attributes.position!.array
  for (let k = 0; k < sides.length; k += 2) {
    const [i, j] = [sides[k]!, sides[k + 1]!]
    const [dx, dy] = [p[j * 3]! - p[i * 3]!, p[j * 3 + 1]! - p[i * 3 + 1]!]
    const long = Math.hypot(dx, dy) || 1
    // (the front goes round counterclockwise: out is to the right)
    const out: Point3 = [dy / long, -dx / long, 0]
    const [a, b, c, d] = [add(i, false, out), add(j, false, out), add(j, true, out), add(i, true, out)]
    part.index.push(a, d, c, a, c, b)
  }
}

/** A hollow seen from its mouth: walls going in from an outline, and a flat end. Its corners are darker the deeper they lie. */
export interface Hollow {
  position: number[]
  normal: number[]
  index: number[]
  /** 0 … 1: how deep in the corner is, and whether it is of the floor (else of the walls). */
  deep: number[]
  floor: boolean[]
}

/** `sill`: how far a door's floor comes out of it. `into`: which way it goes from the mouth at `at` along the axis (−1: down, or away from who looks at a door). */
export function hollow(mouth: ReadonlyArray<readonly [number, number]>, level: boolean, at: number, deep: number, into: 1 | -1, sill = 0): Hollow {
  const out: Hollow = { position: [], normal: [], index: [], deep: [], floor: [] }
  const place = (x: number, y: number, k: number): Point3 => (level ? [x, at + into * deep * k, y] : [x, y, at + into * deep * k])
  const quad = (points: Point3[], normal: Point3, depths: number[], floor: boolean) => {
    const base = out.position.length / 3
    points.forEach((p, i) => {
      out.position.push(...p)
      out.normal.push(...normal)
      out.deep.push(depths[i]!)
      out.floor.push(floor)
    })
    for (let k = 2; k < points.length; k++) {
      const [a, b, c] = [points[0]!, points[k - 1]!, points[k]!]
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const
      const out_ = n[0] * normal[0] + n[1] * normal[1] + n[2] * normal[2] >= 0
      out.index.push(base, base + (out_ ? k - 1 : k), base + (out_ ? k : k - 1))
    }
  }
  const walls = wallsOf(mouth)
  mouth.forEach(([x, y], i) => {
    const [u, v] = mouth[(i + 1) % mouth.length]!
    const { a, b } = walls[i]!
    // (a door's threshold is its floor)
    const floor = !level && b > 0.9
    const front = floor ? -sill / deep : 0
    quad([place(x, y, front), place(u, v, front), place(u, v, 1), place(x, y, 1)], level ? [a, 0, b] : [a, b, 0], [0, 0, 1, 1], floor)
  })
  quad(
    mouth.map(([x, y]) => place(x, y, 1)),
    level ? [0, -into, 0] : [0, 0, -into],
    mouth.map(() => 1),
    level,
  )
  return out
}

/** The sides of a door's opening from where the wall was sawn (`sides`, points of `wall`) back to where the hollow begins, for those edges that lie on its mouth. */
export function reveal(h: Hollow, wall: Piece, sides: readonly number[], mouth: ReadonlyArray<readonly [number, number]>, from: number): void {
  const p = wall.attributes.position!.array
  for (let k = 0; k < sides.length; k += 2) {
    const [i, j] = [sides[k]! * 3, sides[k + 1]! * 3]
    const [x, y] = [(p[i]! + p[j]!) / 2, (p[i + 1]! + p[j + 1]!) / 2]
    const [mx, my] = onto(mouth, x, y)
    if (Math.hypot(mx - x, my - y) > SAWN * 5) continue
    const [dx, dy] = [p[j]! - p[i]!, p[j + 1]! - p[i + 1]!]
    const long = Math.hypot(dx, dy) || 1
    const base = h.position.length / 3
    h.position.push(p[i]!, p[i + 1]!, p[i + 2]!, p[j]!, p[j + 1]!, p[j + 2]!, p[j]!, p[j + 1]!, from, p[i]!, p[i + 1]!, from)
    for (let c = 0; c < 4; c++) {
      // (the piece went round counterclockwise: into the opening is to the left)
      h.normal.push(-dy / long, dx / long, 0)
      h.deep.push(0)
      h.floor.push(true)
    }
    h.index.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
}
