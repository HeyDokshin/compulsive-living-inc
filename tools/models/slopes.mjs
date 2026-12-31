// The relief of characters worked out texel by texel (for relief.mjs). A slope is how far the surface leans to the right (x)
// and to the top (y) of its picture for each step up, the way a normal map says it: 0 is flat, 1 is 45 degrees.
/** @typedef {import('./texels.mjs').Picture} Picture */
/** Two numbers a texel. @typedef {{ size: number, at: Float32Array }} Slopes */

/** A typed array read without `undefined` (its size is known here). @param {number} n @returns {any} */
const floats = (n) => new Float32Array(n)

/**
 * Where a piece of the skin goes on: texels side by side in the picture may lie on different ends of the body.
 * `x` and `y` are one texel's step on the body to the right and down (0: a piece one texel wide), `reach` is how far
 * apart neighbours may be at most.
 * @param {any} places from `placesOf`
 * @param {number} size
 */
export function groundOf(places, size) {
  /** @type {number[]} */
  const steps = []
  for (let i = 0; i + 1 < size * size; i += 7) {
    const d = Math.hypot(places[i * 3] - places[i * 3 + 3], places[i * 3 + 1] - places[i * 3 + 4], places[i * 3 + 2] - places[i * 3 + 5])
    if (d > 0) steps.push(d)
  }
  const step = steps.sort((a, b) => a - b)[steps.length >> 1] ?? 0
  const reach = step * NEAR
  /** Do two texels lie on one piece, so many steps from each other? @param {number} a @param {number} b @param {number} [far] */
  const joined = (a, b, far = 1) => {
    const [dx, dy, dz] = [places[a * 3] - places[b * 3], places[a * 3 + 1] - places[b * 3 + 1], places[a * 3 + 2] - places[b * 3 + 2]]
    return dx * dx + dy * dy + dz * dz <= (reach * far) ** 2
  }
  const [x, y] = [floats(size * size * 3), floats(size * size * 3)]
  for (let i = 0; i < size * size; i++) {
    if (Number.isNaN(places[i * 3])) continue
    for (const [to, way, there] of /** @type {const} */ ([
      [x, 1, i % size],
      [y, size, Math.floor(i / size)],
    ])) {
      const before = there > 0 && joined(i, i - way) ? i - way : i
      const after = there < size - 1 && joined(i, i + way) ? i + way : i
      if (before === after) continue
      for (let k = 0; k < 3; k++) to[i * 3 + k] = ((places[after * 3 + k] - places[before * 3 + k]) * way) / (after - before)
    }
  }
  return { size, places, step, joined, x, y }
}
/** Neighbours on one piece are at most so many usual steps apart (pieces are stretched unevenly). */
const NEAR = 4
/** @typedef {ReturnType<typeof groundOf>} Ground */

/**
 * The renderer's own frame at a texel (the gradients of the picture's coordinates along the skin, both shortened by the
 * longer one), as what turns a lean of the normal into slopes. Null where the picture has no width on the body.
 * @param {Ground} ground @param {number} i @param {any} n the thinned mesh's normal there
 */
function frame({ x, y }, i, n) {
  const flat = (/** @type {any} */ v) => {
    const up = v[i * 3] * n[0] + v[i * 3 + 1] * n[1] + v[i * 3 + 2] * n[2]
    return /** @type {[number, number, number]} */ ([v[i * 3] - n[0] * up, v[i * 3 + 1] - n[1] * up, v[i * 3 + 2] - n[2] * up])
  }
  const [px, py] = [flat(x), flat(y)]
  const long = longer(px, py)
  return long ? { px, py, long } : null
}
/**
 * How fast the picture runs along the skin (texels a unit) on the axis where it runs faster: the renderer shortens both by
 * this one. 0 where the picture has no width on the body. @param {any} px a texel's step to the right @param {any} py and down
 */
function longer(px, py) {
  const [xx, yy, xy] = [dot(px, px), dot(py, py), dot(px, py)]
  const area = xx * yy - xy * xy
  return area <= xx * yy * 0.02 || area <= 0 ? 0 : Math.sqrt(Math.max(xx, yy) / area)
}
/** @param {any} a @param {any} b */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/**
 * The shape the thinning took away: how the source's skin leans against the thinned one's at the same place of the picture.
 * With `turned` (arms raised for the skeleton) a wide patch around tells how the whole of it was turned, and that is no relief.
 * @param {Ground} ground
 * @param {any} normals of the thinned mesh, a texel each (`placesOf` with the normals)
 * @param {Ground} before of the source
 * @param {any} sourceNormals
 * @param {boolean} turned
 * @returns {Slopes}
 */
export function shapeLost(ground, normals, before, sourceNormals, turned) {
  const { size } = ground
  const at = floats(size * size * 2)
  for (let i = 0; i < size * size; i++) {
    const n = unit([normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]])
    const was = unit([sourceNormals[i * 3], sourceNormals[i * 3 + 1], sourceNormals[i * 3 + 2]])
    const own = n && was && frame(ground, i, n)
    if (!own) continue
    const now = turned ? turnedAs(i, was, ground, normals, before, sourceNormals) : was
    const up = now ? dot(now, n) : 0
    // (leaning further, it is less and less likely this skin and not a lid over a fold or a wall's other side: cut off at
    // a line, a fold thinned away stands there as dark blots)
    const share = Math.min(1, Math.max(0, (up - OTHER) / (OWN - OTHER)))
    if (!share) continue
    at[i * 2] = (dot(now, own.px) / up) * own.long * share
    at[i * 2 + 1] = (-dot(now, own.py) / up) * own.long * share
  }
  return { size, at }
}

/** The source leans against the thinned skin so much (the cosine) where it is certainly another skin, and the same one. */
const [OTHER, OWN] = [0.7, 0.92]

/**
 * A direction of the source turned as the patch round a texel was turned. Null: nothing to tell it by.
 * @param {number} i @param {any} was @param {Ground} ground @param {any} normals @param {Ground} before @param {any} sourceNormals
 */
function turnedAs(i, was, { size, joined, x }, normals, before, sourceNormals) {
  const patch = Math.max(4, Math.round((size * PATCH) / 1024))
  const stride = Math.max(1, Math.round(patch / 4))
  const [cx, cy] = [i % size, Math.floor(i / size)]
  // the same texels of both, so the sums differ by the turn alone
  /** @type {any} */
  const [n0, n1, x0, x1] = [0, 0, 0, 0].map(() => [0, 0, 0])
  for (let dy = -patch; dy <= patch; dy += stride)
    for (let dx = -patch; dx <= patch; dx += stride) {
      const [qx, qy] = [cx + dx, cy + dy]
      const j = qy * size + qx
      if (qx < 0 || qy < 0 || qx >= size || qy >= size || !joined(i, j, Math.max(1, Math.hypot(dx, dy) / 2))) continue
      if (Number.isNaN(sourceNormals[j * 3]) || Number.isNaN(normals[j * 3])) continue
      for (let k = 0; k < 3; k++) {
        n0[k] += sourceNormals[j * 3 + k]
        n1[k] += normals[j * 3 + k]
        x0[k] += before.x[j * 3 + k]
        x1[k] += x[j * 3 + k]
      }
    }
  const [a, b] = [basis(n0, x0), basis(n1, x1)]
  if (!a || !b) return null
  const now = [0, 0, 0]
  for (let e = 0; e < 3; e++) for (let k = 0; k < 3; k++) now[k] = /** @type {number} */ (now[k]) + dot(a[e], was) * /** @type {any} */ (b[e])[k]
  return now
}
/** Half the side of a patch a turn is taken from (texels of a picture of 1024). */
const PATCH = 48
/** @param {any} v @returns {[number, number, number] | null} */
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2])
  return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : null
}
/** Three directions told by a normal and a way along the skin. @param {any} n @param {any} x */
const basis = (n, x) => {
  const up = unit(n)
  if (!up) return null
  const d = dot(x, up)
  const side = unit([x[0] - up[0] * d, x[1] - up[1] * d, x[2] - up[2] * d])
  if (!side) return null
  const [a, b] = /** @type {any} */ ([up, side])
  return [a, b, [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]]
}

/**
 * The slopes a normal map says, a mean of its texels where it is larger than `size`.
 * @param {Picture} relief @param {number} size @returns {Slopes}
 */
export function slopesOf({ size: from, data }, size) {
  const at = floats(size * size * 2)
  const times = from / size
  if (!Number.isInteger(times)) throw new Error(`slopes: a relief of ${from} for a picture of ${size}`)
  const [flatX, flatY] = [flatByte(data, 0), flatByte(data, 1)]
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let [sx, sy, sz] = [0, 0, 0]
      for (let dy = 0; dy < times; dy++)
        for (let dx = 0; dx < times; dx++) {
          const o = ((y * times + dy) * from + x * times + dx) * 4
          sx += data[o] - flatX
          sy += data[o + 1] - flatY
          sz += Math.max(1, data[o + 2] - LEVEL)
        }
      at[(y * size + x) * 2] = sx / sz
      at[(y * size + x) * 2 + 1] = sy / sz
    }
  return { size, at }
}
/** The byte that means flat. */
const LEVEL = 128
/** Whether a picture says flat by 127 or by 128 (both are used): made strong, half a step would lean the whole of it. @param {any} data @param {number} channel */
const flatByte = (data, channel) => {
  /** @type {[number, number]} */
  const count = [0, 0]
  for (let o = channel; o < data.length; o += 4) if (data[o] === LEVEL - 1 || data[o] === LEVEL) count[data[o] === LEVEL ? 1 : 0]++
  return count[0] > count[1] ? LEVEL - 1 : LEVEL
}

/**
 * Two faint reliefs as one, without the noise of either: what hardly leans is nothing.
 * @param {Slopes} own the source's @param {Slopes} lines of the colour picture
 * @param {any} edges of its patches of paint, where the source's counts the less @returns {Slopes}
 */
export function detailOf(own, lines, edges) {
  const at = floats(own.at.length)
  for (const [from, share] of /** @type {const} */ ([
    [/** @type {any} */ (own.at), 1],
    [/** @type {any} */ (lines.at), LINES],
  ]))
    for (let i = 0; i < at.length; i += 2) {
      const square = from[i] ** 2 + from[i + 1] ** 2
      const keep = (share * square * (from === own.at ? 1 - edges[i / 2] : 1)) / (square + NOISE ** 2)
      at[i] += from[i] * keep
      at[i + 1] += from[i + 1] * keep
    }
  return { size: own.size, at }
}
/** Lines of the picture against the source's own relief, and a slope that is only noise of its bytes. */
const [LINES, NOISE] = [0.7, 0.007]

/**
 * Fine lines painted on the skin, as slopes: a line darker than both its sides is a groove, a lighter one a thread. The
 * edge of a patch of paint is neither (it is light on one side only), and a line of another hue is painted, not cut.
 * `edges` tells where such a patch ends (0…1): the source's relief takes paint for a thing lying on the cloth, too.
 * @param {Picture} color @param {Ground} ground @returns {{ lines: Slopes, edges: any }}
 */
export function linesOf({ size, data }, ground) {
  const { places, joined } = ground
  const count = size * size
  const wide = Math.max(1, Math.round((size * LINE) / 1024))
  const [light, hueR, hueB] = [floats(count), floats(count), floats(count)]
  for (let i = 0; i < count; i++) {
    const [r, g, b] = [data[i * 4] + 4, data[i * 4 + 1] + 4, data[i * 4 + 2] + 4]
    const sum = r + g + b
    light[i] = Math.log(0.3 * r + 0.59 * g + 0.11 * b)
    hueR[i] = r / sum
    hueB[i] = b / sum
  }
  /** Every texel from those round it on its own piece. @param {number} radius @param {(i: number, near: any, n: number) => number} what */
  const around = (radius, what) => {
    const out = floats(count)
    const near = new Int32Array((2 * radius + 1) ** 2)
    for (let i = 0; i < count; i++) {
      if (Number.isNaN(places[i * 3])) continue
      const [cx, cy] = [i % size, Math.floor(i / size)]
      let n = 0
      for (let dy = -radius; dy <= radius; dy++)
        for (let dx = -radius; dx <= radius; dx++) {
          const [x, y] = [cx + dx, cy + dy]
          if (dx * dx + dy * dy > radius * radius + 0.5 || x < 0 || y < 0 || x >= size || y >= size) continue
          const j = y * size + x
          if (joined(i, j, Math.max(1, Math.hypot(dx, dy)))) near[n++] = j
        }
      out[i] = what(i, near, n)
    }
    return out
  }
  /** @param {any} v */
  const mean = (v) => (/** @type {number} */ _, /** @type {any} */ near, /** @type {number} */ n) => {
    let sum = 0
    for (let k = 0; k < n; k++) sum += v[near[k]]
    return sum / n
  }
  /** @param {any} v @param {(a: number, b: number) => number} pick */
  const most = (v, pick) => (/** @type {number} */ i, /** @type {any} */ near, /** @type {number} */ n) => {
    let m = v[i]
    for (let k = 0; k < n; k++) m = pick(m, v[near[k]])
    return m
  }
  const calm = around(1, mean(light))
  // the grooves filled up, and the threads worn off
  const filled = around(wide, most(around(wide, most(calm, Math.max)), Math.min))
  const worn = around(wide, most(around(wide, most(calm, Math.min)), Math.max))
  const [r0, b0] = [around(wide, mean(hueR)), around(wide, mean(hueB))]
  const mixed = around(wide, (i, near, n) => {
    let sum = 0
    for (let k = 0; k < n; k++) sum += (hueR[near[k]] - r0[i]) ** 2 + (hueB[near[k]] - b0[i]) ** 2
    return sum / n
  })
  const [lightest, darkest] = [around(wide, most(calm, Math.max)), around(wide, most(calm, Math.min))]
  const [height, edges] = [floats(count), floats(count)]
  for (let i = 0; i < count; i++) {
    height[i] = (2 * calm[i] - filled[i] - worn[i]) * Math.exp(-mixed[i] / ONE_PAINT ** 2)
    const play = lightest[i] - darkest[i]
    // (a stitch or a groove is gone once filled or worn; the end of a patch stays)
    if (play > 0) edges[i] = Math.min(1, play / PATCH_PLAY) * Math.max(0, 1 - (2 * (filled[i] - worn[i])) / play)
  }
  return { lines: slopesOfHeight(height, ground), edges }
}
/** So much play of light (its logarithm) between two paints is certainly two paints. */
const PATCH_PLAY = 0.25
/** The widest line there is (half of it, texels of a picture of 1024). */
const LINE = 4
/** So much play of hue is still one paint in light and shade. */
const ONE_PAINT = 0.025

/**
 * A height (in steps of a texel) as slopes: with the light from the left, the left side of a bump is the bright one.
 * Both ways by one scale, the renderer's own (`longer`): on a stretched piece it is not each way's own.
 * @param {any} height @param {Ground} ground @returns {Slopes}
 */
function slopesOfHeight(height, { size, places, joined, x, y, step }) {
  const at = floats(size * size * 2)
  for (let i = 0; i < size * size; i++) {
    if (Number.isNaN(places[i * 3])) continue
    const long = longer(x.subarray(i * 3, i * 3 + 3), y.subarray(i * 3, i * 3 + 3))
    if (!long) continue
    for (const [k, way, there] of /** @type {const} */ ([
      [0, 1, i % size],
      [1, size, Math.floor(i / size)],
    ])) {
      const before = there > 0 && joined(i, i - way) ? i - way : i
      const after = there < size - 1 && joined(i, i + way) ? i + way : i
      if (before === after) continue
      const rise = ((height[after] - height[before]) * way * step * long) / (after - before)
      at[i * 2 + k] = k === 0 ? -rise : rise
    }
  }
  return { size, at }
}

/**
 * How much of a found line counts so near a piece's border (0 at it, 1 a few texels in): what lies there is the border of the
 * picture, not of the thing, and made strong it would show as a scar on the skin.
 * @param {Ground} ground
 */
export function insideOf({ size, places, joined }) {
  const count = size * size
  const wide = Math.max(2, Math.round((size * BORDER) / 1024))
  const off = floats(count)
  for (let i = 0; i < count; i++) {
    const [x, y] = [i % size, Math.floor(i / size)]
    const inside = x > 0 && y > 0 && x < size - 1 && y < size - 1 && [i - 1, i + 1, i - size, i + size].every((j) => joined(i, j))
    off[i] = !Number.isNaN(places[i * 3]) && inside ? wide : 0
  }
  for (let r = 1; r < wide; r++)
    for (let i = size; i < count - size; i++) if (off[i] === wide && [i - 1, i + 1, i - size, i + size].some((j) => off[j] === r - 1)) off[i] = r
  return off.map((/** @type {number} */ v) => v / wide)
}
/** Texels of a picture of 1024. */
const BORDER = 5

/** A value from 0 to 1 for a place in space, the same every time; smooth between whole numbers. @param {number} x @param {number} y @param {number} z */
function noise(x, y, z) {
  const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)]
  const [fx, fy, fz] = [x - ix, y - iy, z - iz].map((t) => t * t * (3 - 2 * t))
  let sum = 0
  for (let c = 0; c < 8; c++) {
    const [dx, dy, dz] = [c & 1, (c >> 1) & 1, c >> 2]
    let h = Math.imul(ix + dx, 374761393) ^ Math.imul(iy + dy, 668265263) ^ Math.imul(iz + dz, 1274126177)
    h = Math.imul(h ^ (h >>> 13), 1103515245)
    const share =
      (dx ? /** @type {number} */ (fx) : 1 - /** @type {number} */ (fx)) *
      (dy ? /** @type {number} */ (fy) : 1 - /** @type {number} */ (fy)) *
      (dz ? /** @type {number} */ (fz) : 1 - /** @type {number} */ (fz))
    sum += (((h ^ (h >>> 16)) >>> 0) / 4294967295) * share
  }
  return sum
}

/**
 * The grain of the stuff itself, for what the pictures leave blank: strands down the fur; soft dents in cloth, with threads on
 * the slant where the picture is fine enough for them; dents and pores in leather. It lies in space, not in the picture, so
 * it runs on over the borders of its pieces.
 * @param {Ground} ground
 * @param {any} normals a texel each
 * @param {(texel: number) => 'strands' | 'threads' | 'pores' | null} stuff
 * @returns {Slopes}
 */
export function grainOf(ground, normals, stuff) {
  const count = ground.size ** 2
  const of = Array.from({ length: count }, (_, i) => (Number.isNaN(ground.places[i * 3]) ? null : stuff(i)))
  const at = floats(count * 2)
  // (each lies on the whole of the skin, and shows where it is: side by side their heights would make a step at every border)
  for (const is of new Set(of)) {
    if (!is) continue
    const own = /** @type {any} */ (slopesOfHeight(heightOf(is, ground, normals), ground).at)
    of.forEach((other, i) => other === is && at.set(own.subarray(i * 2, i * 2 + 2), i * 2))
  }
  return { size: ground.size, at }
}

/** The grain of one stuff as a height, a texel each. @param {'strands' | 'threads' | 'pores'} is @param {Ground} ground @param {any} normals */
function heightOf(is, { size, places, step }, normals) {
  const height = floats(size * size)
  const fine = 1 / (step * GRAIN)
  const threads = size >= THREADS_FROM ? 1 : 0
  for (let i = 0; i < size * size; i++) {
    if (Number.isNaN(places[i * 3])) continue
    const [x, y, z] = [places[i * 3], places[i * 3 + 1], places[i * 3 + 2]]
    if (is === 'strands') {
      // (they lean this way and that in tufts; on top of a head they run forward)
      const lean = (noise(x * 11, y * 11, z * 11) - 0.5) * 0.03
      const above = Math.min(1, Math.max(0, normals[i * 3 + 1] * 2.5 - 1.2))
      const strand = (/** @type {number} */ from) => {
        const [a, b, c] = [(x + lean) * fine + from, y * fine + from, (z + lean) * fine + from]
        return noise(a, b * STRAND, c) * (1 - above) + (above && noise(a, b, c * STRAND) * above)
      }
      height[i] = Math.max(strand(0), strand(31.4))
      continue
    }
    height[i] = noise(x * DENTS, y * DENTS, z * DENTS) / (DENTS * step) / 2.5
    if (is === 'pores') height[i] += noise(x * fine, y * fine, z * fine) * 0.5
    else if (threads) {
      const [a, b, c] = [normals[i * 3] ** 4, normals[i * 3 + 1] ** 4, normals[i * 3 + 2] ** 4]
      const turn = (2 * Math.PI * fine) / THREAD
      const slant = (Math.sin((z + y) * turn) * a + Math.sin((x + z) * turn) * b + Math.sin((x + y) * turn) * c) / (a + b + c || 1)
      height[i] += slant * 0.25 * noise(x * 25, y * 25, z * 25)
    }
  }
  return height
}
/** A grain of the finest stuff (texels), how much a strand is drawn out, a thread's width in grains, and dents along a unit of the file. */
const [GRAIN, STRAND, THREAD, DENTS] = [2.6, 0.25, 1.7, 15]
/** A smaller picture has too few texels for a thread. */
const THREADS_FROM = 1024

/** How far a slope leans, in degrees. @param {number} x @param {number} y */
export const tilt = (x, y) => (Math.atan(Math.hypot(x, y)) * 180) / Math.PI

/** Nothing leans further than this: a steeper slope is squeezed under it. */
const STEEPEST = 1.1
/** @param {number} long */
const squeezed = (long) => (long > 0 ? (STEEPEST * Math.tanh(long / STEEPEST)) / long : 1)

/** The found detail is made at most so many times stronger: from there on it would be noise. */
const STRONGEST = 9

/**
 * The relief put together: the lost shape as it is, the found detail so strong that each kind of surface leans as much on
 * the mean as its goal says (degrees), and where even the strongest is not enough, the grain of the stuff for the rest.
 * A kind without a goal keeps the detail as it is and nothing else.
 * @param {object} of
 * @param {Slopes} of.shape
 * @param {Slopes} of.detail
 * @param {Slopes} of.grain
 * @param {Int8Array} of.kinds of every texel (-1: free ground, nothing there)
 * @param {ReadonlyMap<number, number>} of.goals by kind
 * @param {any} of.calm how much of the relief a texel keeps (0: smooth); the mean is taken where it is 1
 * @returns {{ slopes: Slopes, strength: Map<number, { detail: number, grain: number }> }}
 */
export function compose({ shape, detail, grain, kinds, goals, calm }) {
  const { size } = shape
  const at = floats(size * size * 2)
  /** @type {any} */
  const [s, d, g] = [shape.at, detail.at, grain.at]
  const strength = new Map()
  const present = new Set(kinds)
  present.delete(-1)
  for (const kind of present) {
    /** @type {any} */
    const mine = []
    for (let i = 0; i < kinds.length; i++) if (kinds[i] === kind) mine.push(i)
    const goal = goals.get(kind) ?? 0
    /** Lays the slopes; their mean tilt. @param {number} form @param {number} fine @param {number} own */
    const lay = (form, fine, own) => {
      let [sum, n] = [0, 0]
      for (const i of mine) {
        const x = s[i * 2] * form + d[i * 2] * fine + g[i * 2] * own
        const y = s[i * 2 + 1] * form + d[i * 2 + 1] * fine + g[i * 2 + 1] * own
        const keep = squeezed(Math.hypot(x, y)) * calm[i]
        at[i * 2] = x * keep
        at[i * 2 + 1] = y * keep
        if (calm[i] < 1) continue
        sum += tilt(x * keep, y * keep)
        n++
      }
      return n ? sum / n : goal
    }
    if (!goal) {
      lay(0, 1, 0)
      strength.set(kind, { detail: 1, grain: 0 })
      continue
    }
    /** The least strength up to `most` that reaches the goal. @param {(v: number) => number} leans @param {number} most */
    const solve = (leans, most) => {
      let [low, high] = [0, most]
      if (leans(high) < goal) return high
      for (let k = 0; k < 12; k++) {
        const v = (low + high) / 2
        if (leans(v) < goal) low = v
        else high = v
      }
      return high
    }
    const fine = solve((v) => lay(1, v, 0), STRONGEST)
    const own = fine < STRONGEST ? 0 : solve((v) => lay(1, fine, v), 4)
    lay(1, fine, own)
    strength.set(kind, { detail: fine, grain: own })
  }
  return { slopes: { size, at }, strength }
}

/** Slopes as a normal map (its free ground is flat). @param {Slopes} slopes @returns {Picture} */
export function reliefOf({ size, at }) {
  /** @type {any} */
  const data = new Uint8ClampedArray(size * size * 4)
  /** @type {any} */
  const from = at
  for (let i = 0; i < size * size; i++) {
    const [x, y] = [from[i * 2], from[i * 2 + 1]]
    const long = Math.hypot(x, y, 1)
    data.set([LEVEL + (x / long) * 127, LEVEL + (y / long) * 127, LEVEL + 127 / long, 255], i * 4)
  }
  return { size, data }
}
