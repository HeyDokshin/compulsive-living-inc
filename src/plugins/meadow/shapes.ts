/**
 * The meadow's little shapes, each about the size it is in the world (blocks), standing on y = 0:
 * a clump of clover, a pebble, a shell, a clump of reeds with a seed head, a lily pad, a bush, a flower, a weed. Every vertex carries `bend` (0 at the root, 1 at the tip: how much wind and
 * passers-by move it) and `shade` (0…1, from the shape's own colour at its root to its tip's or
 * light side's colour). Normals lean upwards so thin things are lit softly, as in a painting.
 *
 * Grass itself is in grass.ts. `fine`: for the few blocks round where the camera looks (see close.ts).
 *
 * Pure: no three.js; the plugin turns the arrays into geometries. Tested in Vitest.
 */
import { Builder, HEAD, leaf, rnd, stem, type Shape } from './builder'

/** A low dome of a few points round a centre (pebbles, leaves): `rim` vertices out at radius `r`. */
function dome(
  o: Builder,
  cx: number,
  y: number,
  cz: number,
  r: number,
  rim: number,
  rise: number,
  squash: number,
  shadeIn: number,
  shadeOut: number,
  bend: number,
  notch = 0,
): void {
  const c = o.vert(cx, y + rise, cz, 0, 1, 0, bend, shadeIn)
  const first = o.p.length / 3
  for (let k = 0; k < rim; k++) {
    const a = (k / rim) * Math.PI * 2
    const cut = notch > 0 && (k === 0 || k === rim - 1) ? 1 - notch : 1
    const rr = r * cut * (0.9 + 0.2 * rnd(k, rim))
    const x = Math.cos(a) * rr
    const z = Math.sin(a) * rr * squash
    o.vert(cx + x, y, cz + z, x * 0.8, r, z * 0.8, bend, shadeOut)
  }
  for (let k = 0; k < rim; k++) {
    if (notch > 0 && k === rim - 1) continue // the slit of a lily pad
    o.tri(c, first + ((k + 1) % rim), first + k)
  }
}

/**
 * Three-leaved clover: sprigs of three heart-shaped leaves on a stalk, lighter along the middle, some lower than
 * others; the fine one has a round head in flower over them.
 */
export function cloverShape(fine = false): Shape {
  const o = new Builder()
  const sprigs = 7
  for (let s = 0; s < sprigs; s++) {
    const a = (s / sprigs) * Math.PI * 2 + rnd(s, 7) * 0.8
    const r = s === 0 ? 0.01 : 0.055 + rnd(s, 8) * 0.12
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    const h = 0.055 + rnd(s, 9) * 0.065
    const size = 0.052 + rnd(s, 10) * 0.018
    if (fine)
      stem(
        o,
        [
          [x * 0.6, -0.01, z * 0.6, 0.004],
          [x, h, z, 0.003],
        ],
        3,
        [0, 0.7],
        [0, 0.5],
      )
    for (let l = 0; l < 3; l++) {
      leaf(
        o,
        {
          x,
          y: h,
          z,
          yaw: a + (l / 3) * Math.PI * 2 + rnd(s, 12) * 2,
          rise: 0.32,
          curl: -0.5,
          length: size,
          width: size * 1.12,
          cup: fine ? 0.35 : 0,
          outline: 'heart',
          rows: fine ? 4 : 2,
          cols: fine ? 2 : 1,
        },
        { soft: 0.6, from: 0.35, to: 0.8 + rnd(s, 13) * 0.2, bendFrom: 0.7, bendTo: 0.8, rib: fine ? 0.35 : 0 },
      )
    }
  }
  if (fine) {
    // a head in flower: little tubes all round a ball, so its outline is not smooth
    const h = 0.155
    stem(
      o,
      [
        [0.02, -0.01, 0.01, 0.005],
        [0.03, h, 0.02, 0.004],
      ],
      3,
      [0, 1],
      [0, 0.7],
    )
    const florets = 22
    for (let k = 0; k < florets; k++) {
      const up = 1 - ((k + 0.5) / florets) * 1.45
      const spec = {
        x: 0.03,
        y: h + 0.012,
        z: 0.02,
        yaw: k * 2.4,
        rise: Math.asin(up),
        curl: 0.3,
        length: 0.026,
        width: 0.021,
        cup: 0.5,
        outline: 'petal' as const,
        rows: 2,
        cols: 1,
      }
      leaf(o, spec, { soft: 0.5, from: HEAD - 0.35, to: HEAD, bendFrom: 1, bendTo: 1 })
    }
  }
  return o.done()
}

/** A smooth stone, flatter than round and a little lopsided. */
export function pebbleShape(fine = false): Shape {
  const o = new Builder()
  const rim = fine ? 16 : 9
  const rings = fine ? 5 : 2
  const r = 0.12
  const top = o.vert(0, 0.072, 0, 0, 1, 0, 0, 1)
  const wide = (a: number) => r * (1 + 0.13 * Math.sin(a * 2 + 0.7) + 0.07 * Math.sin(a * 3 + 2.1))
  let before: number[] = []
  for (let q = 1; q <= rings; q++) {
    // (from the top down past the widest line, a little into the ground)
    const down = (q / rings) * Math.PI * 0.56
    const ring: number[] = []
    for (let k = 0; k < rim; k++) {
      const a = (k / rim) * Math.PI * 2
      const out = Math.sin(down) ** 0.8 * wide(a)
      const y = 0.012 + 0.06 * Math.cos(down) * (1 + 0.12 * Math.cos(a))
      ring.push(
        o.vert(
          Math.cos(a) * out,
          Math.max(0, y),
          Math.sin(a) * out,
          Math.cos(a) * Math.sin(down),
          Math.cos(down) * 1.6 + 0.12,
          Math.sin(a) * Math.sin(down),
          0,
          1 - 0.6 * (q / rings) ** 1.6,
        ),
      )
    }
    for (let k = 0; k < rim; k++) {
      const n = (k + 1) % rim
      if (q === 1) o.tri(top, ring[n]!, ring[k]!)
      else {
        o.tri(before[k]!, before[n]!, ring[n]!)
        o.tri(before[k]!, ring[n]!, ring[k]!)
      }
    }
    before = ring
  }
  return o.done()
}

/** A scallop shell: a domed fan of ribs, lighter on the ribs, with two little ears at the hinge. */
export function shellShape(fine = false): Shape {
  const o = new Builder()
  const ribs = 8
  const r = 0.13
  const rows = fine ? 5 : 2
  const steps = ribs * 2
  const z0 = -r * 0.45
  const hinge = o.vert(0, 0.012, z0, 0, 1, 0, 0, 0.45)
  let before: number[] = []
  for (let q = 1; q <= rows; q++) {
    const u = q / rows
    const line: number[] = []
    for (let k = 0; k <= steps; k++) {
      const a = Math.PI * 0.14 + (k / steps) * Math.PI * 0.72
      const rib = k % 2 === 0
      const rr = r * u * (u === 1 && !rib ? 0.94 : 1)
      // domed: highest a third of the way out, its edge on the sand
      const y = 0.012 + 0.05 * Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.1)) * Math.sin(a) ** 1.5 + (rib ? 0.006 * u : 0)
      const side = rib ? 0 : (k % 4 === 1 ? 0.35 : -0.35) * u
      line.push(
        o.vert(
          Math.cos(a) * rr,
          y,
          Math.sin(a) * rr + z0,
          Math.cos(a) * u * 0.6 + side,
          1,
          Math.sin(a) * (u - 0.35),
          0,
          (rib ? 1 : 0.5) * (0.62 + 0.38 * Math.abs(Math.sin(u * 7))),
        ),
      )
    }
    for (let k = 0; k < steps; k++) {
      if (q === 1) o.tri(hinge, line[k + 1]!, line[k]!)
      else {
        o.tri(before[k]!, before[k + 1]!, line[k + 1]!)
        o.tri(before[k]!, line[k + 1]!, line[k]!)
      }
    }
    before = line
  }
  for (const s of [-1, 1]) {
    const a = o.vert(s * 0.04, 0.012, z0 - 0.008, 0, 1, 0, 0, 0.8)
    const b = o.vert(s * 0.036, 0.016, z0 + 0.026, 0, 1, 0, 0, 0.6)
    if (s > 0) o.tri(hinge, b, a)
    else o.tri(hinge, a, b)
  }
  return o.done()
}

/**
 * A clump of reeds: long leaves folded along the middle, bowing over near their ends, and one or two round
 * stalks, each with a velvet head (which the plugin colours) and the dry spike over it.
 */
export function reedShape(height: number, fine = false): Shape {
  const o = new Builder()
  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * Math.PI * 2 + rnd(i, 21) * 0.8
    const tall = i % 2 === 0
    leaf(
      o,
      {
        x: Math.cos(yaw) * 0.035,
        y: 0,
        z: Math.sin(yaw) * 0.035,
        yaw,
        rise: 1.5 - rnd(i, 23) * 0.12,
        curl: tall ? -0.55 - rnd(i, 24) * 0.3 : -1.1 - rnd(i, 24) * 0.5,
        length: height * (tall ? 1.12 + rnd(i, 22) * 0.25 : 0.85 + rnd(i, 22) * 0.2),
        width: 0.055 + rnd(i, 25) * 0.015,
        cup: 0.55,
        outline: 'blade',
        rows: fine ? 6 : 4,
        cols: fine ? 2 : 1,
      },
      { soft: 0.55, from: 0.12, to: 1, rib: fine ? 0.12 : 0 },
    )
  }
  for (const [x, z, top, lean] of [
    [0.01, 0.0, 1.34, 0.05],
    [-0.05, 0.06, 1.08, -0.09],
  ] as const) {
    const h = height * top
    const at = (t: number): [number, number, number] => [x + lean * t * t, h * t, z + lean * 0.5 * t * t]
    stem(
      o,
      [0, 0.4, 0.82].map((t) => [...at(t), 0.013 - 0.004 * t] as const),
      fine ? 5 : 3,
      [0, 0.82],
      [0.2, 0.75],
    )
    // the head: round at both ends
    const head = (
      fine
        ? [
            [0.8, 0.006],
            [0.815, 0.026],
            [0.84, 0.034],
            [0.94, 0.034],
            [0.965, 0.026],
            [0.98, 0.006],
          ]
        : [
            [0.8, 0.006],
            [0.83, 0.034],
            [0.95, 0.034],
            [0.98, 0.006],
          ]
    ).map(([t, r]) => [...at(t!), r!] as const)
    stem(o, head, fine ? 8 : 5, [0.8, 0.98], [HEAD - 0.12, HEAD])
    if (fine)
      stem(
        o,
        [0.975, 1.06].map((t, k) => [...at(t), k ? 0.002 : 0.006] as const),
        3,
        [0.97, 1],
        [0.9, 1],
      )
  }
  return o.done()
}

/** A lily pad: a flat round leaf with a slit, lying on the water. */
export function lilyShape(): Shape {
  const o = new Builder()
  dome(o, 0, 0.01, 0, 0.26, 14, 0.008, 1, 1, 0.8, 0.3, 0.6)
  return o.done()
}

/**
 * A ball of leaves (lat-long, a few rows), its surface lumpy so it reads as foliage, not a sphere;
 * normals out and a little up (soft, painted light), `shade` from the dark inside below to the lit top.
 */
function leafBall(o: Builder, cx: number, cy: number, cz: number, r: number, seed: number): void {
  const rows = 5
  const cols = 9
  const start = o.p.length / 3
  for (let j = 0; j <= rows; j++) {
    const v = j / rows
    const phi = v * Math.PI
    for (let i = 0; i < cols; i++) {
      const th = (i / cols) * Math.PI * 2 + (j % 2) * (Math.PI / cols)
      const bump = j === 0 || j === rows ? 1 : 0.86 + 0.28 * rnd(i + seed * 7, j + seed * 13)
      const nx = Math.sin(phi) * Math.cos(th)
      const ny = Math.cos(phi)
      const nz = Math.sin(phi) * Math.sin(th)
      // a flatter underside: it sits on the ground
      const y = cy + ny * r * (ny < 0 ? 0.55 : 0.9) * bump
      o.vert(cx + nx * r * bump, Math.max(0, y), cz + nz * r * bump, nx, ny + 0.6, nz, Math.max(0, y) * 0.6, 0.25 + 0.75 * (0.5 + 0.5 * ny))
    }
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = start + j * cols + i
      const b = start + j * cols + ((i + 1) % cols)
      const c = start + (j + 1) * cols + i
      const d = start + (j + 1) * cols + ((i + 1) % cols)
      o.tri(a, c, b)
      o.tri(b, c, d)
    }
}

/** A bush: a layered cluster of soft organic foliage puffs, never smooth plastic spheres. */
export function bushShape(): Shape {
  const o = new Builder()
  leafBall(o, 0, 0.3, 0, 0.34, 1)
  leafBall(o, 0.25, 0.21, 0.11, 0.25, 2)
  leafBall(o, -0.22, 0.2, 0.14, 0.23, 3)
  leafBall(o, 0.06, 0.19, -0.23, 0.24, 4)
  leafBall(o, -0.14, 0.27, -0.15, 0.2, 5)
  leafBall(o, 0.16, 0.28, -0.06, 0.19, 6)
  return o.done()
}

/** A wildflower sprig: a thin stem with two leaves and a flower of five round petals (which the plugin colours), its eye darker. */
export function bloomShape(height: number): Shape {
  const o = new Builder()
  stem(
    o,
    [
      [0, -0.01, 0, 0.009],
      [0.012, height * 0.55, 0.006, 0.007],
      [0, height, 0, 0.006],
    ],
    4,
    [0, 1],
    [0.1, 0.8],
  )
  for (const [yaw, size, at] of [
    [0.4, 0.5, 0.12],
    [3.4, 0.42, 0.28],
  ] as const)
    leaf(
      o,
      { x: 0, y: height * at, z: 0, yaw, rise: 0.9, curl: -1.2, length: height * size, width: height * 0.17, cup: 0.4, outline: 'leaf', rows: 4, cols: 2 },
      { soft: 0.6, from: 0.3, to: 1, bendFrom: at, bendTo: at + 0.2 },
    )
  const petals = 5
  for (let k = 0; k < petals; k++)
    leaf(
      o,
      {
        x: 0,
        y: height,
        z: 0,
        yaw: (k / petals) * Math.PI * 2,
        rise: 0.42,
        curl: -0.5,
        length: 0.11,
        width: 0.105,
        cup: 0.22,
        outline: 'petal',
        rows: 4,
        cols: 2,
      },
      { soft: 0.5, from: HEAD - 0.4, to: HEAD, bendFrom: 1, bendTo: 1 },
    )
  return o.done()
}

/**
 * A soft compact weed: low rounded rosette leaves, a few gentle upright sprouts and `stalks` short
 * seed stalks, each with a pale round clock of seeds on top.
 */
export function weedShape(height: number, stalks: number): Shape {
  const o = new Builder()
  const leaves = 8
  for (let i = 0; i < leaves; i++) {
    const yaw = (i / leaves) * Math.PI * 2 + rnd(i, 11) * 0.45
    leaf(
      o,
      {
        x: 0,
        y: 0,
        z: 0,
        yaw,
        rise: 0.75 + rnd(i, 12) * 0.35,
        curl: -0.95,
        length: 0.24 + rnd(i, 14) * 0.08,
        width: 0.085,
        cup: 0.35,
        outline: 'leaf',
        rows: 4,
        cols: 2,
      },
      { soft: 0.7, from: 0.12, to: 0.95, rib: 0.18 },
    )
  }
  for (let i = 0; i < 3; i++)
    leaf(
      o,
      {
        x: 0,
        y: 0,
        z: 0,
        yaw: (i / 3) * Math.PI * 2 + rnd(i, 15),
        rise: 1.35,
        curl: -0.6,
        length: height * (0.62 + rnd(i, 16) * 0.22),
        width: 0.05,
        cup: 0.4,
        outline: 'leaf',
        rows: 4,
        cols: 2,
      },
      { soft: 0.7, from: 0.1, to: 1 },
    )
  for (let i = 0; i < stalks; i++) {
    const a = rnd(i, 18) * Math.PI * 2
    const h = height * (0.82 + rnd(i, 19) * 0.24)
    const lean = 0.05 + rnd(i, 20) * 0.05
    const x = Math.cos(a) * lean
    const z = Math.sin(a) * lean
    stem(
      o,
      [
        [0, 0, 0, 0.008],
        [x * 0.4, h * 0.6, z * 0.4, 0.007],
        [x, h, z, 0.005],
      ],
      4,
      [0, 1],
      [0.2, 0.8],
    )
    const seeds = 18
    for (let k = 0; k < seeds; k++) {
      const spec = {
        x,
        y: h + 0.01,
        z,
        yaw: k * 2.4,
        rise: Math.asin(1 - ((k + 0.5) / seeds) * 1.7),
        curl: 0,
        length: 0.05,
        width: 0.02,
        cup: 0,
        outline: 'petal' as const,
        rows: 1,
        cols: 1,
      }
      leaf(o, spec, { soft: 0.5, from: HEAD - 0.45, to: HEAD, bendFrom: 1, bendTo: 1 })
    }
  }
  return o.done()
}
