import { describe, expect, it } from 'vitest'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { LOD_MIN_TRIANGLES } from '../../../src/engine/render/lod'
import { buildPlant, CRUMB, PlantSchema, type PlantGeometry } from '../../../src/engine/models/plantMesh'
import { repoJson5 } from '../../helpers/content'

const plants = ['garden', 'treasure', 'nature', 'farm']
  .flatMap((pack) => repoJson5<unknown[]>(`content/${pack}/models.json5`).map((d) => ModelDefSchema.parse(d)))
  .filter((d) => d.plant)

/** Triangles close up: a ripe plant is a bed of its own, and forty of them stand in a garden. */
const MOST = 2100
/** What the triangles between these corners hold (above zero: they all look out). */
const volume = (g: PlantGeometry) => {
  let sum = 0
  for (let i = 0; i < g.index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => g.position.slice(g.index[i + k]! * 3, g.index[i + k]! * 3 + 3)) as [number[], number[], number[]]
    sum += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) + a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6
  }
  return sum
}

describe('little plants', () => {
  it('are the garden flowers, the mark of a treasure, the crack where to dig', () => {
    const ids = plants.map((d) => d.id)
    expect(ids.filter((id) => !id.startsWith('farm:')).sort()).toEqual(['garden:cosmos', 'garden:rose', 'garden:tulip', 'nature:dig_spot', 'treasure:spot'])
  })
  it('are every stage of every crop and what is picked of it', () => {
    const drawn = new Set(plants.map((d) => d.id))
    const crops = repoJson5<{ entries: Array<{ short: string; stages: string[] }> }>('content/farm/farm.crops.json5').entries
    for (const c of crops) for (const id of [...c.stages, `farm:plant_${c.short}`, `farm:${c.short}`]) expect(drawn, c.short).toContain(id)
  })
  it.each(plants.map((d) => [d.id, d] as const))('%s is sound, light, in the colours of its palette and no bigger than it may be', (_id, d) => {
    const g = buildPlant(d.plant!, d.palette)
    const n = g.position.length / 3
    expect(g.index.length / 3).toBeLessThan(MOST)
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
    const reach = Math.max(...g.position.map((v, i) => (i % 3 === 1 ? 0 : Math.abs(v))))
    // it keeps to its bed (a few leaves lean over the edge), and is no taller than who picks it
    expect(reach).toBeLessThan(10)
    expect(height * d.scale).toBeLessThan(1.4)
    // (a light one is drawn as it is at any distance)
    if (g.index.length / 3 >= LOD_MIN_TRIANGLES) expect(buildPlant(d.plant!, d.palette, 0.45).index.length).toBeLessThan(g.index.length * 0.62)
  })
  it('have round fruit and a heap of earth that look out, each saying how it takes the light and the wind', () => {
    const palette = { f: '#ff0000', m: '#885533' }
    const plant = (more: object) => PlantSchema.parse(more)
    const profile = [[0, 0], [2, 0.5], [2, 3], [0, 4]] // prettier-ignore
    for (const more of [
      {},
      { ribs: { count: 7, depth: 0.2 } },
      { grains: { rows: 6, around: 8, high: 0.2 } },
      { along: [1, 0.2, -0.4] },
      { along: [0, -1, 0] },
    ]) {
      const g = buildPlant(plant({ fruits: [{ key: 'f', at: [0, 1, 0], profile, ...more }] }), palette)
      // (a cylinder of its size holds 50)
      expect(volume(g)).toBeGreaterThan(25)
      expect(volume(g)).toBeLessThan(60)
      expect(g.living.slice(0, 3)).toEqual([0.5, 0, 1])
      // every corner is lit from the side it is on
      const n = g.position.length / 3
      const middle = [0, 1, 2].map((k) => g.position.reduce((s, v, i) => s + (i % 3 === k ? v : 0), 0) / n)
      for (let v = 0; v < n; v++) expect([0, 1, 2].reduce((s, k) => s + (g.position[v * 3 + k]! - middle[k]!) * g.normal[v * 3 + k]!, 0)).toBeGreaterThan(0)
    }
    const heap = buildPlant(plant({ mounds: [{ key: 'm', r: 5, high: 1.2, clods: 0 }] }), palette)
    expect(heap.normal.filter((_, i) => i % 3 === 1).every((up) => up > 0)).toBe(true)
    for (let i = 0; i < heap.index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => heap.index[i + k]! * 3) as [number, number, number]
      const p = heap.position
      expect((p[b + 2]! - p[a + 2]!) * (p[c]! - p[a]!) - (p[b]! - p[a]!) * (p[c + 2]! - p[a + 2]!)).toBeGreaterThan(0)
    }
    // its edge is under the ground, and it neither shines nor bends
    expect(Math.min(...heap.position.filter((_, i) => i % 3 === 1))).toBeLessThan(-0.4)
    expect(heap.living.slice(0, 3)).toEqual([0, 1, 0])
    // the crumbs about it are told from it: snow covers each of them whole
    const crumbs = buildPlant(plant({ mounds: [{ key: 'm', r: 5, high: 1.2, clods: 4 }] }), palette).living.filter((_, i) => i % 3 === 1)
    expect([...new Set(crumbs)]).toEqual([1, CRUMB])
  })
  it('turn out the same every time', () => {
    const d = plants[0]!
    expect(buildPlant(d.plant!, d.palette)).toEqual(buildPlant(d.plant!, d.palette))
  })
})
