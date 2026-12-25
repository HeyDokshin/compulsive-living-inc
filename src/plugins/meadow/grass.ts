/**
 * The lawn's own shapes: a tuft, a cell of short turf, grass gone to seed. Each is made twice from the same numbers:
 * `fine` for the few blocks round where the camera looks (blades folded along a midrib, curved, with dry tips and
 * small ones between them), coarse for all the rest — the same blades in the same places with fewer pieces, so that
 * where one takes over from the other is not seen. Pure; tested in tests/plugins/meadow/grass.test.ts.
 */
import { Builder, HEAD, leaf, rnd, stem, type Shape } from './builder'
import { voxelBlade } from './voxelBlade'

/** Blades start this far under the ground: on a slope their feet do not hang over it. */
export const SUNK = 0.02
/** A coarse blade is this much wider: it stands for the fine one with the small ones round it. */
const COARSE = 1.18

interface Blade {
  x: number
  z: number
  yaw: number
  length: number
  width: number
  rise: number
  curl: number
  /** Its end is dry (0…1). */
  dry: number
}

function blade(o: Builder, b: Blade, fine: boolean, rows: number, soft: number, cols = fine ? 2 : 1, wide = COARSE): void {
  leaf(
    o,
    {
      x: b.x,
      y: -SUNK,
      z: b.z,
      yaw: b.yaw,
      rise: b.rise,
      curl: b.curl,
      length: b.length,
      width: b.width * (fine ? 1 : wide),
      cup: 0.5,
      outline: 'blade',
      rows,
      cols,
    },
    // (over 1 the shade turns to straw)
    { soft, from: 0, to: 1 + b.dry, rib: cols > 1 ? 0.1 : 0 },
  )
}

/** `blades` blades fanning out of a small root, the outer ones lower. With `voxel` (a voxel's size in blocks) they are little upright boxes instead. `wide`: how much wider than a fine blade a coarse one is. */
export function tuftShape(blades: number, height: number, voxel = 0, fine = false, wide = COARSE): Shape {
  const o = new Builder()
  for (let i = 0; i < blades; i++) {
    const yaw = (i / blades) * Math.PI * 2 + rnd(i, 1) * 0.9
    const r = 0.02 + rnd(i, 2) * 0.06
    const x = Math.cos(yaw) * r
    const z = Math.sin(yaw) * r
    if (voxel) {
      voxelBlade(o, x, z, Math.cos(yaw), Math.sin(yaw), height * (0.68 + rnd(i, 3) * 0.48), true, 0.11 + rnd(i, 5) * 0.14, 0.88, voxel)
      continue
    }
    // (every third stands up in the middle, the rest lean out and bow)
    const upright = i % 3 === 0
    const length = height * (upright ? 1.02 + rnd(i, 3) * 0.3 : 0.78 + rnd(i, 3) * 0.42)
    const rise = upright ? 1.5 - rnd(i, 5) * 0.12 : 1.28 - rnd(i, 5) * 0.2
    const curl = upright ? -0.25 - rnd(i, 6) * 0.35 : -0.65 - rnd(i, 6) * 0.6
    blade(
      o,
      { x, z, yaw, length, width: 0.042 + rnd(i, 4) * 0.018, rise, curl, dry: rnd(i, 7) > 0.68 ? 0.5 + rnd(i, 8) * 0.4 : 0 },
      fine,
      fine ? 4 : 2,
      0.72,
      fine ? 2 : 1,
      wide,
    )
  }
  o.stand(0, 0)
  if (fine && !voxel) {
    // short new blades round the foot
    for (let i = 0; i < blades; i++) {
      const yaw = (i / blades) * Math.PI * 2 + 0.5 + rnd(i, 11)
      const r = 0.03 + rnd(i, 12) * 0.08
      const x = Math.cos(yaw) * r
      const z = Math.sin(yaw) * r
      blade(
        o,
        { x, z, yaw, length: height * (0.3 + rnd(i, 13) * 0.32), width: 0.026 + rnd(i, 14) * 0.01, rise: 1.25, curl: -0.4 - rnd(i, 15) * 0.7, dry: 0 },
        true,
        3,
        0.8,
        1,
      )
    }
    o.stand(0, 0, true)
  }
  return o.done()
}

/** A cell of short grass (a block square about the origin): `blades` single blades, each its own root, and when `fine` two or so more beside each. */
export function turfShape(blades: number, height: number, voxel = 0, fine = false): Shape {
  const o = new Builder()
  const side = Math.max(1, Math.ceil(Math.sqrt(blades)))
  const more = Math.max(1, Math.min(MORE_TURF, Math.floor(FULL_TURF / blades)))
  for (let i = 0; i < blades; i++) {
    // spread over a grid, off its lines
    const x = ((i % side) + rnd(i, 31)) / side - 0.5
    const z = ((Math.floor(i / side) + rnd(i, 32)) * side) / Math.max(1, Math.ceil(blades / side)) / side - 0.5
    const yaw = rnd(i, 33) * Math.PI * 2
    const h = height * (0.6 + rnd(i, 34) * 0.7)
    if (voxel) {
      voxelBlade(o, x, z, Math.cos(yaw), Math.sin(yaw), h, false, height * (0.3 + rnd(i, 36) * 0.5), 0.9, voxel)
      o.stand(x, z)
      continue
    }
    blade(
      o,
      {
        x,
        z,
        yaw,
        length: h * 1.12,
        width: 0.026 + rnd(i, 35) * 0.012,
        rise: 1.46 - rnd(i, 36) * 0.22,
        curl: -0.25 - rnd(i, 37) * 0.6,
        dry: rnd(i, 38) > 0.8 ? 0.7 : 0,
      },
      fine,
      fine ? 3 : 1,
      0.8,
      fine && blades <= RIBBED ? 2 : 1,
    )
    o.stand(x, z)
    if (!fine) continue
    for (let k = 0; k < more; k++) {
      const a = yaw + 1.6 + k * 2.1 + rnd(i, 41 + k)
      const r = 0.02 + rnd(i, 51 + k) * 0.09
      blade(
        o,
        {
          x: x + Math.cos(a) * r,
          z: z + Math.sin(a) * r,
          yaw: a,
          length: h * (0.5 + rnd(i, 61 + k) * 0.5),
          width: 0.02 + rnd(i, 71 + k) * 0.01,
          rise: 1.42 - rnd(i, 81 + k) * 0.3,
          curl: -0.3 - rnd(i, 91 + k) * 0.6,
          dry: 0,
        },
        false,
        2,
        0.84,
      )
      o.stand(x, z, true)
    }
  }
  const root = new Float32Array((o.foot.length / 3) * 2)
  for (let v = 0; v < root.length / 2; v++) {
    root[v * 2] = o.foot[v * 3]!
    root[v * 2 + 1] = o.foot[v * 3 + 1]!
  }
  return { ...o.done(), root }
}
/** Small blades beside each one, until a cell has about as many as it can show; and how thick turf may be for its blades to have midribs. */
const MORE_TURF = 4
const FULL_TURF = 96
const RIBBED = 30

/** Tall grass gone to seed: thin bowed stalks, each with a head of little spikes (which the plugin colours), over a few long blades. */
export function plumeShape(height: number, fine = false): Shape {
  const o = new Builder()
  const stalks = 5
  for (let i = 0; i < stalks; i++) {
    const yaw = (i / stalks) * Math.PI * 2 + rnd(i, 41)
    const dx = Math.cos(yaw)
    const dz = Math.sin(yaw)
    const h = height * (0.75 + rnd(i, 42) * 0.35)
    const lean = 0.08 + rnd(i, 43) * 0.12
    const x = dx * 0.025
    const z = dz * 0.025
    const on = (t: number): [number, number, number] => [x + dx * lean * t ** 2.4, h * t - SUNK, z + dz * lean * t ** 2.4]
    stem(
      o,
      (fine ? [0, 0.45, 0.8, 1] : [0, 0.6, 1]).map((t) => [...on(t), 0.0055 - 0.003 * t] as const),
      3,
      [0, 1],
      [0, 1],
      0.7,
    )
    blade(o, { x, z, yaw: yaw + 1.4, length: h * 0.62, width: 0.034, rise: 1.3, curl: -0.9, dry: 0.4 }, fine, fine ? 5 : 2, 0.8)
    // the head: spikes in turn left and right along the last third of the stalk, shorter to its tip
    const spikes = fine ? 9 : 3
    for (let k = 0; k < spikes; k++) {
      const t = 0.68 + (k / (spikes - 1)) * 0.32
      const [sx, sy, sz] = on(t)
      const size = (fine ? 0.075 : 0.17) * (1 - 0.45 * (k / (spikes - 1)))
      leaf(
        o,
        {
          x: sx,
          y: sy,
          z: sz,
          yaw: yaw + (k % 2 ? 1 : -1) * 1.35 + rnd(k, 44) * 0.5,
          rise: 1.15,
          curl: -0.3,
          length: size,
          width: size * 0.34,
          cup: 0.6,
          outline: 'leaf',
          rows: 2,
          cols: 1,
        },
        { soft: 0.75, from: HEAD - 0.25, to: HEAD, bendFrom: Math.min(1, t), bendTo: 1 },
      )
    }
  }
  o.stand(0, 0)
  return o.done()
}
