// A hollow in the front of a head filled level with the skin round it (for shut_mouth.mjs).

import { PARTS, places } from './seams.mjs'

/**
 * A mouth modelled open is closed: the skin laid level, what is left of its inside taken away, the tears at its corners
 * closed. A groove (`mark.deep`) has no inside: there no triangle goes and none comes.
 * @param {import('./seams.mjs').Skin} skin changed in place
 * @param {import('./texels.mjs').Mark & { deep?: number }} mark
 * @param {{ by?: import('./seams.mjs').Skin, lip?: boolean }} how `by`: as in `smoothOver`; `lip`: what a lip hides goes first
 */
export function shutMouth(skin, mark, { by, lip = false } = {}) {
  const hidden = lip ? dropHidden(skin, mark) : 0
  const laid = smoothOver(skin, mark, by)
  const [gone, added] = mark.deep === undefined ? [dropBacks(skin, mark), closeHoles(skin, mark)] : [0, 0]
  return { hidden, laid, gone, added }
}

/** How far out of the ellipse (its radii) the skin that tells the form begins and ends. */
const RIM = [1.05, 1.7]
/** Corners this far under the skin round the ellipse (the file's units) belong to its hollow, if `deep` does not say; further ones are the back of the head. */
const DEEP = 0.12
/** The skin goes over into the filling between here and the edge of the ellipse. */
const EDGE = 0.8

/**
 * Lay the corners inside `mark` on the form that goes on from the skin round it: a curved sheet, z over x and y.
 * @param {import('./seams.mjs').Skin} skin changed in place
 * @param {import('./texels.mjs').Mark & { deep?: number }} mark
 * @param {import('./seams.mjs').Skin} by whose skin tells the form: a light copy lies as the full one does
 * @returns {number} how many corners were laid
 */
export function smoothOver(skin, mark, by = skin) {
  const { position, normal } = skin
  const { deep = DEEP } = mark
  const at = (/** @type {number} */ i, of = by) => {
    const [x, y, z] = [of.position[i * 3] ?? 0, of.position[i * 3 + 1] ?? 0, of.position[i * 3 + 2] ?? 0]
    const [u, v] = [(x - mark.x) / mark.rx, (y - mark.y) / mark.ry]
    return { u, v, z, r: Math.hypot(u, v) }
  }
  /** @type {{ row: number[], z: number }[]} */
  const rim = []
  for (let i = 0; i < by.position.length / 3; i++) {
    const { u, v, z, r } = at(i)
    if (z > 0 && (by.normal[i * 3 + 2] ?? 0) > 0.3 && r > /** @type {number} */ (RIM[0]) && r < /** @type {number} */ (RIM[1]))
      rim.push({ row: terms(u, v), z })
  }
  if (rim.length < 12) throw new Error('hollow: too little skin round it')
  const c = /** @type {[number, number, number, number, number, number]} */ (fit(rim))
  let laid = 0
  for (let i = 0; i < position.length / 3; i++) {
    const { u, v, z, r } = at(i, skin)
    const level = terms(u, v).reduce((s, t, k) => s + t * /** @type {number} */ (c[k]), 0)
    if (r >= 1 || z < level - deep) continue
    const share = Math.min(1, (1 - r) / (1 - EDGE))
    position[i * 3 + 2] = z + (level - z) * share
    const slope = [-(c[1] + 2 * c[3] * u + c[4] * v) / mark.rx, -(c[2] + c[4] * u + 2 * c[5] * v) / mark.ry, 1]
    const long = Math.hypot(...slope)
    const n = slope.map((s, k) => (s / long) * share + (normal[i * 3 + k] ?? 0) * (1 - share))
    const all = Math.hypot(...n) || 1
    n.forEach((s, k) => (normal[i * 3 + k] = s / all))
    laid++
  }
  return laid
}

/**
 * Take away what faces back in the front of `mark`: the inside of a mouth laid level with the lips shows through them as
 * dark slivers.
 * @param {import('./seams.mjs').Skin} skin its triangles are changed
 * @param {import('./texels.mjs').Mark} mark
 * @returns {number} how many triangles went
 */
export function dropBacks(skin, mark) {
  const { position, index } = skin
  /** @type {number[]} */
  const left = []
  for (let t = 0; t < index.length; t += 3) {
    const corners = /** @type {[number, number, number]} */ (index.slice(t, t + 3))
    const [a, b, c] = /** @type {[number[], number[], number[]]} */ (corners.map((i) => position.slice(i * 3, i * 3 + 3)))
    const at = (/** @type {number} */ k) => ((a[k] ?? 0) + (b[k] ?? 0) + (c[k] ?? 0)) / 3
    const inside = at(2) > 0 && Math.hypot((at(0) - mark.x) / mark.rx, (at(1) - mark.y) / mark.ry) < 1
    const [ax = 0, ay = 0] = a
    const front = ((b[0] ?? 0) - ax) * ((c[1] ?? 0) - ay) - ((c[0] ?? 0) - ax) * ((b[1] ?? 0) - ay) > 0
    if (!inside || front) left.push(...corners)
  }
  const gone = (index.length - left.length) / 3
  skin.index = left
  return gone
}

/** A triangle so far behind another (the file's units) is hidden by it. */
const BEHIND = 0.002

/**
 * Take away what others hide in the front of `mark`: where a lip hangs over the chin, both laid on one form would show
 * through each other in shreds.
 * @param {import('./seams.mjs').Skin} skin its triangles are changed
 * @param {import('./texels.mjs').Mark & { deep?: number }} mark
 * @returns {number} how many triangles went
 */
export function dropHidden(skin, mark) {
  const { position, index } = skin
  const { deep = DEEP } = mark
  const near = []
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = /** @type {[number[], number[], number[]]} */ (index.slice(t, t + 3).map((i) => position.slice(i * 3, i * 3 + 3)))
    const [x = 0, y = 0, z = 0] = [0, 1, 2].map((k) => (Number(a[k]) + Number(b[k]) + Number(c[k])) / 3)
    if (z > 0 && Math.hypot((x - mark.x) / mark.rx, (y - mark.y) / mark.ry) < /** @type {number} */ (RIM[1])) near.push({ t, x, y, z, corners: [a, b, c] })
  }
  /** How far in front of a place a triangle is; nothing, if it is not over it. @param {number[][]} corners @param {number} x @param {number} y @param {number} z */
  const before = ([a = [], b = [], c = []], x, y, z) => {
    const side = (/** @type {number[]} */ p, /** @type {number[]} */ q) =>
      (Number(q[0]) - Number(p[0])) * (y - Number(p[1])) - (Number(q[1]) - Number(p[1])) * (x - Number(p[0]))
    const [u, v, w] = [side(b, c), side(c, a), side(a, b)]
    return u > 0 && v > 0 && w > 0 ? (u * Number(a[2]) + v * Number(b[2]) + w * Number(c[2])) / (u + v + w) - z : 0
  }
  const gone = new Set()
  for (const { t, x, y, z } of near) {
    if (Math.hypot((x - mark.x) / mark.rx, (y - mark.y) / mark.ry) >= 1) continue
    const most = Math.max(...near.map(({ corners }) => before(corners, x, y, z)))
    if (most > BEHIND && most < deep) gone.add(t)
  }
  skin.index = index.filter((_, i) => !gone.has(i - (i % 3)))
  return gone.size
}

/** Holes with more corners than this are no tears. */
const TEAR = 6

/**
 * Close the tears in the front of a face at `mark` (up to `RIM` of it): in one fan, of the colour of one of the corners.
 * @param {import('./seams.mjs').Skin} skin its triangles are changed
 * @param {import('./texels.mjs').Mark} mark
 * @returns {number} how many triangles were added
 */
export function closeHoles(skin, mark) {
  const { position, index } = skin
  const place = places(position)
  const near = (/** @type {number} */ i) =>
    (position[i * 3 + 2] ?? 0) > 0 &&
    Math.hypot(((position[i * 3] ?? 0) - mark.x) / mark.rx, ((position[i * 3 + 1] ?? 0) - mark.y) / mark.ry) < /** @type {number} */ (RIM[1])
  /** Sides of triangles here, from place to place, and the corner each starts from. @type {Map<string, number>} */
  const sides = new Map()
  for (let t = 0; t < index.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = /** @type {[number, number]} */ ([index[t + k], index[t + ((k + 1) % 3)]])
      if (near(a) && near(b)) sides.set(`${place[a]} ${place[b]}`, a)
    }
  /** Along a hole its sides are run the other way. @type {Map<string, { to: string, corner: number }>} */
  const round = new Map()
  for (const side of sides.keys()) {
    const [a, b] = /** @type {[string, string]} */ (side.split(' '))
    if (!sides.has(`${b} ${a}`)) round.set(b, { to: a, corner: /** @type {number} */ (index.find((i) => String(place[i]) === b)) })
  }
  const count = index.length
  for (const start of [...round.keys()]) {
    const loop = []
    let at = start
    for (let step = round.get(at); step && loop.length <= TEAR; step = round.get(at)) {
      loop.push(step.corner)
      at = step.to
      if (at === start) break
    }
    // (of a tear with a scrap from inside on it two sides are open: the third is a side of the scrap)
    if (at !== start && loop.length === 2 && sides.has(`${start} ${at}`)) loop.push(/** @type {number} */ (index.find((i) => String(place[i]) === at)))
    else if (at !== start || loop.length < 3 || loop.length > TEAR) continue
    for (const i of loop) round.delete(String(place[i]))
    for (let k = 1; k + 1 < loop.length; k++)
      for (const i of /** @type {number[]} */ ([loop[0], loop[k], loop[k + 1]])) index.push(copy(skin, i, /** @type {number} */ (loop[0])))
  }
  return (index.length - count) / 3
}

/**
 * A corner like `i`, but with the place in the picture that `of` has.
 * @param {import('./seams.mjs').Skin} skin @param {number} i @param {number} of
 */
function copy(skin, i, of) {
  const next = skin.position.length / 3
  for (const [part, size] of PARTS) for (let k = 0; k < size; k++) skin[part].push(/** @type {number} */ (skin[part][(part === 'uv' ? of : i) * size + k]))
  return next
}

/** @param {number} u @param {number} v */
const terms = (u, v) => [1, u, v, u * u, u * v, v * v]

/** Least squares: the sheet nearest to all of these. @param {{ row: number[], z: number }[]} points */
function fit(points) {
  const n = 6
  const m = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) =>
      points.reduce((s, p) => s + /** @type {number} */ (p.row[i]) * (j < n ? /** @type {number} */ (p.row[j]) : p.z), 0),
    ),
  )
  const cell = (/** @type {number} */ i, /** @type {number} */ j) => /** @type {number} */ (m[i]?.[j])
  for (let i = 0; i < n; i++) {
    let best = i
    for (let k = i + 1; k < n; k++) if (Math.abs(cell(k, i)) > Math.abs(cell(best, i))) best = k
    ;[m[i], m[best]] = [/** @type {number[]} */ (m[best]), /** @type {number[]} */ (m[i])]
    for (let k = 0; k < n; k++) {
      if (k === i) continue
      const by = cell(k, i) / cell(i, i)
      m[k] = /** @type {number[]} */ (m[k]).map((x, j) => x - by * cell(i, j))
    }
  }
  return m.map((_, i) => cell(i, n) / cell(i, i))
}
