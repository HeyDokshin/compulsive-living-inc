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
 * Closes what is left open in one part of a mesh, however wide (a coat of quills with pale insides showing through it).
 * @param {Skin} skin changed in place
 * @param {(x: number, y: number, z: number) => boolean} inside where
 * @returns {{ holes: number, cut: number }} how many holes there were, and how many more go on outside and stay open
 */
export function closeWide(skin, inside) {
  const { position: p, index } = skin
  const place = places(p)
  /** Sides that no triangle runs back along: rings, and chains where a hole goes on outside (`inside` cuts it). @type {Map<string, number[]>} */
  const sides = new Map()
  for (let t = 0; t < index.length; t++) {
    const [a, b] = /** @type {[number, number]} */ ([index[t], index[t - (t % 3) + ((t + 1) % 3)]])
    if (place[a] === place[b] || ![a, b].every((i) => inside(Number(p[i * 3]), Number(p[i * 3 + 1]), Number(p[i * 3 + 2])))) continue
    const back = `${place[b]} ${place[a]}`
    const met = sides.get(back)
    if (met?.length) met.pop()
    else sides.set(`${place[a]} ${place[b]}`, [...(sides.get(`${place[a]} ${place[b]}`) ?? []), b])
  }
  /** Against the way the triangles go: from a place to the next, and the corner that stands at the first. @type {Map<number, { to: number, corner: number }[]>} */
  const ways = new Map()
  for (const [key, corners] of sides) {
    const [a, b] = /** @type {[number, number]} */ (key.split(' ').map(Number))
    for (const corner of corners) ways.set(b, [...(ways.get(b) ?? []), { to: a, corner }])
  }
  // The chains first, each from its loose end: what is left are rings, whole. Begun elsewhere, a walk leaves a ring for a
  // chain that touches it, and neither is closed.
  /** @type {Map<number, number>} */
  const loose = new Map()
  for (const [from, steps] of ways)
    for (const { to } of steps) {
      loose.set(from, (loose.get(from) ?? 0) + 1)
      loose.set(to, (loose.get(to) ?? 0) - 1)
    }
  const ends = [...loose].flatMap(([where, times]) => Array.from({ length: Math.max(0, times) }, () => where))
  let [holes, cut] = [0, 0]
  for (const start of [...ends, ...ways.keys()]) {
    /** @type {{ from: number, corner: number }[]} */
    const walk = []
    for (let here = start, step = ways.get(here)?.pop(); step; step = ways.get(here)?.pop()) {
      walk.push({ from: here, corner: step.corner })
      here = step.to
      const met = walk.findIndex((w) => w.from === here)
      if (met < 0) continue
      const ring = walk.splice(met).map((w) => w.corner)
      if (ring.length < 3) continue
      // (in the colour of the corner furthest out: the others may be in the dark of a mouth)
      const out = ring.map((i) => Math.hypot(Number(p[i * 3]), Number(p[i * 3 + 2])))
      const first = out.indexOf(Math.max(...out))
      patch(skin, [...ring.slice(first), ...ring.slice(0, first)])
      holes++
    }
    if (walk.length) cut++
  }
  return { holes, cut }
}

/**
 * Puts loose pieces on the other side of the body too, held by the bones of that side.
 * @param {Skin} skin changed in place
 * @param {(x: number, y: number, z: number) => boolean} inside where: pieces that lie whole in there
 * @param {readonly string[]} bones by their numbers
 * @returns {number} how many pieces there were
 */
export function mirrorPieces(skin, inside, bones) {
  const { position: p, index } = skin
  const place = places(p)
  const parent = place.map((_, i) => i)
  const root = (/** @type {number} */ i) => {
    while (parent[i] !== i) i = parent[i] = Number(parent[Number(parent[i])])
    return i
  }
  const at = (/** @type {number} */ i) => root(Number(place[Number(index[i])]))
  for (let t = 0; t < index.length; t += 3) for (const k of [1, 2]) parent[at(t + k)] = at(t)
  const out = new Set()
  index.forEach((i, t) => inside(Number(p[i * 3]), Number(p[i * 3 + 1]), Number(p[i * 3 + 2])) || out.add(at(t)))
  const side = bones.map((name) => {
    const other = bones.indexOf(name.replace(/[LR]$/, (s) => (s === 'L' ? 'R' : 'L')))
    return other < 0 ? bones.indexOf(name) : other
  })
  const pieces = new Set()
  const count = index.length
  for (let t = 0; t < count; t += 3) {
    if (out.has(at(t))) continue
    pieces.add(at(t))
    // (mirrored, a triangle is run round the other way)
    for (const i of [index[t], index[t + 2], index[t + 1]].map(Number)) {
      index.push(p.length / 3)
      for (const [part, size] of PARTS)
        for (let k = 0; k < size; k++) {
          const v = Number(skin[part][i * size + k])
          skin[part].push(size === 3 && k === 0 ? -v : part === 'joints' ? Number(side[v]) : v)
        }
    }
  }
  return pieces.size
}

/** Sides of a seam that turn away from each other more than this (the cosine of 60°) meet at an edge. */
const EDGE = 0.5

/**
 * Light runs over the seams of the picture as over any skin: the corners that meet at one place turn the same way there.
 * Turned each its own way, the pieces of the picture stand out on a cheek as patches with straight sides.
 * @param {Skin} skin changed in place
 * @param {(x: number, y: number, z: number) => boolean} inside where
 * @returns {number} how many corners turned
 */
export function smoothSeams(skin, inside) {
  const { position: p, normal } = skin
  const place = places(p)
  /** @type {Map<number, number[]>} */
  const met = new Map()
  place.forEach((where, i) => met.set(where, [...(met.get(where) ?? []), i]))
  const was = normal.slice()
  const way = (/** @type {number} */ i) => was.slice(i * 3, i * 3 + 3)
  let turned = 0
  for (const corners of met.values()) {
    const [first = 0] = corners
    if (corners.length < 2 || !inside(Number(p[first * 3]), Number(p[first * 3 + 1]), Number(p[first * 3 + 2]))) continue
    for (const i of corners) {
      const sum = [0, 0, 0]
      for (const j of corners) if (dot(way(i), way(j)) > EDGE) way(j).forEach((v, k) => (sum[k] = Number(sum[k]) + v))
      const long = Math.hypot(...sum) || 1
      if (dot(way(i), sum) / long > 0.9999) continue
      sum.forEach((v, k) => (normal[i * 3 + k] = v / long))
      turned++
    }
  }
  return turned
}

/** Corners are drawn so far into their piece of the picture (a share of it: a little over a texel of a light copy's). */
const TUCK = 1.25 / 512

/**
 * Corners at the edge of a piece take their paint from further in: where the next piece of the picture lies closer than a
 * texel, its paint shows along the edge as a line.
 * @param {Skin} skin changed in place
 * @param {(x: number, y: number, z: number) => boolean} inside where
 * @returns {number} how many corners were drawn in
 */
export function tuckIn(skin, inside) {
  const { position: p, uv, index } = skin
  /** The picture's places of the triangles a corner is of. @type {Map<number, number[][]>} */
  const round = new Map()
  for (let t = 0; t < index.length; t += 3) {
    const corners = index.slice(t, t + 3)
    for (const i of corners)
      if (inside(Number(p[i * 3]), Number(p[i * 3 + 1]), Number(p[i * 3 + 2])))
        round.set(i, [...(round.get(i) ?? []), ...corners.map((j) => [Number(uv[j * 2]), Number(uv[j * 2 + 1])])])
  }
  for (const [i, around] of round) {
    const way = [0, 1].map((k) => around.reduce((sum, at) => sum + Number(at[k]), 0) / around.length - Number(uv[i * 2 + k]))
    const share = Math.min(1, TUCK / (Math.hypot(...way) || 1))
    way.forEach((v, k) => (uv[i * 2 + k] = Number(uv[i * 2 + k]) + v * share))
  }
  return round.size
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
    patch(skin, loop)
    covered++
  }
  return covered
}

/**
 * Triangles over a hole, given the corners of its rim.
 * @param {Skin} skin
 * @param {number[]} loop
 */
function patch(skin, loop) {
  // the rim's corners again, all with one spot of the picture: a triangle across a seam would smear all between
  const at = loop.map((c) => skin.position.slice(c * 3, c * 3 + 3))
  const first = skin.position.length / 3
  const one = /** @type {number} */ (loop[0])
  for (const c of loop)
    for (const [part, size] of PARTS) for (let k = 0; k < size; k++) skin[part].push(/** @type {number} */ (skin[part][(part === 'uv' ? one : c) * size + k]))
  for (const [a, b, c] of fill(at)) skin.index.push(first + a, first + b, first + c)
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

/** @param {any} a @param {any} b */
export function cross(a, b) {
  const [ax = 0, ay = 0, az = 0] = a
  const [bx = 0, by = 0, bz = 0] = b
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]
}

/** @param {number[]} list @param {number} i @param {number} j @param {number} t */
const mix = (list, i, j, t) => /** @type {number} */ (list[i]) * (1 - t) + /** @type {number} */ (list[j]) * t
