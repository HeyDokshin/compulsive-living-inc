/** How each shape of a made thing is built (see made.ts, which says what their fields mean). */
import { HARD_SURFACES } from '../render/hardSurfaces'
import { buildSheet } from './canvas'
import type { Making, Over, ShapeOf, Single } from './made'
import { leafSheet } from './sheet'
import { add, curved, dot, filled, frameAlong, frameAt, length, rounded, unit, within, type LinePoint, type P2, type P3, type Solid } from './solid'

const RAD = Math.PI / 180
/** Under this fineness edges are left sharp and what is smaller than `TINY` across (voxels) is left out: a copy seen from far away. */
const COARSE = 0.75
const TINY = 0.35
/** An edge rounded this wide (voxels) is given a corner in its middle, and wears there; a narrower one only shades round. */
const SEEN_ROUND = 0.15

const smooth = (from: number, to: number, x: number) => {
  const t = from === to ? Number(x >= to) : Math.min(1, Math.max(0, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}
/** The second colour of a corner this share of the way along and so far round (radians). */
function overAt(over: Over | undefined, color: Making['color'], along: number, round = 0): readonly [number, number] | undefined {
  if (!over) return undefined
  const cheek = over.side === undefined ? 1 : smooth(0.1, 0.95, 0.5 + 0.5 * Math.cos(round - over.side * RAD))
  return [color(over.key), smooth(over.from, over.to, along) * cheek]
}

/** Sides a shape names itself: fewer in a copy seen from far away. */
const named = (sides: number | undefined, fine: number) => sides && (fine < COARSE ? Math.max(Math.min(4, sides), Math.round(sides * 0.6)) : sides)
/** The sides of something round, by its radius (voxels). */
const sidesFor = (r: number, fine: number) => Math.max(5, Math.min(28, Math.round((5 + 6 * Math.sqrt(r)) * fine)))

/** The edge a board of this thickness is given: enough to catch the light. */
const edgeFor = (thick: number) => Math.min(0.32, thick * 0.24)

function board(s: ShapeOf<'board'>, solid: Solid, { fine, chance }: Making): void {
  const long = length(add(s.to, s.from, -1))
  const some = (n: number, by: number) => (chance(n) - 0.5) * 2 * by * s.uneven
  solid.frame = within(solid.frame, frameAlong(s.from, add(s.to, s.from, -1), s.roll))
  solid.tone *= 1 + some(0, 0.06)
  const bent = length(s.bend) > 0
  const across: P3 = bent ? inFrame(s, s.bend) : [0, 0, 0]
  const sharp = fine < COARSE
  const e = sharp ? 0 : Math.min(s.edge ?? edgeFor(Math.min(...s.size)), long * 0.3, Math.min(...s.size, ...(s.end ?? s.size)) * 0.48)
  const [w0, t0] = s.size
  const [w1, t1] = s.end ?? s.size
  // (neither end is quite as wide as it was meant, nor quite in its place)
  const ends = [0, 1].map((k) => ({
    w: (k ? w1 : w0) * (1 + some(1 + k, 0.022)),
    t: (k ? t1 : t0) * (1 + some(3 + k, 0.022)),
    z: some(5 + k, 0.03),
    turn: some(7 + k, 0.006),
  }))
  const steps = bent ? Math.max(2, Math.round(7 * fine)) : 1
  const section = (x: number, inset: number) => {
    const u = Math.min(1, Math.max(0, x / long))
    const [a, b] = [ends[0]!, ends[1]!]
    const w = (a.w + (b.w - a.w) * u) / 2 - inset
    const t = (a.t + (b.t - a.t) * u) / 2 - inset
    const turn = a.turn + (b.turn - a.turn) * u
    const bow = 4 * u * (1 - u)
    const mid: P3 = [x + across[0] * bow, across[1] * bow, a.z + (b.z - a.z) * u + across[2] * bow]
    return (y: number, z: number): P3 => add(mid, [0, y * t - z * w * turn, z * w + y * t * turn])
  }
  /** Eight corners round it at x: two to an edge, one for each face that meets there. */
  const ring = (x: number) => {
    const at = section(x, 0)
    const [w, t] = [(w0 + w1) / 4, (t0 + t1) / 4]
    const cut = [1 - e / Math.max(t, 1e-3), 1 - e / Math.max(w, 1e-3)] as const
    const out: number[] = []
    for (const [y, z, face] of [
      [1, -cut[1], 0],
      [1, cut[1], 0],
      [cut[0], 1, 1],
      [-cut[0], 1, 1],
      [-1, cut[1], 2],
      [-1, -cut[1], 2],
      [-cut[0], -1, 3],
      [cut[0], -1, 3],
    ] as const) {
      const n: P3 = face === 0 ? [0, 1, 0] : face === 1 ? [0, 0, 1] : face === 2 ? [0, -1, 0] : [0, 0, -1]
      const slope = bent ? unit([-(4 * (1 - (2 * x) / long) * (across[1] * n[1] + across[2] * n[2])) / long, n[1], n[2]]) : n
      out.push(solid.corner(at(y, z), slope, { own: [x, y * t, z * w], side: n }))
    }
    return out
  }
  const rings = Array.from({ length: steps + 1 }, (_, i) => ring(e + ((long - 2 * e) * i) / steps))
  for (let i = 0; i < steps; i++) solid.strip(rings[i]!, rings[i + 1]!, true)
  for (const [x, face, side] of [
    [0, -1, rings[0]!],
    [long, 1, rings[steps]!],
  ] as const) {
    const at = section(x, e)
    const cap = (
      [
        [1, -1],
        [1, 1],
        [-1, 1],
        [-1, -1],
      ] as const
    ).map(([y, z]) => solid.corner(at(y, z), [face, 0, 0], { own: [x, (y * (t0 + t1)) / 4, (z * (w0 + w1)) / 4], side: [face, 0, 0] }))
    solid.quad(cap[0]!, cap[1]!, cap[2]!, cap[3]!)
    if (e <= 0) continue
    for (let k = 0; k < 4; k++) {
      solid.quad(cap[k]!, cap[(k + 1) % 4]!, side[k * 2 + 1]!, side[k * 2]!)
      solid.tri(cap[(k + 1) % 4]!, side[k * 2 + 1]!, side[(k * 2 + 2) % 8]!)
    }
  }
}
/** A direction of the thing's in the board's own. */
function inFrame(s: ShapeOf<'board'>, v: P3): P3 {
  const f = frameAlong([0, 0, 0], add(s.to, s.from, -1), s.roll)
  return [dot(v, f.x), dot(v, f.y), dot(v, f.z)]
}

/** Surfaces drawn on what is round as if it were unrolled: their threads and strokes run round it. */
const UNROLLED = new Set<number>(
  (['plain', 'paint', 'painted', 'cloth', 'linen', 'metal', 'leather', 'wicker', 'enamel'] as const).map((k) => HARD_SURFACES[k]),
)

function lathe(s: ShapeOf<'turned'>, solid: Solid, { fine, color }: Making): void {
  const widest = Math.max(...s.profile.map((p) => p[0]))
  if (fine < COARSE && widest * 2 < TINY) return
  const line = s.smooth ? curved<P2>(s.profile, Math.max(1, Math.round(3 * fine))).map((p): P2 => [Math.max(0, p[0]), p[1]]) : [...s.profile]
  if (line[0]![0] > 1e-3) line.unshift([0, line[0]![1]])
  if (line.at(-1)![0] > 1e-3) line.push([0, line.at(-1)![1]])
  const points = rounded(line, fine < COARSE ? 0 : s.edge, false, s.edge >= SEEN_ROUND && widest > 0.8)
  const sides =
    (s.flat ? s.sides : named(s.sides, fine)) ?? Math.max(s.ribs ? s.ribs.count * (fine < COARSE ? 1 : 3) : 0, sidesFor(widest * Math.max(...s.oval), fine))
  solid.frame = within(solid.frame, frameAlong(s.at, s.along))
  const flatRolled = UNROLLED.has(solid.kind)
  // (a basket's withies go round it, not up)
  const round = solid.kind === HARD_SURFACES.wicker
  const onSheet = ([x, y, z]: P3): P3 => (round ? [y, x, z] : [x, y, z])
  // (threads meet where the sheet closes round it)
  const girth = Math.max(2, Math.round(2 * Math.PI * widest))
  const step = (2 * Math.PI) / sides
  const rib = (a: number) => (s.ribs ? 1 - s.ribs.depth * (1 - Math.abs(Math.sin((a * s.ribs.count) / 2)) ** 0.7) : 1)
  // how far along its line each point is (a hollow at its top is further than the rim of that)
  const way = [0]
  for (let i = 1; i < points.length; i++) way.push(way[i - 1]! + Math.hypot(points[i]!.at[0] - points[i - 1]!.at[0], points[i]!.at[1] - points[i - 1]!.at[1]))
  const ring = ({ at: [r, x], normal: [nr, nx], edge }: LinePoint, i: number): number[] => {
    const out: number[] = []
    const share = way[i]! / (way.at(-1)! || 1)
    const put = (a: number, facing: number) => {
      const [c, d] = [Math.cos(a), Math.sin(a)]
      const wide = r * rib(a)
      const [fc, fd] = [Math.cos(facing), Math.sin(facing)]
      let m = unit([nx, (nr * fc) / s.oval[1], (nr * fd) / s.oval[0]])
      if (s.ribs && nr) {
        const slope = (rib(a + 0.02) - rib(a - 0.02)) / 0.04 / rib(a)
        m = unit([nx, nr * (c + slope * d), nr * (d - slope * c)])
      }
      out.push(
        solid.corner([x, c * wide * s.oval[1], d * wide * s.oval[0]], m, {
          own: flatRolled ? onSheet([x, (a / (2 * Math.PI)) * girth, r]) : [x, c * wide, d * wide],
          side: flatRolled ? onSheet([nx, 0, nr]) : [nx, nr * c, nr * d],
          edge,
          over: overAt(s.over, color, share, a),
        }),
      )
    }
    for (let i = 0; i <= sides; i++) {
      if (!s.flat) put(i * step, i * step)
      else if (i < sides) {
        put(i * step, (i + 0.5) * step)
        put((i + 1) * step, (i + 0.5) * step)
      }
    }
    return out
  }
  let before = ring(points[0]!, 0)
  for (let i = 1; i < points.length; i++) {
    const next = ring(points[i]!, i)
    if (s.flat) for (let k = 0; k < sides; k++) solid.quad(before[k * 2]!, before[k * 2 + 1]!, next[k * 2 + 1]!, next[k * 2]!)
    else solid.strip(before, next)
    before = next
  }
}

function tube(s: ShapeOf<'tube'>, solid: Solid, { fine, color }: Making): void {
  const radii = typeof s.r === 'number' ? [s.r, s.r] : s.r
  const thickest = Math.max(...radii)
  if (fine < COARSE && thickest * 2 < TINY * 0.6) return
  const n = s.path.length
  const radiusAt = (i: number) => {
    const t = (i / Math.max(1, s.closed ? n : n - 1)) * (radii.length - 1)
    const k = Math.min(radii.length - 2, Math.floor(t))
    return radii[k]! + (radii[k + 1]! - radii[k]!) * (t - k)
  }
  const points = curved<readonly [number, number, number, number]>(
    s.path.map((p, i) => [p[0], p[1], p[2], radiusAt(i)] as const),
    s.smooth ? Math.max(2, Math.round((n > 8 ? 2 : 4) * fine)) : 1,
    s.closed,
  )
  const sides = named(s.sides, fine) ?? Math.max(4, Math.min(12, Math.round((5 + 5 * Math.sqrt(thickest)) * fine)))
  const at = (i: number): P3 => {
    const p = points[(i + points.length) % points.length]!
    return [p[0], p[1], p[2]]
  }
  const last = points.length - 1
  const wayAt = (i: number) => unit(add(at(s.closed ? i + 1 : Math.min(last, i + 1)), at(s.closed ? i - 1 : Math.max(0, i - 1)), -1))
  const flatRolled = UNROLLED.has(solid.kind)
  let up = frameAlong([0, 0, 0], wayAt(0)).y
  let along = 0
  const ring = (p: P3, way: P3, r: number, lean: number, share: number): number[] => {
    // the same side up from ring to ring: nothing twists
    up = unit(add(up, way, -dot(up, way)))
    const z: P3 = [way[1] * up[2] - way[2] * up[1], way[2] * up[0] - way[0] * up[2], way[0] * up[1] - way[1] * up[0]]
    return Array.from({ length: sides + 1 }, (_, i) => {
      const a = (i / sides) * 2 * Math.PI
      const [c, d] = [Math.cos(a), Math.sin(a)]
      const m = add([up[0] * c, up[1] * c, up[2] * c], z, d)
      return solid.corner(add(p, m, r), unit(add(m, way, lean)), {
        own: flatRolled ? [along, (i / sides) * Math.max(1, Math.round(2 * Math.PI * thickest)), r] : [along, c * r, d * r],
        side: flatRolled ? [0, 0, 1] : [0, c, d],
        edge: 0,
        over: overAt(s.over, color, share, a),
      })
    })
  }
  const rings = points.map((p, i) => {
    if (i > 0) along += length(add(at(i), at(i - 1), -1))
    return ring(at(i), wayAt(i), p[3], 0, i / last)
  })
  for (let i = 0; i < last; i++) solid.strip(rings[i]!, rings[i + 1]!)
  if (s.closed) {
    // (carried round, its side up need not be where it began: the last piece takes up the difference)
    const first = ring(at(0), wayAt(0), points[0]![3], 0, 0)
    const p0 = solid.data.position
    const from = (i: number): P3 => [p0[i * 3]!, p0[i * 3 + 1]!, p0[i * 3 + 2]!]
    let turn = 0
    let near = Infinity
    for (let k = 0; k < sides; k++) {
      const d = length(add(from(rings[0]![k]!), from(first[0]!), -1))
      if (d < near) [near, turn] = [d, k]
    }
    const start = Array.from({ length: sides + 1 }, (_, i) => rings[0]![(i + turn) % sides]!)
    solid.strip(rings[last]!, start)
    return
  }
  for (const [i, face] of [
    [0, -1],
    [last, 1],
  ] as const) {
    const way = wayAt(i)
    const r = points[i]![3]
    const near = ring(add(at(i), way, face * r * 0.42), way, r * 0.62, face * 1.1, i / last)
    solid.strip(rings[i]!, near)
    const tip = solid.corner(add(at(i), way, face * r * 0.6), [way[0] * face, way[1] * face, way[2] * face], {
      own: [along, 0, 0],
      side: [face, 0, 0],
      edge: 0,
      over: overAt(s.over && { ...s.over, side: undefined }, color, i / last),
    })
    for (let k = 0; k < sides; k++) solid.tri(tip, near[k]!, near[k + 1]!)
  }
}

/** Points round a rectangle with round corners (counterclockwise from above), and the way out at each. */
function roundRect(w: number, d: number, corner: number, steps: number): Array<{ at: P2; out: P2 }> {
  const r = Math.min(corner, w / 2, d / 2)
  const out: Array<{ at: P2; out: P2 }> = []
  for (const [x, z, from] of [
    [w / 2 - r, d / 2 - r, 0],
    [-w / 2 + r, d / 2 - r, 90],
    [-w / 2 + r, -d / 2 + r, 180],
    [w / 2 - r, -d / 2 + r, 270],
  ] as const) {
    for (let i = 0; i <= steps; i++) {
      const a = (from + (90 * i) / steps) * RAD
      out.push({ at: [x + Math.cos(a) * r, z + Math.sin(a) * r], out: [Math.cos(a), Math.sin(a)] })
    }
    // one more on the way to the next corner: the swell of the top is seen there
    const next = from === 0 ? ([0, d / 2] as const) : from === 90 ? ([-w / 2, 0] as const) : from === 180 ? ([0, -d / 2] as const) : ([w / 2, 0] as const)
    out.push({ at: [next[0], next[1]], out: [Math.sign(next[0]), Math.sign(next[1])] })
  }
  return out
}

function cushion(s: ShapeOf<'cushion'>, solid: Solid, { fine, paint }: Making): void {
  const [w, h, d] = s.size
  const frame = within(solid.frame, frameAt(s.at, s.turn))
  solid.frame = frame
  const outline = roundRect(w, d, s.corner, Math.max(1, Math.round(3 * fine)))
  const half = Math.min(w, d) / 2
  const swell = h * s.puff
  const wall = h - swell
  const soft = Math.min(wall * 0.3, 0.6)
  /** How high the top is, this share of the way in from the edge. */
  const top = (t: number) => wall + swell * Math.sin((Math.PI / 2) * Math.min(1, t * 1.15)) ** 0.75 * (1 - s.dent * Math.max(0, t - 0.35) * 1.5)
  // how far in from the edge, how high, whether a seam runs there
  const line: Array<[number, number, number]> = [
    [half * 0.5, 0, 0],
    [soft * 0.8, 0, 0],
    [0, soft, 1],
    [-wall * 0.06, wall * 0.5, 0],
    [0, wall - soft * 0.2, 1],
    ...[0.12, 0.3, 0.52, 0.76].filter((_, i) => fine >= COARSE || i % 2 === 1).map((t): [number, number, number] => [half * t, top(t), 0]),
  ]
  const ring = (i: number) => {
    const [inset, y, seam] = line[i]!
    const a = line[Math.max(0, i - 1)]!
    const b = line[Math.min(line.length - 1, i + 1)]!
    // which way the skin faces: out by how it climbs, up by how it goes in
    const n = unit([b[1] - a[1], b[0] - a[0], 0])
    return outline.map(({ at, out }) => {
      const k = 1 - Math.max(0, inset) / half
      const [x, z] = inset < 0 ? [at[0] - out[0] * inset, at[1] - out[1] * inset] : [at[0] * mixTo(k, w, half), at[1] * mixTo(k, d, half)]
      const m: P3 = [out[0] * n[0], n[1], out[1] * n[0]]
      return solid.corner([x, y, z], m, { own: [x, y + z * 0.001, z], side: m, seam, edge: 0 })
    })
  }
  const rings = line.map((_, i) => ring(i))
  for (let i = 0; i + 1 < rings.length; i++) solid.strip(rings[i]!, rings[i + 1]!, true)
  for (const [at, y, n] of [
    [rings[0]!, 0, -1],
    [rings.at(-1)!, top(1), 1],
  ] as const) {
    const middle = solid.corner([0, y, 0], [0, n, 0], { own: [0, y, 0], side: [0, n, 0], edge: 0 })
    at.forEach((_, i) => solid.tri(middle, at[i]!, at[(i + 1) % at.length]!))
  }
  if (!s.piping || fine < COARSE) return
  for (const y of [soft * 0.9, wall - soft * 0.1]) {
    const cord = paint(s.piping)
    cord.frame = frame
    const path = outline.map(({ at, out }): P3 => [at[0] + out[0] * 0.05, y, at[1] + out[1] * 0.05])
    tube({ is: 'tube', key: s.piping, tone: 1, path: path as Array<[number, number, number]>, r: 0.2, smooth: false, closed: true, sides: 5 }, cord, {
      fine,
      paint,
    } as Making)
  }
}
/** A side this long drawn in so that all of them come in by as much, whatever their length. */
const mixTo = (k: number, side: number, half: number) => 1 - ((1 - k) * half) / (side / 2)

function sheet(s: ShapeOf<'sheet'>, solid: Solid, { fine, paint, face }: Making): void {
  let held = s.strips[0]!
  const rect = s.face ? face(s.face) : null
  buildSheet(
    { ...s, rows: Math.max(1, Math.round(s.rows * Math.min(1, fine * 1.2))) },
    (p, n, key, seam, own, side, share) => {
      if (key !== held) paint((held = key))
      return solid.corner(p, n, { own, side, seam, edge: 0, face: rect && share ? [rect[0] + share[0] * rect[2], rect[1] + share[1] * rect[3], 1] : undefined })
    },
    (a, b, c) => solid.tri(a, b, c),
    fine < COARSE,
  )
}

function leaf(s: ShapeOf<'leaf'>, solid: Solid, { fine, color }: Making): void {
  const spec = {
    x: s.at[0],
    y: s.at[1],
    z: s.at[2],
    yaw: s.yaw * RAD,
    rise: s.rise * RAD,
    curl: s.curl * RAD,
    length: s.length,
    width: s.width,
    cup: s.cup,
    outline: s.outline,
    rows: Math.max(2, Math.round(5 * fine)),
    cols: fine < COARSE ? 1 : 2,
  }
  for (const side of [1, -1])
    leafSheet(
      spec,
      (u, v, x, y, z, nx, ny, nz) =>
        solid.corner(add([x, y, z], [nx, ny, nz], side * 0.03), [nx * side, ny * side, nz * side], {
          own: [u * s.length, v * s.width * 0.5, 0],
          side: [0, 0, side],
          edge: 0,
          over: overAt(s.over, color, u),
        }),
      (a, b, c) => solid.tri(a, b, c),
    )
}

/** The outline of a panel, counterclockwise. */
function outlineOf(s: ShapeOf<'panel'>, fine: number): P2[] {
  if (s.outline) return s.smooth ? curved<P2>(s.outline, Math.max(2, Math.round(4 * fine)), true) : s.outline
  const [w, h] = s.size ?? [8, 8]
  const r = typeof s.round === 'number' ? [s.round, s.round, s.round, s.round] : s.round
  const out: P2[] = []
  for (const [i, x, y, sx, sy, from] of [
    [0, -w / 2, 0, 1, 1, 180],
    [1, w / 2, 0, -1, 1, 270],
    [2, w / 2, h, -1, -1, 0],
    [3, -w / 2, h, 1, -1, 90],
  ] as const) {
    const c = Math.min(r[i]!, w / 2, h / 2 + (r[(i + 1) % 4] && r[(i + 3) % 4] ? 0 : h / 2))
    if (c < 0.05) {
      out.push([x, y])
      continue
    }
    const steps = Math.max(2, Math.round((3 + Math.sqrt(c) * 2) * fine))
    for (let k = 0; k <= steps; k++) {
      const a = (from + (90 * k) / steps) * RAD
      out.push([x + sx * c + Math.cos(a) * c, y + sy * c + Math.sin(a) * c])
    }
  }
  return out
}

function panel(s: ShapeOf<'panel'>, solid: Solid, { fine, face, chance }: Making): void {
  solid.frame = within(solid.frame, frameAt(s.at, s.turn))
  solid.tone *= 1 + (chance(0) - 0.5) * 0.06
  const sharp = fine < COARSE
  const e = sharp ? 0 : (s.edge ?? edgeFor(s.thick))
  const raw = outlineOf(s, fine)
  const line = rounded(raw, e, true, false)
  const box = [0, 1].map((k) => [Math.min(...raw.map((p) => p[k]!)), Math.max(...raw.map((p) => p[k]!))] as const)
  const rect = s.face ? face(s.face) : null
  const pictureAt = (x: number, y: number, shown: number): P3 | undefined => {
    if (!rect) return undefined
    const [bx, by] = [box[0]!, box[1]!]
    const u = (x - bx[0] - s.margin) / (bx[1] - bx[0] - 2 * s.margin)
    const v = (y - by[0] - s.margin) / (by[1] - by[0] - 2 * s.margin)
    return [rect[0] + u * rect[2], rect[1] + (1 - v) * rect[3], shown]
  }
  const own = (x: number, y: number, z: number): P3 => (s.grain === 'x' ? [x, y, z] : [y, x, z])
  const half = s.thick / 2
  // (along a curved outline the way it faces tells no edge from the wall: there the edge has a corner of its own)
  const curvy = line.length > 8
  const middle = curvy && e >= SEEN_ROUND
  const ring = (z: number, inset: number, face: number, shown: number, edge = 0) => {
    const out = Math.sqrt(1 - face * face)
    return line.map(({ at, normal }) => {
      const x = at[0] - normal[0] * inset
      const y = at[1] - normal[1] * inset
      const m: P3 = [normal[0] * out, normal[1] * out, face]
      return solid.corner([x, y, z], m, { own: own(x, y, z), side: own(...m), face: pictureAt(x, y, shown), edge: curvy ? edge : undefined })
    })
  }
  const front = ring(half, e, 1, 1)
  const back = ring(-half, e, -1, 0)
  const a = ring(half - e, 0, 0, 0)
  const b = ring(-half + e, 0, 0, 0)
  solid.strip(b, a, true)
  if (e > 0) {
    for (const [wall, flat, side] of [
      [a, front, 1],
      [b, back, -1],
    ] as const) {
      const bend = middle ? ring(side * (half - e * 0.29), e * 0.29, side * Math.SQRT1_2, 0, 1) : null
      if (bend) solid.strip(wall, bend, true)
      solid.strip(bend ?? wall, flat, true)
    }
  }
  for (const [i, j, k] of filled(line.map(({ at, normal }): P2 => [at[0] - normal[0] * e, at[1] - normal[1] * e]))) {
    solid.tri(front[i]!, front[j]!, front[k]!)
    solid.tri(back[i]!, back[j]!, back[k]!)
  }
}

export const SHAPES: { [K in Single['is']]: (s: ShapeOf<K>, solid: Solid, make: Making) => void } = {
  board,
  turned: lathe,
  tube,
  cushion,
  sheet,
  leaf,
  panel,
}
