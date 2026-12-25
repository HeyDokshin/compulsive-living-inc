import { describe, expect, it } from 'vitest'
import { Shape, treeSize } from '../../../src/plugins/nature/size'
import { repoJson5 } from '../../helpers/content'

const shape = Shape.parse({})

describe('a tree’s sizes go with its scale', () => {
  it('a grown tree at 1/6: trunk, snow, crown and shade as measured in its own voxels', () => {
    const s = treeSize(1 / 6, shape, 2)
    expect(s.scale).toBeCloseTo(1 / 6, 9)
    expect(s.trunk).toBeCloseTo(0.39, 2)
    expect(s.snowReach).toBeCloseTo(3.9, 2)
    expect(s.snowHeight).toBeCloseTo(3.3, 2)
    expect(s.crown).toBeCloseTo(2.4, 2)
    expect(s.shade).toBeCloseTo(1.275, 3)
  })

  it('everything grows together: half the scale is half of each', () => {
    const a = treeSize(1 / 6, shape, 2)
    const b = treeSize(1 / 12, shape, 2)
    for (const k of ['scale', 'trunk', 'snowReach', 'snowHeight', 'crown', 'shade'] as const) expect(b[k]).toBeCloseTo(a[k] / 2, 9)
  })

  it('a young tree is 0.6 of a grown one, shade and crown too; its trunk stays as thick to walk past', () => {
    const grown = treeSize(1 / 6, shape, 2)
    const young = treeSize(1 / 6, shape, 1)
    expect(young.scale).toBeCloseTo(grown.scale * 0.6, 9)
    expect(young.shade).toBeCloseTo(grown.shade * 0.6, 9)
    expect(young.crown).toBeCloseTo(grown.crown * 0.6, 9)
    expect(young.trunk).toBe(grown.trunk)
  })

  it('a trunk never fills its cell, however big the tree', () => {
    expect(treeSize(0.2, shape, 2).trunk).toBeLessThanOrEqual(0.49)
    expect(treeSize(1, shape, 2).trunk).toBe(0.49)
  })

  it('a stump is drawn at the tree’s scale (its model has none of its own)', () => {
    const models = repoJson5<Array<{ id: string; scale?: number }>>('content/nature/models.json5')
    const stump = models.find((m) => m.id === 'nature:stump')
    expect(stump).toBeDefined()
    expect(stump!.scale).toBeUndefined()
    expect(treeSize(1 / 6, shape, 2).stumpShade).toBeCloseTo(0.75, 3)
  })
})
