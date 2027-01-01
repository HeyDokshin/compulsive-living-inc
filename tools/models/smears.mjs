// Triangles of a thinned mesh that lie across unrelated pieces of the picture, given a piece of their own (for close_seams.mjs).
// A thick coat of quills is thousands of scraps of the picture: thinned, a triangle's corners come from different ones, and
// what lies between them in the picture (a sleeve, a cheek) shows on it as stripes.

import { PARTS } from './seams.mjs'
import { placesOf } from './texels.mjs'

/** @typedef {import('./seams.mjs').Skin} Skin */

/** Texels a side of the picture that says what lies where. */
const SIZE = 1024
/** What shows on a triangle comes from so near at most (the file's units), or from as near as this share of its longest side. */
const NEAR = 0.03
const SHARE = 0.5
/** Where on a triangle it is looked at. */
const LOOKS = [
  [1 / 3, 1 / 3, 1 / 3],
  [0.5, 0.5, 0],
  [0, 0.5, 0.5],
  [0.5, 0, 0.5],
  [0.7, 0.15, 0.15],
  [0.15, 0.7, 0.15],
  [0.15, 0.15, 0.7],
]
/** The picture of the place a triangle lies on is laid on it whole, or so much smaller (nothing: one spot of it). */
const SMALLER = [1, 0.5, 0.25, 0.1, 0]
/** Side of the cubes in which the nearest triangle is looked for. */
const CELL = 0.05

/** What the file's own picture shows where. @param {Skin} full the mesh the picture was made for */
export const mapOf = (full) => placesOf(full, SIZE)

/**
 * The triangles that show another part of the character than they lie on.
 * @param {Skin} skin @param {any} map from `mapOf`
 * @returns {number[]} where each starts in the index
 */
export function smears(skin, map) {
  /** @type {number[]} */
  const out = []
  for (let t = 0; t < skin.index.length; t += 3) {
    const corners = skin.index.slice(t, t + 3)
    if (
      !shows(
        corners.map((i) => pointOf(skin, i)),
        corners.map((i) => skin.uv.slice(i * 2, i * 2 + 2)),
        map,
      )
    )
      out.push(t)
  }
  return out
}

/**
 * Give each such triangle the picture of the place it lies on. No corner moves; those of these triangles are doubled.
 * @param {Skin} skin changed in place
 * @param {Skin} full the mesh the picture was made for
 * @returns {number} how many there were
 */
export function unsmear(skin, full) {
  const map = mapOf(full)
  // (its own triangles are as they were drawn: the smallest are finer than a texel and seem to show what is beside them)
  const own = new Set()
  for (let t = 0; t < full.index.length; t += 3)
    own.add(
      full.index
        .slice(t, t + 3)
        .sort()
        .join(),
    )
  const found = smears(skin, map).filter(
    (t) =>
      !own.has(
        skin.index
          .slice(t, t + 3)
          .sort()
          .join(),
      ),
  )
  const nearest = finder(full)
  for (const t of found) {
    const points = skin.index.slice(t, t + 3).map((i) => pointOf(skin, i))
    const middle = [0, 1, 2].map((k) => points.reduce((s, p) => s + at(p, k) / 3, 0))
    const { uv, along } = nearest(middle, facing(points))
    const laid = SMALLER.map((much) => points.map((p) => along(p.map((v, k) => (v - at(middle, k)) * much)).map((d, k) => at(uv, k) + d)))
    const best = laid.find((corners) => shows(points, corners, map)) ?? /** @type {number[][]} */ (laid.at(-1))
    best.forEach((corner, k) => {
      const from = at(skin.index, t + k)
      const next = skin.position.length / 3
      for (const [part, size] of PARTS) skin[part].push(...(part === 'uv' ? corner : skin[part].slice(from * size, (from + 1) * size)))
      skin.index[t + k] = next
    })
  }
  return found.length
}

/** Whether the picture between these corners is of the place they are at. @param {number[][]} points @param {number[][]} corners @param {any} map */
function shows(points, corners, map) {
  const long = Math.max(...points.map((p, k) => far(p, /** @type {number[]} */ (points[(k + 1) % 3]))))
  const reach = Math.max(NEAR, long * SHARE)
  return LOOKS.every((share) => {
    const [x = 0, y = 0, z = 0] = [0, 1, 2].map((k) => points.reduce((s, p, i) => s + at(p, k) * at(share, i), 0))
    const [u = 0, v = 0] = [0, 1].map((k) => corners.reduce((s, c, i) => s + at(c, k) * at(share, i), 0))
    const texel = [u, v].map((c) => Math.min(SIZE - 1, Math.max(0, Math.floor(c * SIZE))))
    const o = (at(texel, 1) * SIZE + at(texel, 0)) * 3
    // (between the pieces the picture has the colour of the nearest one)
    return Number.isNaN(map[o]) || Math.hypot(map[o] - x, map[o + 1] - y, map[o + 2] - z) < reach
  })
}

/**
 * Finds the triangle nearest to a place that faces the same way: where the place is in the picture, and which way the
 * picture runs there.
 * @param {Skin} full
 * @returns {(point: number[], way: number[]) => { uv: number[], along: (step: number[]) => number[] }}
 */
function finder(full) {
  /** @type {Map<string, number[]>} */
  const cells = new Map()
  /** @type {{ middle: number[], way: number[] }[]} */
  const middles = []
  for (let t = 0; t < full.index.length; t += 3) {
    const points = full.index.slice(t, t + 3).map((i) => pointOf(full, i))
    const middle = [0, 1, 2].map((k) => points.reduce((s, p) => s + at(p, k) / 3, 0))
    middles.push({ middle, way: facing(points) })
    const key = middle.map((v) => Math.floor(v / CELL)).join()
    cells.set(key, [...(cells.get(key) ?? []), t])
  }
  return (point, way) => {
    let best = 0
    let near = Infinity
    const [cx = 0, cy = 0, cz = 0] = point.map((v) => Math.floor(v / CELL))
    for (let reach = 1; near === Infinity && reach < 40; reach *= 2)
      for (let x = cx - reach; x <= cx + reach; x++)
        for (let y = cy - reach; y <= cy + reach; y++)
          for (let z = cz - reach; z <= cz + reach; z++)
            for (const t of cells.get(`${x},${y},${z}`) ?? []) {
              const its = /** @type {{ middle: number[], way: number[] }} */ (middles[t / 3])
              const away = far(its.middle, point) * (its.way.reduce((s, v, k) => s + v * at(way, k), 0) > 0 ? 1 : 3)
              if (away < near) ((near = away), (best = t))
            }
    const [a, b, c] = /** @type {[number, number, number]} */ (full.index.slice(best, best + 3))
    const [pa, pb, pc] = /** @type {[number[], number[], number[]]} */ ([a, b, c].map((i) => pointOf(full, i)))
    const [e, f] = /** @type {[number[], number[]]} */ ([pb, pc].map((p) => p.map((v, k) => v - at(pa, k))))
    const [ee, ef, ff] = [dot(e, e), dot(e, f), dot(f, f)]
    const flat = ee * ff - ef * ef
    /** @param {number[]} step */
    const along = (step) => {
      if (flat < 1e-14) return [0, 0]
      const [m, n] = [(ff * dot(step, e) - ef * dot(step, f)) / flat, (ee * dot(step, f) - ef * dot(step, e)) / flat]
      return [0, 1].map((k) => m * (at(full.uv, b * 2 + k) - at(full.uv, a * 2 + k)) + n * (at(full.uv, c * 2 + k) - at(full.uv, a * 2 + k)))
    }
    return { uv: [0, 1].map((k) => (at(full.uv, a * 2 + k) + at(full.uv, b * 2 + k) + at(full.uv, c * 2 + k)) / 3), along }
  }
}

/** The way a triangle faces, as long as twice its size. @param {number[][]} points */
function facing(points) {
  const [a, b, c] = /** @type {[number[], number[], number[]]} */ (points)
  const [e, f] = /** @type {[number[], number[]]} */ ([b, c].map((p) => p.map((v, k) => v - at(a, k))))
  return [at(e, 1) * at(f, 2) - at(e, 2) * at(f, 1), at(e, 2) * at(f, 0) - at(e, 0) * at(f, 2), at(e, 0) * at(f, 1) - at(e, 1) * at(f, 0)]
}

/** @param {readonly number[]} list @param {number} i */
const at = (list, i) => /** @type {number} */ (list[i])
/** @param {Skin} skin @param {number} i */
const pointOf = (skin, i) => skin.position.slice(i * 3, i * 3 + 3)
/** @param {number[]} a @param {number[]} b */
const dot = (a, b) => a.reduce((s, v, k) => s + v * at(b, k), 0)
/** @param {number[]} a @param {number[]} b */
const far = (a, b) => Math.hypot(...a.map((v, k) => v - at(b, k)))
