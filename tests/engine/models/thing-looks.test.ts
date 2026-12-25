/** What each voxel of a thing is made of: named, or guessed from its colour, wood along the board it is in. */
import { describe, expect, it } from 'vitest'
import { looksOf, withLooks, type LooksOf } from '../../../src/engine/models/thingLooks'
import type { VoxelModel } from '../../../src/engine/models/voxelModel'
import { HARD_SURFACES } from '../../../src/engine/render/hardSurfaces'

// a board of colour 1 along x (4 × 1 × 1) with a post of colour 1 on its end, a stone of colour 2 on the other
const model = { size: [4, 3, 1], voxels: new Uint8Array([1, 1, 1, 1, 2, 0, 0, 1, 0, 0, 0, 1]) } as unknown as VoxelModel
const box = (min: [number, number, number], max: [number, number, number], color: number) => ({ min, max, color })
const boxes = [box([0, 0, 0], [4, 1, 1], 1), box([0, 1, 0], [1, 2, 1], 2), box([3, 1, 0], [4, 3, 1], 1)]
const of = (more: Partial<LooksOf> = {}): LooksOf => ({
  paint: (c) => c,
  named: () => undefined,
  suggests: (c) => (c === 1 ? 'core:wood' : 'core:stone'),
  ...more,
})

describe('the looks of a thing', () => {
  it('runs the grain of wood along the board, stone stays stone, and the colours come back', () => {
    const looks = looksOf(model, boxes, of())
    const at = (x: number, y: number) => looks.kind[looks.model.voxels[x + y * 4]!]
    expect(at(1, 0)).toBe(HARD_SURFACES['wood-x'])
    expect(at(3, 2)).toBe(HARD_SURFACES['wood-y'])
    expect(at(0, 1)).toBe(HARD_SURFACES.stone)
    const data = withLooks(
      { position: [], normal: [], index: [], colorIndex: [looks.model.voxels[1]!, looks.model.voxels[11]!, looks.model.voxels[4]!] },
      looks,
    )
    expect(data.colorIndex).toEqual([1, 1, 2])
    expect(data.kind).toEqual([HARD_SURFACES['wood-x'], HARD_SURFACES['wood-y'], HARD_SURFACES.stone])
    expect(model.voxels[0]).toBe(1)
  })

  it('what the model names goes before the guess', () => {
    const looks = looksOf(model, boxes, of({ named: (c) => (c === 2 ? 'brick' : 'metal') }))
    expect(new Set(looks.kind.slice(1))).toEqual(new Set([HARD_SURFACES.brick, HARD_SURFACES.metal]))
  })
})
