/**
 * What a thing is put together from (pure, no three.js): the model split into boxes (greedy, per part), as many
 * as it has boards and posts. Parts are groups of palette characters that belong together (the light and the dark
 * stripe of the same planks): they are one piece and take the first character's color.
 */
import { voxelAt, type VoxelModel } from './voxelModel'

export interface Box {
  min: [number, number, number]
  /** Exclusive. */
  max: [number, number, number]
  /** Color index the box is painted with. */
  color: number
}

/**
 * Split a model into boxes: grow along x, then z, then y while every voxel belongs to the same part
 * and is still free. `partOf` maps a color index to its part (default: each color its own part).
 */
export function splitBoxes(m: VoxelModel, partOf: (color: number) => number = (c) => c): Box[] {
  const [sx, sy, sz] = m.size
  const used = new Uint8Array(sx * sy * sz)
  const at = (x: number, y: number, z: number) => x + z * sx + y * sx * sz
  const part = (x: number, y: number, z: number) => {
    const c = voxelAt(m, x, y, z)
    return c ? partOf(c) : 0
  }
  const free = (x: number, y: number, z: number, p: number) => !used[at(x, y, z)] && part(x, y, z) === p
  const boxes: Box[] = []
  for (let y = 0; y < sy; y++)
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++) {
        const p = part(x, y, z)
        if (!p || used[at(x, y, z)]) continue
        let x1 = x + 1
        while (x1 < sx && free(x1, y, z, p)) x1++
        let z1 = z + 1
        grow: while (z1 < sz) {
          for (let i = x; i < x1; i++) if (!free(i, y, z1, p)) break grow
          z1++
        }
        let y1 = y + 1
        grow: while (y1 < sy) {
          for (let k = z; k < z1; k++) for (let i = x; i < x1; i++) if (!free(i, y1, k, p)) break grow
          y1++
        }
        for (let j = y; j < y1; j++) for (let k = z; k < z1; k++) for (let i = x; i < x1; i++) used[at(i, j, k)] = 1
        boxes.push({ min: [x, y, z], max: [x1, y1, z1], color: voxelAt(m, x, y, z) })
      }
  return boxes
}

/**
 * Which palette colors are drawn as one part: neighbouring shades (the light and the dark stripe of
 * the same planks) closer than `threshold` (sum of RGB differences, 0…765) merge into the first of
 * them; clearly different colors (a dark frame on light planks) stay apart. `same(a, b)` can forbid a
 * merge (different materials). Returns, per color index, the color index of its part.
 */
export function shadeParts(colors: readonly string[], threshold: number, same: (a: number, b: number) => boolean = () => true): number[] {
  const rgb = colors.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) || 0))
  const out = colors.map((_, i) => i)
  for (let i = 1; i < colors.length; i++)
    for (let j = 1; j < i; j++) {
      if (out[j] !== j) continue
      const d = Math.abs(rgb[i]![0]! - rgb[j]![0]!) + Math.abs(rgb[i]![1]! - rgb[j]![1]!) + Math.abs(rgb[i]![2]! - rgb[j]![2]!)
      if (d < threshold && same(i, j)) {
        out[i] = j
        break
      }
    }
  return out
}
