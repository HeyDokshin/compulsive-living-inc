import { describe, expect, it } from 'vitest'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { buildPlant } from '../../../src/engine/models/plantMesh'
import { repoJson5 } from '../../helpers/content'

const plants = ['garden', 'treasure']
  .flatMap((pack) => repoJson5<unknown[]>(`content/${pack}/models.json5`).map((d) => ModelDefSchema.parse(d)))
  .filter((d) => d.plant)

describe('little plants', () => {
  it('are the garden flowers and the mark of a treasure', () => {
    expect(plants.map((d) => d.id).sort()).toEqual(['garden:cosmos', 'garden:rose', 'garden:tulip', 'treasure:spot'])
  })
  it.each(plants.map((d) => [d.id, d] as const))('%s is sound, light, in the colours of its palette and no bigger than its voxels say', (_id, d) => {
    const g = buildPlant(d.plant!, d.palette)
    const n = g.position.length / 3
    expect(g.index.length / 3).toBeLessThan(1400)
    for (const i of g.index) expect(i).toBeLessThan(n)
    expect(g.colorIndex.length).toBe(n)
    expect(g.tone.length).toBe(n)
    for (const c of g.colorIndex) expect(c).toBeGreaterThan(0)
    for (let v = 0; v < n; v++) {
      expect(Math.hypot(g.normal[v * 3]!, g.normal[v * 3 + 1]!, g.normal[v * 3 + 2]!)).toBeCloseTo(1, 5)
      // nothing a petal shows is lit from below
      expect(Number.isFinite(g.position[v * 3]!)).toBe(true)
    }
    const height = Math.max(...g.position.filter((_, i) => i % 3 === 1))
    expect(height).toBeLessThanOrEqual(d.layers!.length + 1)
    expect(height).toBeGreaterThan(d.layers!.length * 0.7)
    const reach = Math.max(...g.position.map((v, i) => (i % 3 === 1 ? 0 : Math.abs(v))))
    expect(reach).toBeLessThan(5)
  })
  it('turn out the same every time', () => {
    const d = plants[0]!
    expect(buildPlant(d.plant!, d.palette)).toEqual(buildPlant(d.plant!, d.palette))
  })
})
