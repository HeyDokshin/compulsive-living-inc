/**
 * What every voxel of a thing is made of (pure, no three.js): what its model names (`surface`), else what its colour
 * suggests; the grain of wood runs along the longest side of the board it is in.
 */
import { HARD_SURFACES, type HardSurface } from '../render/hardSurfaces'
import type { Box } from './pieces'
import type { GeometryData, VoxelModel } from './voxelModel'

const BY_COLOR: Record<string, HardSurface | 'wood'> = {
  'core:wood': 'wood',
  'core:stone': 'stone',
  'core:plaster': 'plaster',
  'core:leaves': 'paint',
  'core:painted': 'paint',
}
const GRAIN = ['wood-x', 'wood-y', 'wood-z'] as const

export interface LooksOf {
  /** The colour index a voxel's colour is painted with. */
  paint: (color: number) => number
  /** The surface a colour index was given by the model (undefined: by its colour). */
  named: (color: number) => HardSurface | 'wood' | undefined
  /** The generated surface its colour suggests (`surfaceFor`). */
  suggests: (color: number) => string
}

export interface Looks {
  /** The same voxels, each numbered by its look. */
  model: VoxelModel
  /** Look → colour index, look → surface number. */
  color: number[]
  kind: number[]
}

export function looksOf(m: VoxelModel, boxes: readonly Box[], of: LooksOf): Looks {
  const voxels = new Uint8Array(m.voxels.length)
  const color = [0]
  const kind = [0]
  const known = new Map<number, number>()
  const [sx, , sz] = m.size
  for (const b of boxes) {
    const long = [0, 1, 2].reduce((best, k) => (b.max[k]! - b.min[k]! > b.max[best]! - b.min[best]! ? k : best), 0)
    for (let y = b.min[1]; y < b.max[1]; y++)
      for (let z = b.min[2]; z < b.max[2]; z++)
        for (let x = b.min[0]; x < b.max[0]; x++) {
          const i = x + z * sx + y * sx * sz
          const own = m.voxels[i]!
          let look = known.get(own * 3 + long)
          if (look === undefined) {
            const name = of.named(own) ?? BY_COLOR[of.suggests(own)] ?? 'plain'
            const c = of.paint(own)
            const k = HARD_SURFACES[name === 'wood' ? GRAIN[long]! : name]
            look = color.findIndex((v, n) => n > 0 && v === c && kind[n] === k)
            // (a byte a voxel: a model of very many colours takes the look its last ones have)
            if (look < 0) look = color.length < 255 ? color.push(c) - 1 : 254
            kind[look] ??= k
            known.set(own * 3 + long, look)
          }
          voxels[i] = look
        }
  }
  return { model: { ...m, voxels }, color, kind }
}

/** Geometry built from the numbered model, back in the thing's own colours, each vertex with its surface. */
export function withLooks(data: GeometryData, looks: Looks): GeometryData {
  data.kind = data.colorIndex.map((l) => looks.kind[l]!)
  data.colorIndex = data.colorIndex.map((l) => looks.color[l]!)
  return data
}
