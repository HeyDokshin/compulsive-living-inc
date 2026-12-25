// Torn seams of a character's mesh: found and closed (see close_seams.mjs, which does it to the files).
// A tear: two sides of a picture's seam that no longer share their corners, so what is behind shows between them.

/**
 * A skinned mesh, unpacked: corner attributes side by side, three indices per triangle.
 * @typedef {{ position: number[], normal: number[], uv: number[], joints: number[], weights: number[], index: number[] }} Skin
 */

/** Numbers per corner in each attribute. @type {[Exclude<keyof Skin, 'index'>, number][]} */
export const PARTS = [
  ['position', 3],
  ['normal', 3],
  ['uv', 2],
  ['joints', 4],
  ['weights', 4],
]

/** How far apart the sides of a tear may be, tight pairs first (model units: a character is about 1.9 high). */
const REACH = [0.002, 0.005, 0.01, 0.02, 0.035]
/** Passes at each distance: a corner put on an edge gives the edge's other side something to meet. */
const PASSES = 3
/** A leftover hole is covered when it is a sliver (its area to its rim's square) or tiny (the length of its rim). */
const SLIVER = 0.02
const TINY = 0.12

/**
 * One number per place: corners split by a seam of the picture stand in the same place and get the same one.
 * @param {ArrayLike<number>} position
 */
export function places(position) {
  /** @type {Map<string, number>} */
  const seen = new Map()
  return Array.from({ length: position.length / 3 }, (_, i) => {
    const key = `${position[i * 3]},${position[i * 3 + 1]},${position[i * 3 + 2]}`
    const at = seen.get(key) ?? seen.size
    seen.set(key, at)
    return at
  })
}

/**
 * The sides of triangles that no other triangle shares, and how many sides there are.
 * @param {{ position: ArrayLike<number>, index: ArrayLike<number> }} mesh
 */
export function openEdges({ position, index }) {
  const place = places(position)
  /** @type {Map<string, { from: number, to: number, corner: number, uses: number }>} */
  const edges = new Map()
  for (let t = 0; t < index.length; t += 3) {
    const at = [0, 1, 2].map((k) => /** @type {number} */ (place[/** @type {number} */ (index[t + k])]))
    if (new Set(at).size < 3) continue
    for (let k = 0; k < 3; k++) {
      const from = /** @type {number} */ (at[k])
      const to = /** @type {number} */ (at[(k + 1) % 3])
      const key = from < to ? `${from}_${to}` : `${to}_${from}`
      const edge = edges.get(key)
      if (edge) edge.uses++
      else edges.set(key, { from, to, corner: t + k, uses: 1 })
    }
  }
  return { place, total: edges.size, open: [...edges.values()].filter((e) => e.uses === 1) }
}

/**
 * Closes the tears of a mesh, in place. Corners it has keep their place, picture and bones; new ones are added on the
 * edges across a tear, each where a corner of the other side is (with that corner's bones, so they move as one) and
 * with its own side's picture. What is still open after that and is only a sliver gets covered.
 * @param {Skin} skin
 */
export function closeSeams(skin) {
  const before = openEdges(skin).open.length
  for (const reach of REACH) for (let pass = 0; pass < PASSES; pass++) if (!meet(skin, reach)) break
  const covered = cover(skin)
  return { before, after: openEdges(skin).open.length, covered }
}

/**
 * Every corner on a torn side is given to the nearest edge across the tear.
 * @param {Skin} skin
 * @param {number} reach
 */
function meet(skin, reach) {
  const { position: p, normal: n, index } = skin
  const { place, open } = openEdges(skin)
  /** @param {number} corner */
  const at = (corner) => /** @type {[number, number, number]} */ ([p[corner * 3], p[corner * 3 + 1], p[corner * 3 + 2]])
  /** @param {number} corner one of a triangle's three; the next one round */
  const next = (corner) => corner - (corner % 3) + ((corner + 1) % 3)

  // the torn edges as they are now (cut in two when given a corner), found by the cubes of space they pass
  const cell = Math.max(reach, 0.02)
  /** @typedef {{ a: number, b: number, tri: number, gone: boolean }} Edge a, b: corners; tri: its triangle */
  /** @type {Map<string, Edge[]>} */
  const grid = new Map()
  /** @param {Edge} e */
  const put = (e) => {
    const [a, b] = [at(e.a), at(e.b)]
    const lo = a.map((v, k) => Math.floor((Math.min(v, /** @type {number} */ (b[k])) - reach) / cell))
    const hi = a.map((v, k) => Math.floor((Math.max(v, /** @type {number} */ (b[k])) + reach) / cell))
    for (let x = /** @type {number} */ (lo[0]); x <= /** @type {number} */ (hi[0]); x++)
      for (let y = /** @type {number} */ (lo[1]); y <= /** @type {number} */ (hi[1]); y++)
        for (let z = /** @type {number} */ (lo[2]); z <= /** @type {number} */ (hi[2]); z++) {
          const key = `${x},${y},${z}`
          const list = grid.get(key)
          if (list) list.push(e)
          else grid.set(key, [e])
        }
  }
  /** Which way the torn side runs at each place. @type {Map<number, { corner: number, way: number[] }>} */
  const rim = new Map()
  for (const { corner } of open) {
    const a = /** @type {number} */ (index[corner])
    const b = /** @type {number} */ (index[next(corner)])
    put({ a, b, tri: Math.floor(corner / 3), gone: false })
    const [pa, pb] = [at(a), at(b)]
    for (const c of [a, b]) {
      const where = /** @type {number} */ (place[c])
      const r = rim.get(where) ?? { corner: c, way: [0, 0, 0] }
      for (let k = 0; k < 3; k++) r.way[k] = /** @type {number} */ (r.way[k]) + /** @type {number} */ (pb[k]) - /** @type {number} */ (pa[k])
      rim.set(where, r)
    }
  }

  let met = 0
  for (const [where, { corner, way }] of rim) {
    const v = at(corner)
    /** @type {Edge | undefined} */
    let best
    let bestShare = 0
    let nearest = reach
    for (const e of grid.get(v.map((x) => Math.floor(x / cell)).join(',')) ?? []) {
      if (e.gone || place[e.a] === where || place[e.b] === where) continue
      const [a, b] = [at(e.a), at(e.b)]
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
      // across a tear the other side runs the other way
      if (dot(d, way) >= 0) continue
      const share = dot([v[0] - a[0], v[1] - a[1], v[2] - a[2]], d) / dot(d, d)
      if (!(share > 0 && share < 1)) continue
      const away = Math.hypot(...a.map((x, k) => x + share * /** @type {number} */ (d[k]) - /** @type {number} */ (v[k])))
      if (away >= nearest) continue
      ;((best = e), (bestShare = share), (nearest = away))
    }
    if (!best) continue
    const { a, b, tri } = best
    const c = [0, 1, 2].map((k) => /** @type {number} */ (index[tri * 3 + k])).find((x) => x !== a && x !== b)
    if (c === undefined || place[c] === where) continue
    const w = p.length / 3
    const uv = [0, 1].map((k) => mix(skin.uv, a * 2 + k, b * 2 + k, bestShare))
    // (its own side's normal: a hard edge along the seam stays hard)
    const own = [0, 1, 2].map((k) => mix(n, a * 3 + k, b * 3 + k, bestShare))
    const long = Math.hypot(...own) || 1
    p.push(...v)
    n.push(...own.map((x) => x / long))
    skin.uv.push(...uv)
    for (const part of /** @type {const} */ (['joints', 'weights']))
      for (let k = 0; k < 4; k++) skin[part].push(/** @type {number} */ (skin[part][corner * 4 + k]))
    place.push(where)
    // the triangle in two: a·w·c takes the old one's room, w·b·c is new
    best.gone = true
    index.splice(tri * 3, 3, a, w, c)
    index.push(w, b, c)
    // the triangle's other torn sides must know where they are now
    for (const e of grid.get(
      at(b)
        .map((x) => Math.floor(x / cell))
        .join(','),
    ) ?? [])
      if (e.tri === tri && e.a === b && e.b === c) e.tri = index.length / 3 - 1
    put({ a, b: w, tri, gone: false })
    put({ a: w, b, tri: index.length / 3 - 1, gone: false })
    met++
  }
  return met
}

/**
 * Covers slivers and tiny holes left open, each in the color of its rim.
 * @param {Skin} skin
 */
function cover(skin) {
  const { position: p, index } = skin
  const { open } = openEdges(skin)
  /** @type {Map<number, { to: number, corner: number }[]>} */
  const ways = new Map()
  for (const e of open)
    ways.set(e.to, [...(ways.get(e.to) ?? []), { to: e.from, corner: /** @type {number} */ (index[e.corner - (e.corner % 3) + ((e.corner + 1) % 3)]) }])
  let covered = 0
  for (const start of ways.keys()) {
    // round the hole, against the way its triangles go
    /** @type {number[]} */
    const loop = []
    /** @type {Map<number, number>} */
    const passed = new Map()
    let here = start
    for (;;) {
      const again = passed.get(here)
      if (again !== undefined) {
        loop.splice(0, again)
        break
      }
      const step = ways.get(here)?.pop()
      if (!step) {
        loop.length = 0
        break
      }
      passed.set(here, loop.length)
      loop.push(step.corner)
      here = step.to
    }
    if (loop.length < 3) continue
    const at = loop.map((c) => [p[c * 3], p[c * 3 + 1], p[c * 3 + 2]].map(Number))
    let rim = 0
    const area = [0, 0, 0]
    at.forEach((a, i) => {
      const b = /** @type {number[]} */ (at[(i + 1) % at.length])
      rim += Math.hypot(...a.map((x, k) => x - /** @type {number} */ (b[k])))
      const x = cross(a, b)
      for (let k = 0; k < 3; k++) area[k] = /** @type {number} */ (area[k]) + /** @type {number} */ (x[k]) / 2
    })
    if (Math.hypot(...area) > SLIVER * rim * rim && rim > TINY) continue
    // the rim's corners again, all with one spot of the picture: a triangle across a seam would smear all between
    const first = p.length / 3
    const one = /** @type {number} */ (loop[0])
    for (const c of loop)
      for (const [part, size] of PARTS) for (let k = 0; k < size; k++) skin[part].push(/** @type {number} */ (skin[part][(part === 'uv' ? one : c) * size + k]))
    for (const [a, b, c] of fill(at)) index.push(first + a, first + b, first + c)
    covered++
  }
  return covered
}

/**
 * Triangles over a loop of points: the shortest new side is cut off first.
 * @param {number[][]} at
 */
function fill(at) {
  const left = at.map((_, i) => i)
  /** @type {[number, number, number][]} */
  const out = []
  while (left.length > 2) {
    let best = 0
    let short = Infinity
    for (let i = 0; i < left.length; i++) {
      const a = /** @type {number[]} */ (at[/** @type {number} */ (left[(i + left.length - 1) % left.length])])
      const b = /** @type {number[]} */ (at[/** @type {number} */ (left[(i + 1) % left.length])])
      const long = Math.hypot(...a.map((x, k) => x - /** @type {number} */ (b[k])))
      if (long < short) ((short = long), (best = i))
    }
    const n = left.length
    out.push([/** @type {number} */ (left[(best + n - 1) % n]), /** @type {number} */ (left[best]), /** @type {number} */ (left[(best + 1) % n])])
    left.splice(best, 1)
  }
  return out
}

/** @param {number[]} a @param {number[]} b */
const dot = (a, b) => a.reduce((s, x, k) => s + x * /** @type {number} */ (b[k]), 0)

/** @param {number[]} a @param {number[]} b */
function cross(a, b) {
  const [ax = 0, ay = 0, az = 0] = a
  const [bx = 0, by = 0, bz = 0] = b
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]
}

/** @param {number[]} list @param {number} i @param {number} j @param {number} t */
const mix = (list, i, j, t) => /** @type {number} */ (list[i]) * (1 - t) + /** @type {number} */ (list[j]) * t
