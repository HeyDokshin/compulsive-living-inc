/**
 * The meadow's little shapes, each about the size it is in the world (blocks), standing on y = 0:
 * a tuft of curved grass blades, a clump of clover, a pebble, a shell, a clump of reeds with a
 * seed head, a lily pad. Every vertex carries `bend` (0 at the root, 1 at the tip: how much wind and
 * passers-by move it) and `shade` (0…1, from the shape's own colour at its root to its tip's or
 * light side's colour). Normals lean upwards so thin things are lit softly, as in a painting.
 *
 * Pure: no three.js; the plugin turns the arrays into geometries. Tested in Vitest.
 */

export interface Shape {
  position: Float32Array
  normal: Float32Array
  bend: Float32Array
  shade: Float32Array
  index: Uint16Array
  /** Where each vertex's blade stands (x, z), in a patch of many. */
  root?: Float32Array
}

class Builder {
  p: number[] = []
  n: number[] = []
  b: number[] = []
  s: number[] = []
  i: number[] = []
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, bend: number, shade: number): number {
    const l = Math.hypot(nx, ny, nz) || 1
    this.p.push(x, y, z)
    this.n.push(nx / l, ny / l, nz / l)
    this.b.push(bend)
    this.s.push(shade)
    return this.p.length / 3 - 1
  }
  tri(a: number, b: number, c: number): void {
    this.i.push(a, b, c)
  }
  done(): Shape {
    return {
      position: Float32Array.from(this.p),
      normal: Float32Array.from(this.n),
      bend: Float32Array.from(this.b),
      shade: Float32Array.from(this.s),
      index: Uint16Array.from(this.i),
    }
  }
}

/** A steady 0…1 from integers (shapes are the same every time). */
function rnd(a: number, b: number): number {
  const n = Math.sin(a * 12.9898 + b * 78.233 + 0.5) * 43758.5453
  return n - Math.floor(n)
}

/**
 * A thin curved strip from (x, 0, z) up to `height`, leaning `lean` blocks outwards along (dx, dz)
 * by the tip, `width` at the root narrowing to a point; `segments` pieces (2–4). How much of an up
 * normal mixes in: `soft`.
 */
function blade(
  o: Builder,
  x: number,
  z: number,
  dx: number,
  dz: number,
  height: number,
  width: number,
  lean: number,
  segments: number,
  soft: number,
  shadeFrom = 0,
): void {
  // across the blade (perpendicular to its lean, flat)
  const ax = -dz
  const az = dx
  let prevL = -1
  let prevR = -1
  for (let k = 0; k <= segments; k++) {
    const t = k / segments
    const off = lean * t * t
    const cx = x + dx * off
    const cz = z + dz * off
    const y = height * (t - 0.12 * t * t * lean)
    const w = width * 0.5 * (1 - t) ** 0.8
    // the face normal points along the lean; mix in the sky
    const nx = dx * (1 - soft)
    const nz = dz * (1 - soft)
    const ny = soft + 0.2
    const shade = shadeFrom + (1 - shadeFrom) * t
    if (k === segments) {
      const tip = o.vert(cx, y, cz, nx, ny, nz, t, shade)
      o.tri(prevL, prevR, tip)
      break
    }
    const L = o.vert(cx - ax * w, y, cz - az * w, nx, ny, nz, t, shade)
    const R = o.vert(cx + ax * w, y, cz + az * w, nx, ny, nz, t, shade)
    if (prevL >= 0) {
      o.tri(prevL, prevR, R)
      o.tri(prevL, R, L)
    }
    prevL = L
    prevR = R
  }
}

/** The four corners of a box's faces (but the bottom): the face's normal, then corners as (side, top?, side). */
const BOX_FACES: ReadonlyArray<readonly [number, number, number, ReadonlyArray<readonly [number, number, number]>]> = [
  [
    0,
    1,
    0,
    [
      [-1, 1, -1],
      [-1, 1, 1],
      [1, 1, 1],
      [1, 1, -1],
    ],
  ],
  [
    1,
    0,
    0,
    [
      [1, 0, -1],
      [1, 1, -1],
      [1, 1, 1],
      [1, 0, 1],
    ],
  ],
  [
    -1,
    0,
    0,
    [
      [-1, 0, 1],
      [-1, 1, 1],
      [-1, 1, -1],
      [-1, 0, -1],
    ],
  ],
  [
    0,
    0,
    1,
    [
      [1, 0, 1],
      [1, 1, 1],
      [-1, 1, 1],
      [-1, 0, 1],
    ],
  ],
  [
    0,
    0,
    -1,
    [
      [-1, 0, -1],
      [-1, 1, -1],
      [1, 1, -1],
      [1, 0, -1],
    ],
  ],
]
/** How far up a wide blade stays two voxels across. */
const FOOT = 0.55

/**
 * A blade in voxels of `size` (blocks): a few thin upright boxes stepping along its lean, two voxels
 * across at the foot when it is `wide`, one at the tip.
 */
function voxelBlade(o: Builder, x: number, z: number, dx: number, dz: number, height: number, wide: boolean, lean: number, soft: number, size: number): void {
  const n = Math.max(1, Math.round(height / size))
  const snap = (v: number) => Math.round(v / size) * size
  // across the blade: along x or z, whichever the lean is not
  const alongX = Math.abs(dx) < Math.abs(dz)
  const box = (cx: number, cz: number, w: number, k0: number, k1: number) => {
    const hx = (alongX ? w : 1) * size * 0.5
    const hz = (alongX ? 1 : w) * size * 0.5
    for (const [nx, ny, nz, corners] of BOX_FACES) {
      const first = o.p.length / 3
      for (const [a, top, c] of corners) {
        const y = (top ? k1 : k0) * size
        const t = Math.min(1, y / (n * size))
        // the sides lean to the sky as the soft blades do, so a tuft is lit as one
        o.vert(cx + a * hx, y, cz + c * hz, nx * (1 - soft * 0.6), ny + 0.3 + soft * 0.4, nz * (1 - soft * 0.6), t, t)
      }
      o.tri(first, first + 1, first + 2)
      o.tri(first, first + 2, first + 3)
    }
  }
  let from = 0
  let px = snap(x)
  let pz = snap(z)
  let pw = wide ? 2 : 1
  for (let k = 1; k <= n; k++) {
    const t = (k + 0.5) / n
    const cx = snap(x + dx * lean * t * t)
    const cz = snap(z + dz * lean * t * t)
    const w = wide && t < FOOT ? 2 : 1
    if (k < n && cx === px && cz === pz && w === pw) continue
    box(px, pz, pw, from, k)
    from = k
    px = cx
    pz = cz
    pw = w
  }
}

/**
 * `blades` blades from a small root, fanning out softly with upward-biased normals for velvety grass.
 * With `voxel` (a voxel's size in blocks) the blades are drawn in little upright boxes instead.
 */
export function tuftShape(blades: number, height: number, voxel = 0): Shape {
  const o = new Builder()
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + rnd(i, 1) * 0.9
    const r = 0.045 + rnd(i, 2) * 0.065
    const dx = Math.cos(a)
    const dz = Math.sin(a)
    const h = height * (0.68 + rnd(i, 3) * 0.48)
    const lean = 0.11 + rnd(i, 5) * 0.14
    if (voxel) voxelBlade(o, dx * r, dz * r, dx, dz, h, true, lean, 0.88, voxel)
    else blade(o, dx * r, dz * r, dx, dz, h, 0.072 + rnd(i, 4) * 0.03, lean, 3, 0.88)
  }
  return o.done()
}

/** A cell of short grass (a block square about the origin): `blades` single blades, each its own root; in voxels of `voxel` blocks if given. */
export function turfShape(blades: number, height: number, voxel = 0): Shape {
  const o = new Builder()
  const root: number[] = []
  const side = Math.max(1, Math.ceil(Math.sqrt(blades)))
  for (let i = 0; i < blades; i++) {
    // spread over a grid, off its lines
    const x = ((i % side) + rnd(i, 31)) / side - 0.5
    const z = ((Math.floor(i / side) + rnd(i, 32)) * side) / Math.max(1, Math.ceil(blades / side)) / side - 0.5
    const a = rnd(i, 33) * Math.PI * 2
    const h = height * (0.6 + rnd(i, 34) * 0.7)
    const lean = height * (0.3 + rnd(i, 36) * 0.5)
    if (voxel) voxelBlade(o, x, z, Math.cos(a), Math.sin(a), h, false, lean, 0.9, voxel)
    else blade(o, x, z, Math.cos(a), Math.sin(a), h, 0.05 + rnd(i, 35) * 0.03, lean, 1, 0.9)
    while (root.length < (o.p.length / 3) * 2) root.push(x, z)
  }
  return { ...o.done(), root: Float32Array.from(root) }
}

/** Tall grass gone to seed: thin bent stalks, each with a feathery head (shade -1, which the plugin colours). */
export function plumeShape(height: number): Shape {
  const o = new Builder()
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rnd(i, 41)
    const dx = Math.cos(a)
    const dz = Math.sin(a)
    const h = height * (0.75 + rnd(i, 42) * 0.35)
    const lean = 0.1 + rnd(i, 43) * 0.12
    const x = dx * 0.03
    const z = dz * 0.03
    blade(o, x, z, dx, dz, h, 0.018, lean, 3, 0.8)
    blade(o, x, z, -dz, dx, h * 0.6, 0.05, 0.16, 3, 0.85)
    // the head: a slim diamond along the stalk's end, from two sides
    const tip = (t: number): [number, number, number] => [x + dx * lean * t * t, h * (t - 0.12 * t * t * lean), z + dz * lean * t * t]
    for (const [sx, sz] of [
      [-dz, dx],
      [dx, dz],
    ] as const) {
      const [ax, ay, az] = tip(0.78)
      const [bx, by, bz] = tip(0.92)
      const [cx, cy, cz] = tip(1.12)
      const lo = o.vert(ax, ay, az, dx * 0.3, 1, dz * 0.3, 0.8, -1)
      const l = o.vert(bx - sx * 0.022, by, bz - sz * 0.022, dx * 0.3, 1, dz * 0.3, 0.9, -1)
      const r = o.vert(bx + sx * 0.022, by, bz + sz * 0.022, dx * 0.3, 1, dz * 0.3, 0.9, -1)
      const hi = o.vert(cx, cy, cz, dx * 0.3, 1, dz * 0.3, 1, -1)
      o.tri(lo, l, r)
      o.tri(l, hi, r)
    }
  }
  return o.done()
}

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

/** Three-leaved clover: a few sprigs, each three round leaves on a short stalk. */
export function cloverShape(): Shape {
  const o = new Builder()
  for (let s = 0; s < 4; s++) {
    const a = rnd(s, 7) * Math.PI * 2
    const r = 0.04 + rnd(s, 8) * 0.12
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    const h = 0.07 + rnd(s, 9) * 0.06
    blade(o, x, z, Math.cos(a), Math.sin(a), h, 0.02, 0.02, 1, 0.5)
    for (let l = 0; l < 3; l++) {
      const b = a + (l / 3) * Math.PI * 2
      dome(o, x + Math.cos(b) * 0.045, h, z + Math.sin(b) * 0.045, 0.045, 6, 0.012, 1, 1, 0.75, 1)
    }
  }
  return o.done()
}

/** A smooth stone, flatter than round: a ring of points under a domed top. */
export function pebbleShape(): Shape {
  const o = new Builder()
  const rim = 9
  const r = 0.12
  const top = o.vert(0, 0.07, 0, 0, 1, 0, 0, 1)
  const ring: number[] = []
  for (let k = 0; k < rim; k++) {
    const a = (k / rim) * Math.PI * 2
    const rr = r * (0.8 + 0.35 * rnd(k, 11))
    ring.push(o.vert(Math.cos(a) * rr * 0.6, 0.045, Math.sin(a) * rr * 0.6, Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6, 0, 0.8))
  }
  const base: number[] = []
  for (let k = 0; k < rim; k++) {
    const a = (k / rim) * Math.PI * 2
    const rr = r * (0.8 + 0.35 * rnd(k, 11))
    base.push(o.vert(Math.cos(a) * rr, 0.0, Math.sin(a) * rr, Math.cos(a), 0.2, Math.sin(a), 0, 0.45))
  }
  for (let k = 0; k < rim; k++) {
    const n = (k + 1) % rim
    o.tri(top, ring[n]!, ring[k]!)
    o.tri(ring[k]!, ring[n]!, base[n]!)
    o.tri(ring[k]!, base[n]!, base[k]!)
  }
  return o.done()
}

/** A scallop shell: a ribbed fan, lighter on the ribs. */
export function shellShape(): Shape {
  const o = new Builder()
  const ribs = 7
  const r = 0.13
  const hinge = o.vert(0, 0.02, -r * 0.45, 0, 1, 0, 0, 0.6)
  const edge: number[] = []
  for (let k = 0; k <= ribs * 2; k++) {
    const a = Math.PI * 0.15 + (k / (ribs * 2)) * Math.PI * 0.7
    const rib = k % 2 === 0
    const rr = r * (rib ? 1 : 0.93)
    const x = Math.cos(a) * rr
    const z = Math.sin(a) * rr - r * 0.45
    edge.push(o.vert(x, rib ? 0.03 : 0.012, z, x, 1.2, z, 0, rib ? 1 : 0.55))
  }
  for (let k = 0; k < edge.length - 1; k++) o.tri(hinge, edge[k + 1]!, edge[k]!)
  return o.done()
}

/** A clump of reeds: tall leaves and a stalk with a brown seed head (shade 0 on the head, which the plugin colours). */
export function reedShape(height: number): Shape {
  const o = new Builder()
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rnd(i, 21)
    blade(o, Math.cos(a) * 0.04, Math.sin(a) * 0.04, Math.cos(a), Math.sin(a), height * (0.7 + rnd(i, 22) * 0.4), 0.05, 0.25 + rnd(i, 23) * 0.2, 4, 0.4, 0.15)
  }
  // the stalk, and a seed head on it (a little column of six sides)
  blade(o, 0, 0, 1, 0, height * 1.15, 0.025, 0.03, 3, 0.4, 0.15)
  const y0 = height * 1.0
  const y1 = height * 1.18
  const r = 0.035
  const lo: number[] = []
  const hi: number[] = []
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2
    lo.push(o.vert(Math.cos(a) * r, y0, Math.sin(a) * r, Math.cos(a), 0.3, Math.sin(a), 1, -1))
    hi.push(o.vert(Math.cos(a) * r, y1, Math.sin(a) * r, Math.cos(a), 0.6, Math.sin(a), 1, -1))
  }
  for (let k = 0; k < 6; k++) {
    const n = (k + 1) % 6
    o.tri(lo[k]!, hi[n]!, lo[n]!)
    o.tri(lo[k]!, hi[k]!, hi[n]!)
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

/**
 * A wildflower sprig: a thin stem with two leaves and a round flower head (shade -1 on the petals,
 * which the plugin colours per flower), a lighter eye in the middle.
 */
export function bloomShape(height: number): Shape {
  const o = new Builder()
  blade(o, 0, 0, 1, 0, height, 0.018, 0.02, 2, 0.4, 0.1)
  blade(o, 0.01, 0, 1, 0.3, height * 0.45, 0.04, 0.09, 2, 0.6)
  blade(o, -0.01, 0, -1, -0.2, height * 0.35, 0.035, 0.08, 2, 0.6)
  // the head: five petals round a centre, facing up and a little sideways
  const y = height
  const petals = 5
  const c = o.vert(0, y + 0.012, 0, 0, 1, 0, 1, -1)
  const ring: number[] = []
  for (let k = 0; k < petals * 2; k++) {
    const a = (k / (petals * 2)) * Math.PI * 2
    const r = k % 2 === 0 ? 0.11 : 0.05
    ring.push(o.vert(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3, 1, -1))
  }
  for (let k = 0; k < ring.length; k++) o.tri(c, ring[(k + 1) % ring.length]!, ring[k]!)
  return o.done()
}

/**
 * A soft compact weed: low rounded rosette leaves, a few gentle upright sprouts and `stalks` short
 * seed stalks with a pale dandelion puff on top — blends organically into the lawn instead of spiky agaves.
 */
export function weedShape(height: number, stalks: number): Shape {
  const o = new Builder()
  const leaves = 6
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * Math.PI * 2 + rnd(i, 11) * 0.45
    const dx = Math.cos(a)
    const dz = Math.sin(a)
    // low, broad, soft-lit leaves
    blade(o, dx * 0.025, dz * 0.025, dx, dz, height * (0.28 + rnd(i, 12) * 0.12), 0.13 + rnd(i, 13) * 0.03, 0.2 + rnd(i, 14) * 0.06, 3, 0.88, 0.15)
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + rnd(i, 15) * 1.1
    blade(o, 0, 0, Math.cos(a), Math.sin(a), height * (0.58 + rnd(i, 16) * 0.22), 0.065, 0.09 + rnd(i, 17) * 0.07, 3, 0.86, 0.1)
  }
  for (let i = 0; i < stalks; i++) {
    const a = rnd(i, 18) * Math.PI * 2
    const dx = Math.cos(a)
    const dz = Math.sin(a)
    const h = height * (0.82 + rnd(i, 19) * 0.24)
    const lean = 0.04 + rnd(i, 20) * 0.05
    blade(o, dx * 0.02, dz * 0.02, dx, dz, h, 0.022, lean, 2, 0.78, 0.25)
    // the seed puff: a small soft tuft over the stalk's top
    const tx = dx * (0.02 + lean)
    const tz = dz * (0.02 + lean)
    const ty = h * (1 - 0.12 * lean) + 0.01
    const c = o.vert(tx, ty + 0.036, tz, 0, 1, 0, 1, -1)
    const ring: number[] = []
    for (let k = 0; k < 8; k++) {
      const b = (k / 8) * Math.PI * 2
      const r = k % 2 === 0 ? 0.05 : 0.038
      ring.push(o.vert(tx + Math.cos(b) * r, ty, tz + Math.sin(b) * r, Math.cos(b) * 0.4, 1, Math.sin(b) * 0.4, 1, -1))
    }
    for (let k = 0; k < ring.length; k++) o.tri(c, ring[(k + 1) % ring.length]!, ring[k]!)
  }
  return o.done()
}
