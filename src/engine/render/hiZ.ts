/**
 * Hierarchical depth (Hi-Z), a model in numbers (HEY-227): a pyramid of the nearest and farthest depths of the
 * picture, the water's reflection trace as the shader does it (step by step, `WATER_TRACE`) and the same trace
 * skipping stretches where the pyramid says the ray meets nothing, and the test whether a thing is hidden
 * behind what is drawn. No three.js: it is run in tests and against depths read back from the game, to count
 * what the pyramid would save before any of it is built into the shaders.
 */

export interface DepthLevel {
  w: number
  h: number
  /** The nearest and the farthest depth under each texel. */
  min: Float32Array
  max: Float32Array
}

export interface DepthPyramid {
  levels: DepthLevel[]
}

/** The pyramid of a picture's depths (`w × h`, row by row): each level half the one below, down to one texel. */
export function buildPyramid(depth: Float32Array, w: number, h: number): DepthPyramid {
  const levels: DepthLevel[] = [{ w, h, min: depth, max: depth }]
  while (w > 1 || h > 1) {
    const below = levels[levels.length - 1]!
    const nw = Math.max(1, Math.ceil(w / 2))
    const nh = Math.max(1, Math.ceil(h / 2))
    const min = new Float32Array(nw * nh)
    const max = new Float32Array(nw * nh)
    for (let y = 0; y < nh; y++)
      for (let x = 0; x < nw; x++) {
        let lo = Infinity
        let hi = -Infinity
        for (let dy = 0; dy < 2; dy++)
          for (let dx = 0; dx < 2; dx++) {
            const sx = x * 2 + dx
            const sy = y * 2 + dy
            if (sx >= w || sy >= h) continue
            lo = Math.min(lo, below.min[sy * w + sx]!)
            hi = Math.max(hi, below.max[sy * w + sx]!)
          }
        min[y * nw + x] = lo
        max[y * nw + x] = hi
      }
    levels.push({ w: nw, h: nh, min, max })
    w = nw
    h = nh
  }
  return { levels }
}

/** The level at which the rectangle of pixels spans at most two texels each way. */
function levelOf(p: DepthPyramid, x0: number, y0: number, x1: number, y1: number): number {
  let level = 0
  while (level < p.levels.length - 1 && ((x1 >> level) - (x0 >> level) > 1 || (y1 >> level) - (y0 >> level) > 1)) level++
  return level
}

function range(p: DepthPyramid, x0: number, y0: number, x1: number, y1: number, least: boolean): { value: number; fetches: number } {
  const level = levelOf(p, x0, y0, x1, y1)
  const l = p.levels[level]!
  const of = least ? l.min : l.max
  let value = least ? Infinity : -Infinity
  let fetches = 0
  for (let y = y0 >> level; y <= y1 >> level; y++)
    for (let x = x0 >> level; x <= x1 >> level; x++) {
      const v = of[y * l.w + x]!
      value = least ? Math.min(value, v) : Math.max(value, v)
      fetches++
    }
  return { value, fetches }
}

/** A depth no farther than any in the rectangle of pixels (inclusive), for at most four lookups. */
export function rangeMin(p: DepthPyramid, x0: number, y0: number, x1: number, y1: number): { value: number; fetches: number } {
  return range(p, x0, y0, x1, y1, true)
}

/** Is a thing whose nearest point is `nearest` deep, covering this rectangle of pixels, wholly behind what is drawn there? */
export function hidden(p: DepthPyramid, x0: number, y0: number, x1: number, y1: number, nearest: number): boolean {
  const base = p.levels[0]!
  // partly out of the picture: what is beyond the edge is unknown
  if (x0 < 0 || y0 < 0 || x1 >= base.w || y1 >= base.h) return false
  return nearest > range(p, x0, y0, x1, y1, false).value
}

/** A ray in the picture's clip space: x, y and w (the depth) of where it starts, and of its direction per block. */
export interface Ray {
  a: readonly [number, number, number]
  d: readonly [number, number, number]
}

/** Steps of the water's trace, and how far along the ray (blocks) step `i` is: short at first, longer later. */
export const STEPS = 22
export const stepAt = (i: number) => 0.095 * (i + 1) + 0.014 * (i + 1) * (i + 1)

export interface Traced {
  /** The first step at which the ray is behind what is drawn (−1: none). */
  step: number
  /** Lookups of the depths it took. */
  fetches: number
}

/** Pixel and depth of the ray at step `i`, or null where the shader stops (behind the eye, off the picture). */
function at(r: Ray, i: number, w: number, h: number, out: { x: number; y: number; w: number }): boolean {
  const t = stepAt(i)
  const pw = r.a[2] + t * r.d[2]
  if (pw <= 0) return false
  const u = 0.5 + ((r.a[0] + t * r.d[0]) * 0.5) / pw
  const v = 0.5 + ((r.a[1] + t * r.d[1]) * 0.5) / pw
  if (Math.min(u, 1 - u, v, 1 - v) <= 0) return false
  out.x = Math.min(w - 1, Math.floor(u * w))
  out.y = Math.min(h - 1, Math.floor(v * h))
  out.w = pw
  return true
}

const P = { x: 0, y: 0, w: 0 }
const Q = { x: 0, y: 0, w: 0 }

/** The trace as the shader does it: every step looks the depth up, until the ray is behind something. */
export function traceLinear(depth: Float32Array, w: number, h: number, r: Ray): Traced {
  let fetches = 0
  for (let i = 0; i < STEPS; i++) {
    if (!at(r, i, w, h, P)) break
    fetches++
    if (P.w - depth[P.y * w + P.x]! > 0) return { step: i, fetches }
  }
  return { step: -1, fetches }
}

/**
 * The same trace with the pyramid: a stretch of steps whose farthest point is still nearer than everything
 * drawn in the part of the picture it crosses is passed without looking at its steps; otherwise it is halved.
 * Finds exactly the step the step-by-step trace finds.
 */
export function traceHiZ(p: DepthPyramid, r: Ray): Traced {
  const base = p.levels[0]!
  // how many steps there are before the ray leaves the picture (no lookups: the ray alone says)
  let n = 0
  while (n < STEPS && at(r, n, base.w, base.h, P)) n++
  const out = { step: -1, fetches: 0 }
  const stretch = (i0: number, i1: number): boolean => {
    if (i1 - i0 < 2) {
      for (let i = i0; i <= i1; i++) {
        at(r, i, base.w, base.h, P)
        out.fetches++
        if (P.w - base.min[P.y * base.w + P.x]! > 0) {
          out.step = i
          return true
        }
      }
      return false
    }
    // the ray is straight in the picture and its depth changes one way: the ends bound the stretch
    at(r, i0, base.w, base.h, P)
    at(r, i1, base.w, base.h, Q)
    const least = rangeMin(p, Math.min(P.x, Q.x), Math.min(P.y, Q.y), Math.max(P.x, Q.x), Math.max(P.y, Q.y))
    out.fetches += least.fetches
    if (Math.max(P.w, Q.w) <= least.value) return false
    const mid = (i0 + i1) >> 1
    return stretch(i0, mid) || stretch(mid + 1, i1)
  }
  if (n > 0) stretch(0, n - 1)
  return out
}
