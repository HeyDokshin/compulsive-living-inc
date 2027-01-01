// Where the head of a character comes off (`skinned.neck`), for another to have it:
// node tools/models/neck_ring.mjs content/<pack>/models/<key>.glb …
// Prints the line for the model in content/<pack>/models.json5. Both files of a character share it: ask for the full one.
// The collar is what of the clothes hangs together with the trunk, as the game tells clothes from skin, fur and hair
// (`surfaces`); the head is what is left over it. In each of 24 directions round the neck the edge between them is fitted
// with a point and a slope. `--band=cloth,1.05`: what is of this over that height is the head's, though it touches the collar
// (a hair band). `wrong` is the share of the skin near the neck that lies on the wrong side of the edge: over 1 % look at it.
// `lining` is not found here: if the head on another's body has a strip of its old collar under the jaw, add `lining: 0.04` (so
// far over the edge the collar goes on inwards) by eye; tests/engine/models/neck-cut.test.ts tells whose head needs it.
// The character must have clothes round the neck, and one skin: a head that is a piece of its own has no edge to find.
import { readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import JSON5 from 'json5'
import { KINDS, kindFinder } from '../../src/engine/models/skinKinds.ts'
import { open, packedPicture, unpack } from './pictures.mjs'
import { boneNames, readSkin } from './skin_glb.mjs'

const SECTORS = 24
const BARE = KINDS.indexOf('hair')
/** Kinds are read from a copy of the picture this large, as the game does (`skinKinds.ts`). */
const SAMPLED = 256
/** So far under and over the bone of the head (the file's units) things are the trunk's and the head's for sure. */
const TRUNK = 0.35
const HEAD = 0.3
/** Passes that even the edge out: a notch in it is a notch in a collar. */
const EVEN = 2

/** @typedef {[r: number, y: number, slope: number]} Edge */
/** @typedef {{ z: number, ring: Edge[], wrong: number }} Found */

/**
 * @param {{ position: number[], index: number[] }} skin
 * @param {(vertex: number) => boolean} bare is it skin, fur or hair there @param {number} level how high the bone of the head is
 * @returns {Found}
 */
export function ringOf({ position, index }, bare, level) {
  const count = position.length / 3
  const at = (/** @type {number} */ i, /** @type {number} */ k) => /** @type {number} */ (position[i * 3 + k])
  // corners in one place are one spot
  const names = new Map()
  const spot = Array.from({ length: count }, (_, i) => {
    const key = [0, 1, 2].map((k) => Math.round(at(i, k) * 1e4)).join()
    if (!names.has(key)) names.set(key, i)
    return names.get(key)
  })
  /** @type {Map<number, Set<number>>} */
  const beside = new Map(names.values().map((/** @type {number} */ i) => [i, new Set()]))
  /** @type {[number, number, number][]} */
  const faces = []
  for (let i = 0; i < index.length; i += 3) {
    const face = /** @type {[number, number, number]} */ ([0, 1, 2].map((k) => spot[/** @type {number} */ (index[i + k])]))
    faces.push(face)
    for (const a of face) for (const b of face) if (a !== b) beside.get(a)?.add(b)
  }
  // what is bare, without specks
  let soft = new Map([...beside.keys()].map((i) => [i, Number(bare(i))]))
  for (let n = 0; n < 3; n++)
    soft = new Map([...beside].map(([i, near]) => [i, [...near].reduce((sum, j) => sum + (soft.get(j) ?? 0), 2 * (soft.get(i) ?? 0)) / (near.size + 2)]))
  const flood = (/** @type {(i: number) => boolean} */ from, /** @type {(i: number) => boolean} */ through) => {
    const on = new Set([...beside.keys()].filter((i) => from(i) && through(i)))
    for (const i of on) for (const j of beside.get(i) ?? []) if (through(j)) on.add(j)
    return on
  }
  const clothes = flood(
    (i) => at(i, 1) < level - TRUNK && at(i, 1) > 0.3,
    (i) => (soft.get(i) ?? 0) <= 0.5,
  )
  const head = flood(
    (i) => at(i, 1) > level + HEAD,
    (i) => !clothes.has(i) && at(i, 1) > level - TRUNK,
  )

  const pieces = faces.map((face) => {
    const [a, b, c] = /** @type {[number, number, number][]} */ (face.map((i) => [at(i, 0), at(i, 1), at(i, 2)]))
    const [u, v] = [b, c].map((p) => p.map((x, k) => x - /** @type {number} */ (a[k])))
    const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2
    return { x: (a[0] + b[0] + c[0]) / 3, y: (a[1] + b[1] + c[1]) / 3, z: (a[2] + b[2] + c[2]) / 3, area, head: face.filter((i) => head.has(i)).length > 1 }
  })
  /** @type {Map<string, boolean>} */
  const sides = new Map()
  /** @type {[number, number, number][]} */
  const edge = []
  faces.forEach((face, i) => {
    const mine = /** @type {{ head: boolean }} */ (pieces[i]).head
    face.forEach((a, k) => {
      const b = /** @type {number} */ (face[(k + 1) % 3])
      const other = sides.get(`${b},${a}`)
      if (other !== undefined && other !== mine) edge.push([(at(a, 0) + at(b, 0)) / 2, (at(a, 1) + at(b, 1)) / 2, (at(a, 2) + at(b, 2)) / 2])
      sides.set(`${a},${b}`, mine)
    })
  })
  const near = edge.filter((p) => Math.abs(p[1] - level) < TRUNK)
  if (near.length < SECTORS) throw new Error('no edge of a collar found')
  const z = (Math.min(...near.map((p) => p[2])) + Math.max(...near.map((p) => p[2]))) / 2
  const way = (/** @type {number} */ x, /** @type {number} */ depth) => (Math.atan2(x, depth - z) / (Math.PI * 2)) * SECTORS
  const apart = (/** @type {number} */ a, /** @type {number} */ i) => Math.abs(((((a - i) % SECTORS) + SECTORS * 1.5) % SECTORS) - SECTORS / 2)
  const ring = Array.from({ length: SECTORS }, (_, i) => {
    const here = near.filter((p) => apart(way(p[0], p[2]), i) < 0.8)
    if (!here.length) return null
    const y = middle(here.map((p) => p[1]))
    const same = here.filter((p) => Math.abs(p[1] - y) < 0.12)
    const from = /** @type {const} */ ([middle(same.map((p) => Math.hypot(p[0], p[2] - z))), middle(same.map((p) => p[1]))])
    return fit(
      from,
      pieces.flatMap((t) => {
        if (apart(way(t.x, t.z), i) > 0.7) return []
        const r = Math.hypot(t.x, t.z - z)
        const off = Math.hypot(r - from[0], t.y - from[1])
        return off < 0.4 ? [{ r, y: t.y, head: t.head, much: t.area * Math.exp(-off / 0.06) }] : []
      }),
    )
  })
  const whole = even(ring.map((e, i) => e ?? between(ring, i)))
  let [wrong, all] = [0, 0]
  for (const t of pieces) {
    if (Math.abs(t.y - level) > 0.4) continue
    const a = (way(t.x, t.z) + SECTORS) % SECTORS
    const [from, to] = [whole[Math.floor(a) % SECTORS], whole[(Math.floor(a) + 1) % SECTORS]]
    const here = /** @type {Edge} */ (from?.map((v, k) => v + /** @type {Edge} */ (to[k] - v) * (a % 1)))
    all += t.area
    if (over(here, Math.hypot(t.x, t.z - z), t.y) > 0 !== t.head) wrong += t.area
  }
  return { z, ring: whole, wrong: wrong / all }
}

const middle = (/** @type {number[]} */ of) => /** @type {number} */ (of.toSorted((a, b) => a - b)[of.length >> 1])

/** How far over the edge a spot is (`overCollar` of src/engine/models/neckCut.ts in one direction). @param {Edge} edge @param {number} r @param {number} y */
function over([at, high, slope], r, y) {
  const out = r - at
  const a = (slope * Math.PI) / 180
  return out <= 0 ? y - high : (y - high) * Math.cos(a) - out * Math.sin(a)
}

/**
 * The edge near `from` that leaves the least skin on its wrong side.
 * @param {readonly [number, number]} from @param {{ r: number, y: number, head: boolean, much: number }[]} pieces @returns {Edge}
 */
function fit([r, y], pieces) {
  /** @type {Edge} */
  let best = [r, y, 0]
  let least = Infinity
  for (let up = -10; up <= 10; up++)
    for (let out = -5; out <= 5; out++)
      for (let slope = -60; slope <= 80; slope += 5) {
        /** @type {Edge} */
        const edge = [r + out * 0.01, y + up * 0.005, slope]
        // (as good as another: the one nearest to where it was seen)
        let sum = 4e-6 * (Math.abs(up) / 2 + Math.abs(out)) + 1.7e-7 * Math.abs(slope)
        for (const p of pieces) if (over(edge, p.r, p.y) > 0 !== p.head) sum += p.much
        if (sum < least) [least, best] = [sum, edge]
      }
  return best
}

/** An edge where none was seen: between those beside it. @param {(Edge | null)[]} ring @param {number} i @returns {Edge} */
function between(ring, i) {
  const n = ring.length
  let [a, b] = [1, 1]
  while (!ring[(i + a) % n]) a++
  while (!ring[(i - b + n) % n]) b++
  const [next, last] = /** @type {[Edge, Edge]} */ ([ring[(i + a) % n], ring[(i - b + n) % n]])
  return /** @type {Edge} */ (last.map((v, k) => v + /** @type {number} */ ((next[k] - v) * b) / (a + b)))
}

/** @param {Edge[]} ring @returns {Edge[]} */
function even(ring) {
  let now = ring
  for (let n = 0; n < EVEN; n++) {
    const old = now
    const at = (/** @type {number} */ i, /** @type {number} */ k) => /** @type {number} */ (old[(i + old.length) % old.length]?.[k])
    now = old.map((e, i) => /** @type {Edge} */ (e.map((v, k) => (at(i - 1, k) + 2 * v + at(i + 1, k)) / 4)))
  }
  return now
}

/** The line for models.json5. @param {Found} found */
const lineOf = ({ z, ring }) => {
  const rows = [0, 8, 16].map((i) =>
    ring
      .slice(i, i + 8)
      .map(([r, y, slope]) => `[${+r.toFixed(3)}, ${+y.toFixed(3)}, ${Math.round(slope) || 0}]`)
      .join(', '),
  )
  return `    neck: { z: ${+z.toFixed(3)}, ring: [\n${rows.map((r) => `      ${r},\n`).join('')}    ] },`
}

/** @param {string[]} paths @param {string | undefined} band */
async function main(paths, band) {
  const { chromium } = await import('@playwright/test')
  const browser = await chromium.launch()
  const [stuff, from] = band?.split(',') ?? []
  try {
    const page = await browser.newPage()
    for (const path of paths) {
      const pack = dirname(dirname(resolve(path)))
      const id = `${basename(pack)}:${basename(path, '.glb')}`
      const file = readFileSync(path)
      const skinned = JSON5.parse(readFileSync(join(pack, 'models.json5'), 'utf8')).find((/** @type {any} */ m) => m.id === id)?.skinned
      if (!skinned?.surfaces) throw new Error(`neck_ring: no \`surfaces\` of ${id} in ${pack}/models.json5`)
      const skin = readSkin(file)
      const { position, uv, joints, weights } = skin
      const pictures = open(file)
      const { size, data } = await unpack(page, packedPicture(pictures, pictures.color))
      const find = kindFinder(skinned.surfaces)
      const block = size / SAMPLED
      const kinds = Array.from({ length: position.length / 3 }, (_, i) => {
        const [x0, y0] = [0, 1].map((k) => Math.min(SAMPLED - 1, Math.max(0, Math.floor(/** @type {number} */ (uv[i * 2 + k]) * SAMPLED))) * block)
        const sum = [0, 0, 0]
        for (let y = y0; y < y0 + block; y++) for (let x = x0; x < x0 + block; x++) for (let k = 0; k < 3; k++) sum[k] += data[(y * size + x) * 4 + k]
        const [r, g, b] = sum.map((v) => v / block ** 2)
        return find(r, g, b, position[i * 3 + 1], position[i * 3], position[i * 3 + 2])
      })
      const bare = (/** @type {number} */ i) => {
        const kind = /** @type {number} */ (kinds[i])
        return (kind >= 0 && kind <= BARE) || (KINDS[kind] === stuff && /** @type {number} */ (position[i * 3 + 1]) > Number(from))
      }
      const found = ringOf(skin, bare, levelOf(position, joints, weights, boneNames(file)))
      console.log(`${id}: wrong ${(found.wrong * 100).toFixed(1)} %\n${lineOf(found)}`)
    }
  } finally {
    await browser.close()
  }
}

/** How high the head begins: where skin is held by its bone and by the neck's alike. @param {number[]} position @param {number[]} joints @param {number[]} weights @param {string[]} names */
function levelOf(position, joints, weights, names) {
  const [head, neck] = [names.findIndex((n) => /^spine\.?005$/.test(n)), names.findIndex((n) => /^spine\.?004$/.test(n))]
  /** @type {number[]} */
  const at = []
  for (let i = 0; i * 4 < joints.length; i++) {
    const share = (/** @type {number} */ bone) =>
      [0, 1, 2, 3].reduce((sum, c) => sum + (joints[i * 4 + c] === bone ? /** @type {number} */ (weights[i * 4 + c]) : 0), 0)
    if (share(head) > 0.3 && share(neck) > 0.3) at.push(/** @type {number} */ (position[i * 3 + 1]))
  }
  return middle(at)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { band: { type: 'string' } } })
  if (!positionals.length) throw new Error('usage: node tools/models/neck_ring.mjs [--band=cloth,1.05] content/<pack>/models/<key>.glb …')
  await main(positionals, values.band)
}
