// A hollow in the front of a head filled level with the skin round it (for shut_mouth.mjs).

/** How far out of the ellipse (its radii) the skin that tells the form begins and ends. */
const RIM = [1.05, 1.7]
/** Corners this far under the skin round the ellipse (the file's units) belong to its hollow; further ones are the back of the head. */
const DEEP = 0.12
/** The skin goes over into the filling between here and the edge of the ellipse. */
const EDGE = 0.8

/**
 * Lay the corners inside `mark` on the form that goes on from the skin round it: a curved sheet, z over x and y.
 * @param {import('./seams.mjs').Skin} skin changed in place
 * @param {import('./texels.mjs').Mark} mark
 * @returns {number} how many corners were laid
 */
export function smoothOver({ position, normal }, mark) {
  const count = position.length / 3
  const at = (/** @type {number} */ i) => {
    const [x, y, z] = [position[i * 3] ?? 0, position[i * 3 + 1] ?? 0, position[i * 3 + 2] ?? 0]
    const [u, v] = [(x - mark.x) / mark.rx, (y - mark.y) / mark.ry]
    return { u, v, z, r: Math.hypot(u, v) }
  }
  /** @type {{ row: number[], z: number }[]} */
  const rim = []
  for (let i = 0; i < count; i++) {
    const { u, v, z, r } = at(i)
    if (z > 0 && (normal[i * 3 + 2] ?? 0) > 0.3 && r > /** @type {number} */ (RIM[0]) && r < /** @type {number} */ (RIM[1])) rim.push({ row: terms(u, v), z })
  }
  if (rim.length < 12) throw new Error('hollow: too little skin round it')
  const c = /** @type {[number, number, number, number, number, number]} */ (fit(rim))
  let laid = 0
  for (let i = 0; i < count; i++) {
    const { u, v, z, r } = at(i)
    const level = terms(u, v).reduce((s, t, k) => s + t * /** @type {number} */ (c[k]), 0)
    if (r >= 1 || z < level - DEEP) continue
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
