/**
 * The shapes of what grows only in some places (`wild.ts`): a fern, a family of mushrooms, an iris, a clump of beach
 * grass, a cushion of moss. As the rest of the meadow's (`shapes.ts`): blocks, standing on y = 0, every vertex with its
 * bend and shade. Pure.
 */
import { Builder, HEAD, leaf, rnd, stem, type Shape } from './builder'

/** Feet start this far under the ground: on a slope they do not hang over it. */
const SUNK = 0.03

/** Arching fronds out of one root, each a spine with leaflets along both sides, shorter towards the tip; young ones upright in the middle. */
export function fernShape(height: number): Shape {
  const o = new Builder()
  const fronds = 9
  const pairs = 9
  for (let f = 0; f < fronds; f++) {
    const young = f >= 7
    const yaw = (f / 7) * Math.PI * 2 + rnd(f, 41) * 0.5
    const [cx, cz] = [Math.cos(yaw), Math.sin(yaw)]
    const long = height * (young ? 0.8 : 1.12 + rnd(f, 42) * 0.3)
    const rise = young ? 1.4 : 1.12 - rnd(f, 43) * 0.18
    // up and out, then over: the tip hangs a little under the top
    const at = (t: number): readonly [number, number] => {
      const turn = rise - (young ? 0.7 : 1.75) * t * t
      return [long * t * Math.cos(rise * 0.55 + turn * 0.45), long * t * Math.sin(rise * 0.45 + turn * 0.55) * (1 - 0.12 * t * t)]
    }
    let before: number[] = []
    for (let q = 0; q <= 5; q++) {
      const t = q / 5
      const [r, y] = at(t)
      const w = 0.007 * (1 - t * 0.8)
      const line = [-1, 1].map((s) => o.vert(cx * r - cz * w * s, y - SUNK * (1 - t), cz * r + cx * w * s, 0, 1, 0, t, 0.25 + 0.4 * t))
      if (q) {
        o.tri(before[0]!, before[1]!, line[1]!)
        o.tri(before[0]!, line[1]!, line[0]!)
      }
      before = line
    }
    for (let k = 0; k < pairs; k++) {
      const t = 0.2 + (k / pairs) * 0.78
      const [r, y] = at(t)
      const [r2, y2] = at(Math.min(1, t + 0.09))
      // (longest a third of the way up)
      const size = long * 0.33 * Math.sin(Math.PI * Math.min(1, 0.26 + (1 - t) * 0.72)) * (1 - t * 0.35)
      for (const s of [-1, 1]) {
        const out = (d: number, along: number, down: number): [number, number, number] => {
          const rr = r + (r2 - r) * along
          return [cx * rr - cz * d * s, y + (y2 - y) * along - down, cz * rr + cx * d * s]
        }
        const shade = 0.35 + 0.55 * t
        const n: [number, number, number] = [-cz * s * 0.35, 1, cx * s * 0.35]
        const a = o.vert(...out(0, 0, 0), ...n, t, shade * 0.7)
        const b = o.vert(...out(size * 0.45, 0.95, size * 0.06), ...n, t, shade)
        const c = o.vert(...out(size, 1.1, size * 0.3), ...n, t, Math.min(1, shade + 0.25))
        const d = o.vert(...out(size * 0.5, -0.1, size * 0.1), ...n, t, shade)
        if (s > 0) {
          o.tri(a, b, c)
          o.tri(a, c, d)
        } else {
          o.tri(a, c, b)
          o.tri(a, d, c)
        }
      }
    }
  }
  return o.done()
}

/** Three mushrooms of one family, a big, a middling and a small one: pale stems, round caps, gills under them. */
export function mushroomShape(height: number): Shape {
  const o = new Builder()
  for (const [x, z, size, lean] of [
    [0, 0, 1, 0.03],
    [0.105, 0.05, 0.68, 0.05],
    [-0.055, 0.1, 0.46, -0.04],
  ] as const) {
    const h = height * size
    const r = height * 0.52 * size
    const top = x + lean * size
    const sides = 10
    // (the stem's colours are the plant's own, root to tip; the cap's is one of the four)
    stem(
      o,
      [
        [x, -SUNK, z, r * 0.36],
        [x + (top - x) * 0.4, h * 0.4, z, r * 0.25],
        [top, h * 0.78, z, r * 0.22],
      ],
      7,
      [0, 0.25],
      [0.1, 0.7],
    )
    const ring = (radius: number, y: number, out: number, up: number, shade: number) =>
      Array.from({ length: sides }, (_, k) => {
        const a = (k / sides) * Math.PI * 2
        return o.vert(top + Math.cos(a) * radius, y, z + Math.sin(a) * radius, Math.cos(a) * out, up, Math.sin(a) * out, 0.3, shade)
      })
    const join = (lower: number[], upper: number[]) => {
      for (let k = 0; k < sides; k++) {
        const n = (k + 1) % sides
        o.tri(lower[k]!, upper[k]!, upper[n]!)
        o.tri(lower[k]!, upper[n]!, lower[n]!)
      }
    }
    const under = h * 0.72
    // gills: from the stem out to the rim, looking down
    join(ring(r * 0.2, under + r * 0.14, 0, -0.4, 0.55), ring(r * 0.95, under, 0.2, -0.3, 1))
    let below = ring(r, under + r * 0.02, 1, 0.15, HEAD - 0.42)
    for (const [w, y, up, shade] of [
      [0.94, 0.3, 0.6, HEAD - 0.2],
      [0.7, 0.56, 1.2, HEAD - 0.06],
      [0.34, 0.72, 2.5, HEAD],
    ] as const) {
      const next = ring(r * w, under + r * y, 1, up, shade)
      join(below, next)
      below = next
    }
    const crown = o.vert(top, under + r * 0.76, z, 0, 1, 0, 0.3, HEAD)
    for (let k = 0; k < sides; k++) o.tri(below[k]!, crown, below[(k + 1) % sides]!)
  }
  return o.done()
}

/** An iris: a fan of sword-like leaves, two stalks each with a flower — three petals falling, three standing. */
export function irisShape(height: number): Shape {
  const o = new Builder()
  for (let i = 0; i < 7; i++) {
    const yaw = i * 2.4 + rnd(i, 51) * 0.6
    const tall = i % 2 === 0
    leaf(
      o,
      {
        x: Math.cos(yaw) * 0.03,
        y: -SUNK,
        z: Math.sin(yaw) * 0.03,
        yaw,
        rise: 1.42 - rnd(i, 52) * 0.18,
        curl: tall ? -0.3 - rnd(i, 53) * 0.3 : -0.8 - rnd(i, 53) * 0.4,
        length: height * (tall ? 0.86 : 0.66) * (0.9 + rnd(i, 54) * 0.2),
        width: 0.05 + rnd(i, 55) * 0.012,
        cup: 0.5,
        outline: 'blade',
        rows: 4,
        cols: 1,
      },
      { soft: 0.6, from: 0.08, to: 1 },
    )
  }
  for (const [x, z, tall, turn] of [
    [0.02, 0.01, 1, 0.3],
    [-0.055, 0.045, 0.78, 1.4],
  ] as const) {
    const h = height * tall
    stem(
      o,
      [
        [0, -SUNK, 0, 0.011],
        [x * 0.6, h * 0.5, z * 0.6, 0.009],
        [x, h, z, 0.008],
      ],
      4,
      [0, tall],
      [0.15, 0.8],
    )
    const petal = (yaw: number, rise: number, curl: number, length: number, width: number, from: number, to: number) =>
      leaf(
        o,
        { x, y: h - 0.01, z, yaw, rise, curl, length, width, cup: 0.25, outline: 'petal', rows: 4, cols: 2 },
        { soft: 0.55, from, to, bendFrom: tall, bendTo: tall },
      )
    for (let k = 0; k < 3; k++) {
      const yaw = turn + (k / 3) * Math.PI * 2
      petal(yaw, 0.55, -2.1, 0.135, 0.095, HEAD - 0.12, HEAD - 0.3)
      petal(yaw + Math.PI / 3, 1.32, 0.5, 0.115, 0.075, HEAD - 0.25, HEAD)
    }
  }
  return o.done()
}

/** Beach grass: long stiff blades out of one foot, bowing all ways, a few dry ears over them. */
export function marramShape(height: number): Shape {
  const o = new Builder()
  for (let i = 0; i < 18; i++) {
    const yaw = i * 2.4 + rnd(i, 61) * 0.7
    const r = 0.015 + rnd(i, 62) * 0.1
    const upright = i % 3 === 0
    leaf(
      o,
      {
        x: Math.cos(yaw) * r,
        y: -SUNK,
        z: Math.sin(yaw) * r,
        yaw,
        rise: (upright ? 1.46 : 1.26) - rnd(i, 63) * 0.16,
        curl: upright ? -0.3 - rnd(i, 64) * 0.4 : -0.9 - rnd(i, 64) * 0.7,
        length: height * (0.72 + rnd(i, 65) * 0.45),
        width: 0.036 + rnd(i, 66) * 0.012,
        cup: 0.5,
        outline: 'blade',
        rows: 4,
        cols: 1,
      },
      { soft: 0.66, from: 0.05, to: 1 },
    )
  }
  for (let i = 0; i < 2; i++) {
    const yaw = 1.1 + i * 2.7
    const [dx, dz] = [Math.cos(yaw), Math.sin(yaw)]
    const h = height * (1.18 - i * 0.14)
    const at = (t: number, r: number) => [dx * 0.09 * t * t, h * t, dz * 0.09 * t * t, r] as const
    stem(o, [at(0, 0.006), at(0.78, 0.005)], 3, [0, 0.8], [0.2, 0.9])
    stem(o, [at(0.76, 0.004), at(0.82, 0.014), at(0.93, 0.012), at(1, 0.002)], 4, [0.8, 1], [0.8, 1])
  }
  return o.done()
}

/** A cushion of moss: low soft mounds run together, with a few tiny flowers over them. */
export function mossShape(): Shape {
  const o = new Builder()
  const mounds = [
    [0, 0, 0.17, 0.085],
    [0.15, 0.05, 0.12, 0.06],
    [-0.12, 0.09, 0.125, 0.065],
    [0.02, -0.14, 0.11, 0.05],
  ] as const
  for (const [m, [cx, cz, r, h]] of mounds.entries()) {
    const sides = 11
    const top = o.vert(cx, h, cz, 0, 1, 0, 0, 1)
    let above: number[] = []
    for (let q = 1; q <= 3; q++) {
      const u = q / 3
      const ring: number[] = []
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2
        const rr = r * Math.sin((u * Math.PI) / 2) * (0.9 + 0.2 * rnd(k + m * 5, 71))
        const y = h * Math.cos((u * Math.PI) / 2) * (0.92 + 0.16 * rnd(k, 72 + q + m)) - (q === 3 ? 0.012 : 0)
        ring.push(o.vert(cx + Math.cos(a) * rr, y, cz + Math.sin(a) * rr, Math.cos(a) * u, 1.3 - u * 0.7, Math.sin(a) * u, 0, 1 - 0.85 * u * u))
      }
      for (let k = 0; k < sides; k++) {
        const n = (k + 1) % sides
        if (q === 1) o.tri(top, ring[n]!, ring[k]!)
        else {
          o.tri(above[k]!, above[n]!, ring[n]!)
          o.tri(above[k]!, ring[n]!, ring[k]!)
        }
      }
      above = ring
    }
  }
  for (let i = 0; i < 9; i++) {
    const [cx, cz, r, h] = mounds[i % mounds.length]!
    const a = i * 2.4
    const d = r * 0.6 * rnd(i, 74)
    const [x, z] = [cx + Math.cos(a) * d, cz + Math.sin(a) * d]
    const y = h * Math.cos(((d / r) * Math.PI) / 2) + 0.012
    for (let k = 0; k < 4; k++)
      leaf(
        o,
        { x, y, z, yaw: a + (k / 4) * Math.PI * 2, rise: 0.35, curl: -0.3, length: 0.022, width: 0.022, cup: 0, outline: 'petal', rows: 1, cols: 1 },
        { soft: 0.7, from: HEAD - 0.3, to: HEAD, bendFrom: 0, bendTo: 0 },
      )
  }
  return o.done()
}
