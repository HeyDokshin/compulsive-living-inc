/** The furniture pack (tools/models/furniture.py): light enough for the one-file game, every zone known. */
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const FILE = 'content/decor/models/furniture.glb'
interface Gltf {
  nodes: Array<{ name: string; mesh: number; extras?: { mean?: number[] } }>
  meshes: Array<{ primitives: Array<{ indices: number; material: number; attributes: { POSITION: number } }> }>
  accessors: Array<{ count: number; min: number[]; max: number[] }>
  materials: Array<{ normalTexture?: object; pbrMetallicRoughness: { baseColorTexture?: object; metallicRoughnessTexture?: object } }>
}
const file = existsSync(FILE) ? readFileSync(FILE) : Buffer.alloc(0)
const gltf = (file.length ? JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8')) : { nodes: [] }) as Gltf
const node = (name: string) => gltf.nodes.find((n) => n.name === name)
const prim = (name: string) => gltf.meshes[node(name)!.mesh]!.primitives[0]!
const triangles = (name: string) => gltf.accessors[prim(name).indices]!.count / 3

/** Most triangles close up. */
const BUDGET = { bed: 4000, chest: 2600, table: 1600, coffee_table: 1600, stool: 1800, bar_stool: 1800, table_lamp: 1800, floor_lamp: 1800 }
const names = Object.keys(BUDGET) as Array<keyof typeof BUDGET>

describe('the furniture pack', () => {
  it('has every thing and its far copy', () => {
    for (const n of names) for (const id of [n, `${n}_lod`]) expect(node(id), id).toBeDefined()
  })

  it('stays small', () => expect(file.length).toBeLessThanOrEqual(1_200_000))

  it('stays within its triangles, far copies a third of them', () => {
    for (const n of names) {
      expect(triangles(n), n).toBeLessThanOrEqual(BUDGET[n])
      expect(triangles(`${n}_lod`), n).toBeLessThanOrEqual(triangles(n) / 3)
    }
  })

  it('has a picture, a relief and a mask of zones, and how light each zone is', () => {
    for (const n of names) {
      const m = gltf.materials[prim(n).material]!
      expect(m.normalTexture).toBeDefined()
      expect(m.pbrMetallicRoughness.baseColorTexture).toBeDefined()
      expect(m.pbrMetallicRoughness.metallicRoughnessTexture).toBeDefined()
      const mean = node(n)!.extras!.mean!
      expect(mean).toHaveLength(3)
      expect(Math.min(mean[0]!, mean[1]!), n).toBeGreaterThan(0)
    }
  })

  it('keeps the table as high as before (things stand on it in saves), the coffee table low', () => {
    const ratio = (n: string) => {
      const p = gltf.accessors[prim(n).attributes.POSITION]!
      const d = p.max.map((v, i) => v - p.min[i]!)
      return d[1]! / Math.max(d[0]!, d[2]!)
    }
    expect(Math.abs(ratio('table') - 0.69)).toBeLessThan(0.01)
    expect(Math.abs(ratio('coffee_table') - 0.45)).toBeLessThan(0.01)
  })
})
