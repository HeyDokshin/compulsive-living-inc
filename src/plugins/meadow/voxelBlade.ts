/** Grass in voxels (`grass: 'voxel'` in the config): blades of thin upright boxes. Pure. */
import type { Builder } from './builder'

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
export function voxelBlade(
  o: Builder,
  x: number,
  z: number,
  dx: number,
  dz: number,
  height: number,
  wide: boolean,
  lean: number,
  soft: number,
  size: number,
): void {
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
