/** The cloth of a tent: striped canvas with its seams and stitches, hung over the shapes of `tentShape.ts`, stirred by the wind. */
import type { Point } from './tentShape'
import type { DrawnRoom, Material, Three } from './types'

/** Two stripes of the cloth are so wide (blocks; five to a side of a small tent, as from outside); its picture repeats with them. */
export const STRIPES = 1.6
const SIZE = 512

/** Two stripes, a flat seam between them sewn down on both sides, the weave of the threads. */
export function clothPicture(T: Three, colors: readonly [string, string], pictures: number): InstanceType<Three['CanvasTexture']> {
  const c = document.createElement('canvas')
  c.width = c.height = SIZE
  const g = c.getContext('2d')!
  const half = SIZE / 2
  colors.forEach((color, i) => {
    g.fillStyle = color
    g.fillRect(i * half, 0, half, SIZE)
  })
  // threads: fine light and dark lines both ways, some thicker than others
  for (let i = 0; i < SIZE; i += 2) {
    const k = Math.sin(i * 12.9898) * 43758.5453
    const thick = 0.02 + 0.05 * (k - Math.floor(k))
    g.fillStyle = `rgba(70,50,30,${thick})`
    g.fillRect(i, 0, 1, SIZE)
    g.fillRect(0, (i * 7) % SIZE, SIZE, 1)
    g.fillStyle = `rgba(255,255,255,${thick})`
    g.fillRect(i + 1, 0, 1, SIZE)
  }
  for (const x of [0, half]) {
    const at = x + 14
    g.fillStyle = 'rgba(80,55,35,.12)'
    g.fillRect(x, 0, 28, SIZE)
    g.fillStyle = 'rgba(60,40,25,.28)'
    g.fillRect(x, 0, 2, SIZE)
    g.fillRect(x + 27, 0, 2, SIZE)
    g.fillStyle = 'rgba(255,248,230,.8)'
    for (let y = 4; y < SIZE; y += 16) for (const s of [at - 9, at + 8]) g.fillRect(s, y, 2, 9)
  }
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = pictures
  return t
}

export type Shape = (u: number, v: number, out: Point) => void

export interface Cloth {
  mesh: InstanceType<Three['Mesh']>
  /** Moved by the wind: `time` (s), how strong. Looks alike from frame to frame: no more than a stir. */
  stir(time: number, strength: number): void
}

/**
 * A piece of cloth over `shape` (u, v: 0…1) from `at`. `along`: the axis its stripes stand across (0: x, 2: z); `loose`: how
 * freely it moves at (u, v), 0 where it is tied.
 */
export function hangCloth(
  { T, make }: Pick<DrawnRoom, 'T' | 'make'>,
  mat: Material,
  at: Point,
  shape: Shape,
  grid: readonly [number, number],
  along: 0 | 2,
  loose: (u: number, v: number) => number = () => 0,
): Cloth {
  const [nu, nv] = grid
  const count = (nu + 1) * (nv + 1)
  const still = new Float32Array(count * 3)
  const uv = new Float32Array(count * 2)
  const free = new Float32Array(count)
  const index: number[] = []
  const p: Point = [0, 0, 0]
  for (let j = 0, n = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++, n++) {
      shape(i / nu, j / nv, p)
      still.set([p[0] + at[0], p[1] + at[1], p[2] + at[2]], n * 3)
      uv[n * 2] = p[along] / STRIPES
      // (down a slope as far as it is long)
      uv[n * 2 + 1] = (along === 2 ? Math.hypot(p[0], p[1]) : p[1]) / STRIPES
      free[n] = loose(i / nu, j / nv)
      if (i < nu && j < nv) index.push(n, n + 1, n + nu + 1, n + 1, n + nu + 2, n + nu + 1)
    }
  }
  const geo = make.own(new T.BufferGeometry())
  const position = new T.BufferAttribute(new Float32Array(still), 3)
  geo.setAttribute('position', position)
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  const normal = geo.getAttribute('normal')
  const calm = new Float32Array(normal.array)
  const mesh = new T.Mesh(geo, mat)
  mesh.receiveShadow = true
  const run = along
  return {
    mesh,
    stir(time, strength) {
      const pos = position.array
      const nor = normal.array
      for (let n = 0, k = 0; n < count; n++, k += 3) {
        const f = free[n]! * strength
        if (f === 0) continue
        const a = still[k + run]! * 2.1 + still[k + 1]! * 1.4 - time * 2.3
        const push = f * (Math.sin(a) + 0.5 * Math.sin(a * 1.7 + time))
        const turn = f * (Math.cos(a) + 0.8 * Math.cos(a * 1.7 + time)) * 3.2
        for (let c = 0; c < 3; c++) {
          pos[k + c] = still[k + c]! + calm[k + c]! * push
          nor[k + c] = calm[k + c]!
        }
        nor[k + run]! -= turn
      }
      position.needsUpdate = true
      normal.needsUpdate = true
    },
  }
}
