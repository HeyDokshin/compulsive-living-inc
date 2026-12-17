/** The furniture pack (tools/models/furniture.py): light enough for the one-file game, every zone known. */
import { existsSync, readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { ModelDefSchema, type ModelDef } from '../src/engine/models/defs'
import { paintKey } from '../src/engine/models/paintMaterial'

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

describe('models painted by zones', () => {
  const defs = (JSON5.parse(readFileSync('content/decor/models.json5', 'utf8')) as unknown[]).map((d) => ModelDefSchema.parse(d))
  const set = defs.filter((d) => d.mesh?.file === 'decor:furniture')

  it('are the nine things of the set, each with its node and far copy in the pack', () => {
    expect(set.map((d) => d.id.slice(6)).sort()).toEqual(['bar_stool', 'bed', 'casket', 'chest', 'coffee_table', 'floor_lamp', 'stool', 'table', 'table_lamp'])
    for (const d of set) {
      expect(node(d.mesh!.node), d.id).toBeDefined()
      expect(node(d.mesh!.lod!), d.id).toBeDefined()
      expect(d.mesh!.paint, d.id).toBeDefined()
      for (const zone of ['a', 'b', 'c']) expect(d.palette[zone], `${d.id} ${zone}`).toBeTruthy()
    }
  })

  it('are told apart by the colour of any zone and by the pattern, whatever the order', () => {
    const bed = set.find((d) => d.id === 'decor:bed')!
    const key = (palette: Record<string, string>, pattern?: { material: string; color: string; tile: number }) => paintKey(bed, palette, pattern)
    const paints: Array<Record<string, string>> = [{}, { a: '#ffffff' }, { b: '#ffffff' }, { c: '#000000' }]
    const looks = paints.map((p) => key(p))
    expect(new Set(looks).size).toBe(4)
    expect(key({ a: '#111111', b: '#222222' })).toBe(key({ b: '#222222', a: '#111111' }))
    expect(key({ p: '#123456' })).toBe(key({})) // not a zone: the same look
    expect(key({}, { material: 'core:motif_dots', color: '#ffffff', tile: 5 })).not.toBe(key({}))
  })

  it('leave other models alone', () => {
    const plain = { id: 'x:y', palette: {}, mesh: { file: 'x:f', node: 'n', size: 1, bright: 1 } } as unknown as ModelDef
    expect(paintKey(plain, { a: '#ffffff' })).toBe('')
  })
})
