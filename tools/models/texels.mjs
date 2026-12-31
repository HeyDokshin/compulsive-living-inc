// Characters' pictures texel by texel (for skin_pictures.mjs): where each lies on the body, gaps filled, marks painted over.
import { cross } from './seams.mjs'

/** @typedef {{ size: number, data: any }} Picture RGBA, a byte each */
/** On the front of the character, or, with a depth, so deep at that place only. @typedef {{ x: number, y: number, rx: number, ry: number, z?: number, rz?: number }} Mark */

/** How far past a piece's edge (texels) its own color is kept before the pieces around are mixed. */
const RIM = 2
/** A triangle with so many times less of the body on a texel than another one there is a crumb smeared across the picture. */
const CRUMB = 8

/**
 * For every texel the triangles cover: where it is on the character (x, y, z in the file's units); NaN elsewhere.
 * A crumb of a triangle whose corners lie far apart in the picture (thinning leaves some) takes no texels from the skin that
 * is truly there.
 * @param {import('./seams.mjs').Skin} skin
 * @param {number} size
 * @param {any} [what] three numbers a corner to have in place of where it is (its normal)
 */
export function placesOf(skin, size, what = skin.position) {
  /** @type {Record<string, any>} */
  const { position, uv, index } = skin
  /** @type {any} */
  const at = new Float32Array(size * size * 3).fill(NaN)
  /** How much of the body lies on a texel, by the triangle that has it. @type {any} */
  const dense = new Float32Array(size * size)
  /** @param {number} v @param {number} k */
  const u = (v, k) => (uv[v * 2 + k] ?? 0) * size - 0.5
  /** @type {number[]} */
  const slivers = []
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = /** @type {[number, number, number]} */ (index.slice(t, t + 3))
    let met = false
    const [ax, ay, bx, by, cx, cy] = [u(a, 0), u(a, 1), u(b, 0), u(b, 1), u(c, 0), u(c, 1)]
    const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if (Math.abs(area) < 1e-9) continue
    const [ab, ac] = [b, c].map((v) => [0, 1, 2].map((k) => position[v * 3 + k] - position[a * 3 + k]))
    const own = Math.hypot(...cross(ab, ac)) / Math.abs(area)
    const [x0, x1] = [Math.max(0, Math.ceil(Math.min(ax, bx, cx))), Math.min(size - 1, Math.floor(Math.max(ax, bx, cx)))]
    const [y0, y1] = [Math.max(0, Math.ceil(Math.min(ay, by, cy))), Math.min(size - 1, Math.floor(Math.max(ay, by, cy)))]
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const l = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / area
        const m = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / area
        const n = 1 - l - m
        if (l < -1e-6 || m < -1e-6 || n < -1e-6) continue
        met = true
        const o = y * size + x
        if (own * CRUMB < dense[o]) continue
        dense[o] = own
        for (let k = 0; k < 3; k++) at[o * 3 + k] = what[a * 3 + k] * l + what[b * 3 + k] * m + what[c * 3 + k] * n
      }
    if (!met) slivers.push(t)
  }
  // one too thin to have the middle of a texel in it is still seen: it takes those along its edges that are nobody's
  for (const t of slivers)
    for (let e = 0; e < 3; e++) {
      const [a, b] = /** @type {[number, number]} */ ([index[t + e], index[t + ((e + 1) % 3)]])
      const steps = Math.ceil(2 * Math.hypot(u(b, 0) - u(a, 0), u(b, 1) - u(a, 1))) + 1
      for (let i = 0; i <= steps; i++) {
        const f = i / steps
        const [x, y] = [Math.round(u(a, 0) * (1 - f) + u(b, 0) * f), Math.round(u(a, 1) * (1 - f) + u(b, 1) * f)]
        const o = (y * size + x) * 3
        if (x < 0 || y < 0 || x >= size || y >= size || !Number.isNaN(at[o])) continue
        for (let k = 0; k < 3; k++) at[o + k] = what[a * 3 + k] * (1 - f) + what[b * 3 + k] * f
      }
    }
  return at
}

/**
 * Fill what the pieces leave free: their edges carried on for `RIM` texels, then ever wider means of what is around.
 * @param {Picture} picture
 * @param {(texel: number) => boolean} covered
 */
export function fillGaps({ size, data }, covered) {
  /** @type {any} */
  let known = new Uint8Array(size * size)
  for (let i = 0; i < known.length; i++) known[i] = covered(i) ? 1 : 0
  for (let r = 0; r < RIM; r++) {
    const next = known.slice()
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = y * size + x
        if (known[i]) continue
        /** @type {any} */
        const sum = [0, 0, 0]
        let n = 0
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const [px, py] = [x + dx, y + dy]
            const j = py * size + px
            if (px < 0 || py < 0 || px >= size || py >= size || !known[j]) continue
            for (let k = 0; k < 3; k++) sum[k] += data[j * 4 + k]
            n++
          }
        if (!n) continue
        for (let k = 0; k < 3; k++) data[i * 4 + k] = sum[k] / n
        next[i] = 1
      }
    known = next
  }
  // halved again and again, counting only what is known; each free texel takes the first mean that knows anything
  /** @type {any[]} */
  const levels = [{ w: size, sum: new Float32Array(size * size * 3), n: Float32Array.from(known) }]
  for (let i = 0; i < known.length; i++) if (known[i]) for (let k = 0; k < 3; k++) levels[0].sum[i * 3 + k] = data[i * 4 + k]
  for (let w = size; w > 1; w /= 2) {
    const up = levels[levels.length - 1]
    const h = w / 2
    /** @type {any} */
    const down = { w: h, sum: new Float32Array(h * h * 3), n: new Float32Array(h * h) }
    for (let y = 0; y < w; y++)
      for (let x = 0; x < w; x++) {
        const from = y * w + x
        const to = (y >> 1) * h + (x >> 1)
        down.n[to] += up.n[from]
        for (let k = 0; k < 3; k++) down.sum[to * 3 + k] += up.sum[from * 3 + k]
      }
    levels.push(down)
  }
  for (let i = 0; i < known.length; i++) {
    if (known[i]) continue
    const [x, y] = [i % size, Math.floor(i / size)]
    for (let l = 1; l < levels.length; l++) {
      const level = levels[l]
      const j = (y >> l) * level.w + (x >> l)
      if (!level.n[j]) continue
      for (let k = 0; k < 3; k++) data[i * 4 + k] = level.sum[j * 3 + k] / level.n[j]
      break
    }
  }
}

/**
 * How far off the middle of a mark a place is, in its sizes (1: its edge); a mark without a depth is only on the front.
 * @param {Mark} mark @param {number} x @param {number} y @param {number} z
 */
function offMark({ x: mx, y: my, rx, ry, z: mz, rz = 1 }, x, y, z) {
  if (mz === undefined) return z > 0 ? Math.hypot((x - mx) / rx, (y - my) / ry) : Infinity
  return Math.hypot((x - mx) / rx, (y - my) / ry, (z - mz) / rz)
}

/**
 * Paint over what is inside `marks`: with the colors around it (`flat` null) or with one (a relief laid flat). Marks side
 * by side are one: none takes the colors of what another paints over.
 * @param {Picture} picture
 * @param {any} places from `placesOf`
 * @param {readonly Mark[]} marks
 * @param {readonly [number, number, number] | null} flat
 */
export function paintOver({ data }, places, marks, flat) {
  for (const mark of marks) {
    /** @type {number[]} */
    const inside = []
    /** @type {{ x: number, y: number, z: number, c: any }[]} */
    const around = []
    for (let i = 0; i * 3 < places.length; i++) {
      const [x, y, z] = [places[i * 3], places[i * 3 + 1], places[i * 3 + 2]]
      const r = offMark(mark, x, y, z)
      if (r < 1) inside.push(i)
      else if (r < 1.25 && !marks.some((other) => offMark(other, x, y, z) < 1))
        around.push({ x, y, z: mark.z === undefined ? 0 : z, c: [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]] })
    }
    const step = Math.max(1, Math.floor(around.length / 400))
    const ring = around.filter((_, k) => k % step === 0)
    for (const i of inside) {
      const [x, y, z] = [places[i * 3], places[i * 3 + 1], mark.z === undefined ? 0 : places[i * 3 + 2]]
      /** @type {any} */
      const sum = [0, 0, 0]
      let all = 0
      for (const p of ring) {
        const w = 1 / ((p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 + 1e-6) ** 1.5
        for (let k = 0; k < 3; k++) sum[k] += p.c[k] * w
        all += w
      }
      for (let k = 0; k < 3; k++) data[i * 4 + k] = flat ? /** @type {any} */ (flat)[k] : sum[k] / all
    }
  }
}

/** Shares of the second paint (0…1): up to the first it is the first one's own play of colour, from the last on all the second. */
const [OWN_PLAY, SMEAR, SECOND] = [0.08, 0.79, 0.94]

/** Paints whose hues are nearer than this are one: what lies between them says nothing of how much of each there is. */
const ONE_HUE = 0.05

/** A colour without its brightness: a paint in the shade is the same paint. @param {number} r @param {number} g @param {number} b */
const hue = (r, g, b) => {
  const mean = (r + g + b) / 3
  const most = Math.max(r, g, b, 1)
  return [(r - mean) / most, (g - mean) / most, (b - mean) / most]
}

/**
 * Two paints that ran into each other (the stripes of a hat), told apart inside a mark: what lies between them goes to
 * the first, but for what is nearly the second. The shading of both (threads, folds) stays. Two paints of one hue (one of
 * them lighter, or both grey) are refused.
 * @param {Picture} picture
 * @param {any} places from `placesOf`
 * @param {Mark & { first: any, second: any }} mix
 */
export function unmix({ data }, places, mix) {
  const { first, second } = mix
  const from = /** @type {any} */ (hue(first[0], first[1], first[2]))
  const way = hue(second[0], second[1], second[2]).map((v, k) => v - from[k])
  const long = way.reduce((sum, v) => sum + v * v, 0)
  if (long < ONE_HUE ** 2) throw new Error(`unmix: the paints ${[...first]} and ${[...second]} are of one hue and cannot be told apart`)
  for (let i = 0; i * 3 < places.length; i++) {
    if (!(offMark(mix, places[i * 3], places[i * 3 + 1], places[i * 3 + 2]) < 1)) continue
    const here = /** @type {any} */ (hue(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]))
    const share = way.reduce((sum, v, k) => sum + (here[k] - from[k]) * v, 0) / long
    if (share <= OWN_PLAY || share >= SECOND) continue
    const t = Math.max(0, (share - SMEAR) / (SECOND - SMEAR))
    const shift = OWN_PLAY + (SECOND - OWN_PLAY) * t * t * (3 - 2 * t) - share
    for (let k = 0; k < 3; k++) data[i * 4 + k] += (second[k] - first[k]) * shift
  }
}

/** What leans down by more than this (the height of its normal) is under something: a chin over a collar. */
const UNDER = -0.5

/**
 * The places of a picture with only those left that face down.
 * @param {any} places from `placesOf` @param {any} normals from `placesOf` with the skin's normals
 */
export function facingDown(places, normals) {
  const down = places.slice()
  for (let i = 0; i < down.length; i += 3) if (!(normals[i + 1] < UNDER)) down.fill(NaN, i, i + 3)
  return down
}

/** From this share on (0…1) a smear of the paint is all repainted. */
const REPAINTED = 0.5

/**
 * One paint turned into another inside a mark, its smears into its neighbours too (a shirt's colour that ran onto the
 * trousers). The shading stays, and so do paints of another hue. Two paints of one hue are refused, as by `unmix`.
 * @param {Picture} picture
 * @param {any} places from `placesOf`
 * @param {Mark & { first: any, second: any }} change the paint there is, and the one it becomes
 */
export function repaint({ data }, places, change) {
  const { first, second } = change
  const to = /** @type {any} */ (hue(second[0], second[1], second[2]))
  const way = hue(first[0], first[1], first[2]).map((v, k) => v - to[k])
  const long = way.reduce((sum, v) => sum + v * v, 0)
  if (long < ONE_HUE ** 2) throw new Error(`repaint: the paints ${[...first]} and ${[...second]} are of one hue and cannot be told apart`)
  const [was, is] = [first, second].map((c) => c[0] + c[1] + c[2])
  for (let i = 0; i * 3 < places.length; i++) {
    if (!(offMark(change, places[i * 3], places[i * 3 + 1], places[i * 3 + 2]) < 1)) continue
    const [r, g, b] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]
    const share = Math.min(1, hue(r, g, b).reduce((sum, v, k) => sum + (v - to[k]) * /** @type {any} */ (way)[k], 0) / long)
    if (share <= OWN_PLAY) continue
    const much = Math.min(1, (share - OWN_PLAY) / (REPAINTED - OWN_PLAY))
    const light = (r + g + b) / (is + (was - is) * share)
    for (let k = 0; k < 3; k++) data[i * 4 + k] += (second[k] * light - data[i * 4 + k]) * much
  }
}

/**
 * Slopes of a relief that face into the body: nothing really does, so they are laid flat.
 * @param {Picture} relief
 */
export function layFlat({ data }) {
  for (let i = 0; i < data.length; i += 4) if (data[i + 2] < 128) data.set([128, 128, 255], i)
}

/** Light of a byte of a picture, and back. @param {number} v */
const linear = (v) => (v <= 10.31475 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4)
/** @param {number} v */
const byte = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
/** So many times brighter at most by its own colour (nearly black has none, only noise): the rest is grey. */
const OWN = 1.5
/** Over this share of a mark's size, from its edge inwards, the brightening of `only` grows to the whole. */
const FADE = 0.3

/**
 * Nearly black takes no light, so no form shows on it: it is raised to `floor` (linear brightness), the darker the more,
 * and what is brighter hardly changes. Not inside `keep`.
 * @param {Picture} picture
 * @param {any} places from `placesOf`
 * @param {number} floor
 * @param {readonly Mark[]} keep
 * @param {readonly Mark[]} [only] if given, only what is in these, fading out towards their edges
 */
export function lift({ data }, places, floor, keep, only = []) {
  for (let i = 0; i * 3 < places.length; i++) {
    const [x, y, z] = [places[i * 3], places[i * 3 + 1], places[i * 3 + 2]]
    if (Number.isNaN(x) || keep.some((mark) => offMark(mark, x, y, z) < 1)) continue
    const [r, g, b] = [linear(data[i * 4]), linear(data[i * 4 + 1]), linear(data[i * 4 + 2])]
    const light = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const near = only.length ? Math.min(1, Math.max(0, ...only.map((mark) => (1 - offMark(mark, x, y, z)) / FADE))) : 1
    const lit = Math.hypot(light, floor * near)
    const times = Math.min(OWN, lit / Math.max(light, 1e-6))
    const grey = lit - light * times
    data[i * 4] = byte(r * times + grey)
    data[i * 4 + 1] = byte(g * times + grey)
    data[i * 4 + 2] = byte(b * times + grey)
  }
}
