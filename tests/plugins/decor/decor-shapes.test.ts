import { beforeAll, it, expect } from 'vitest'
import { ModelDefSchema, type ModelDef } from '../../../src/engine/models/defs'
import { repoJson5 } from '../../helpers/content'

let defs: ModelDef[] = []
beforeAll(() => {
  defs = ModelDefSchema.array().parse(repoJson5('content/decor/models.json5'))
})

it('draws every piece of decor in voxels', () => {
  const pieces = defs.filter((d) => d.layers)
  expect(pieces.length).toBeGreaterThan(25)
  expect(pieces.filter((d) => d.sdf).map((d) => d.id)).toEqual([])
})

it('draws what stands on the floor on a grid twice as fine, and leaves flat, hanging and joining pieces as they were', () => {
  const coarse = ['decor:fence', 'decor:rug_round', 'decor:rug_square', 'decor:painting', 'decor:wall_clock', 'decor:wall_shelf']
  const coarser = ['decor:fish_trophy', 'decor:butterfly_frame', 'decor:wreath']
  for (const d of defs.filter((m) => m.layers)) {
    const kept = coarse.includes(d.id) || coarser.includes(d.id)
    expect(d.scale, d.id).toBe(kept ? 1 / 16 : 1 / 32)
    // fine voxels stay plain faces: rounding them off makes a piece look like soap
    expect(d.style, d.id).toBe(kept ? 'auto' : 'blocks')
    // nothing grew: a piece takes no more than the two blocks across it had
    const across = Math.max(d.layers![0]!.length, d.layers![0]![0]!.length) * d.scale
    expect(across, d.id).toBeLessThanOrEqual(1.01)
  }
})
