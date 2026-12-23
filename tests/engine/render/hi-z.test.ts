import { describe, expect, it } from 'vitest'
import { STEPS, buildPyramid, hidden, rangeMin, traceHiZ, traceLinear, type Ray } from '../../../src/engine/render/hiZ'

/** A repeatable stream of numbers 0…1. */
const stream = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 4294967296
}

/** A picture's depths: ground sloping away up the picture (far at the top), a wall across part of it, small bumps. */
const W = 96
const H = 64
const scene = (bumps = 0.2, wall = true) => {
  const next = stream(7)
  const depth = new Float32Array(W * H)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let d = 10 + y * 0.25 + next() * bumps
      if (wall && x > 40 && x < 70 && y > 30 && y < 44) d = 14
      depth[y * W + x] = d
    }
  return depth
}

describe('a pyramid of nearest and farthest depths', () => {
  it('each level holds the least and the most of the four below, down to one texel', () => {
    const depth = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])
    const p = buildPyramid(depth, 5, 3)
    expect(p.levels.map((l) => [l.w, l.h])).toEqual([
      [5, 3],
      [3, 2],
      [2, 1],
      [1, 1],
    ])
    expect(Array.from(p.levels[1]!.min)).toEqual([1, 3, 5, 11, 13, 15])
    expect(Array.from(p.levels[1]!.max)).toEqual([7, 9, 10, 12, 14, 15])
    expect(p.levels[3]!.min[0]).toBe(1)
    expect(p.levels[3]!.max[0]).toBe(15)
  })

  it('the least depth over a rectangle is never more than the true one, for at most four lookups', () => {
    const depth = scene()
    const p = buildPyramid(depth, W, H)
    const next = stream(3)
    for (let k = 0; k < 400; k++) {
      const x0 = Math.floor(next() * W)
      const y0 = Math.floor(next() * H)
      const x1 = Math.min(W - 1, x0 + Math.floor(next() * 30))
      const y1 = Math.min(H - 1, y0 + Math.floor(next() * 30))
      let least = Infinity
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) least = Math.min(least, depth[y * W + x]!)
      const got = rangeMin(p, x0, y0, x1, y1)
      expect(got.value).toBeLessThanOrEqual(least)
      expect(got.fetches).toBeLessThanOrEqual(4)
    }
  })
})

describe('a reflected ray traced through the depths', () => {
  /** A ray in the picture's own terms: from a pixel at a depth, moving across the picture and in depth. */
  const ray = (x: number, y: number, w: number, dx: number, dy: number, dw: number): Ray => {
    // clip x, y = (2 uv − 1) w, so a point (uv, w) is ((2x/W − 1) w, (2y/H − 1) w, w)
    const a: [number, number, number] = [((2 * x) / W - 1) * w, ((2 * y) / H - 1) * w, w]
    const w1 = w + dw
    const b: [number, number, number] = [((2 * (x + dx)) / W - 1) * w1, ((2 * (y + dy)) / H - 1) * w1, w1]
    return { a, d: [b[0] - a[0], b[1] - a[1], b[2] - a[2]] }
  }

  it('finds the same crossing as the step-by-step march, whatever the ray', () => {
    const depth = scene()
    const p = buildPyramid(depth, W, H)
    const next = stream(11)
    let hits = 0
    for (let k = 0; k < 3000; k++) {
      const r = ray(next() * W, next() * H, 9 + next() * 8, (next() - 0.5) * 12, (next() - 0.3) * 10, (next() - 0.4) * 1.5)
      const slow = traceLinear(depth, W, H, r)
      const fast = traceHiZ(p, r)
      expect(fast.step).toBe(slow.step)
      if (slow.step >= 0) hits++
    }
    // the rays do meet things, and do miss them
    expect(hits).toBeGreaterThan(300)
    expect(hits).toBeLessThan(2700)
  })

  it('a ray over open water that meets nothing costs a few lookups in place of every step', () => {
    const depth = scene(0, false)
    const p = buildPyramid(depth, W, H)
    // rising off the water in front of everything, across the picture
    const r = ray(20, 10, 8, 3, 2, -0.05)
    const slow = traceLinear(depth, W, H, r)
    const fast = traceHiZ(p, r)
    expect(slow.step).toBe(-1)
    expect(slow.fetches).toBe(STEPS)
    expect(fast.step).toBe(-1)
    expect(fast.fetches).toBeLessThanOrEqual(4)
  })

  it('a ray that leaves the picture stops there, both ways', () => {
    const depth = scene(0, false)
    const p = buildPyramid(depth, W, H)
    const r = ray(90, 30, 8, 6, 0, 0)
    const slow = traceLinear(depth, W, H, r)
    expect(slow.fetches).toBeLessThan(STEPS)
    expect(traceHiZ(p, r).step).toBe(slow.step)
  })
})

describe('a thing hidden behind what is already drawn', () => {
  it('is hidden only when all of it is farther than everything in its part of the picture', () => {
    const p = buildPyramid(scene(0), W, H)
    // behind the wall (depth 14), wholly inside it
    expect(hidden(p, 48, 32, 63, 39, 15)).toBe(true)
    // nearer than the wall
    expect(hidden(p, 48, 32, 63, 39, 13)).toBe(false)
    // the test errs on the safe side: the coarse texels of this one reach past the wall, so it is drawn
    expect(hidden(p, 45, 33, 60, 40, 15)).toBe(false)
    // sticking out past the wall, where the ground behind is farther than it
    expect(hidden(p, 45, 33, 80, 60, 15)).toBe(false)
    // partly outside the picture: never called hidden
    expect(hidden(p, -5, 33, 10, 40, 99)).toBe(false)
  })
})
