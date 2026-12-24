import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { buildThing, isSmall, type ModelBuild } from '../../../src/engine/models/thingMesh'
import { defaultPivot, parseLayers } from '../../../src/engine/models/voxelModel'
import { repoJson5, repoPath } from '../../helpers/content'

/** The packs whose models may be round: creatures, what they wear (the workshops sew clothes too), trees. Every other pack is a set of things. */
const ROUND = ['collection', 'core', 'nature', 'villagers', 'wardrobe', 'workshops']

/** The models of a pack (a list, or a file with `entries`); none where the pack has no models. */
const modelsOf = (pack: string) => {
  const file = `content/${pack}/models.json5`
  if (!existsSync(repoPath(file))) return []
  const raw = repoJson5(file)
  return (Array.isArray(raw) ? raw : (raw as { entries: unknown[] }).entries).map((d) => ModelDefSchema.parse(d))
}
const PACKS = readdirSync(repoPath('content'))

/** Triangles a thing may cost: small things are drawn many times over, big ones (stalls, houses) once. */
const BUDGET = (small: boolean) => (small ? 8000 : 48000)
/** As the game builds them, before anyone tunes it (look.ts hands these to the model library). */
const BUILD: ModelBuild = EngineConfigSchema.parse({}).render.models

const models = PACKS.flatMap(modelsOf).filter((d) => d.layers && !d.round && d.style !== 'blocks')

describe('things built from voxels', () => {
  it('keeps a small thing of many pieces in plain voxel faces: rounded off it looks like soap', () => {
    // a ball 9 voxels across in two colours: far more boxes than `maxBoxes`
    const layers = Array.from({ length: 9 }, (_, y) =>
      Array.from({ length: 9 }, (_, z) =>
        Array.from({ length: 9 }, (_, x) => ((x - 4) ** 2 + (y - 4) ** 2 + (z - 4) ** 2 <= 17 ? ((x + y) % 2 ? 'a' : 'b') : '.')).join(''),
      ),
    )
    const palette = { a: '#d05030', b: '#3060d0' }
    const m = parseLayers(layers, palette)
    const g = buildThing(m, defaultPivot(m), { style: 'auto', scale: 1 / 16, palette }, BUILD)
    expect(g.normal.length).toBeGreaterThan(0)
    expect([...g.normal].filter((n) => Math.abs(n) !== 0 && Math.abs(n) !== 1)).toEqual([])
  })

  it('draws the dishware 32 voxels to a block, in plain voxels and at least two colours', () => {
    const dishes = modelsOf('kitchen').filter((m) => m.id !== 'kitchen:stove')
    expect(dishes.length).toBeGreaterThan(0)
    for (const d of dishes) {
      expect(d.scale, d.id).toBe(1 / 32)
      expect(d.style, d.id).toBe('blocks')
      expect(new Set(d.layers!.flat().join('').replaceAll('.', '')).size, d.id).toBeGreaterThanOrEqual(2)
      // no wider than the nine sixteenths it took
      expect(d.layers![0]![0]!.length * d.scale, d.id).toBeLessThanOrEqual(9 / 16)
    }
  })

  it('draws the things of the farm and the festivals twice as fine, in plain voxels, at the size they were', () => {
    for (const pack of ['farm', 'festivals']) {
      const things = modelsOf(pack).filter((m) => m.layers)
      expect(things.length, pack).toBeGreaterThan(0)
      for (const d of things) {
        expect(d.scale, d.id).toBe(1 / 32)
        expect(d.style, d.id).toBe('blocks')
        // (the farm's beds are twelve sixteenths, a garland sixteen)
        expect(d.layers![0]![0]!.length * d.scale, d.id).toBeLessThanOrEqual(1)
        expect(d.layers![0]![0]!.length % 2, d.id).toBe(0)
      }
    }
  })

  it('rounds off no thing in the sets of things', () => {
    const rounded = PACKS.filter((pack) => !ROUND.includes(pack))
      .flatMap(modelsOf)
      .filter((d) => d.round || d.sdf)
    expect(rounded.map((d) => d.id)).toEqual([])
  })

  it('finds the models', () => expect(models.length).toBeGreaterThan(50))

  it('stays within its triangle budget', () => {
    const over: string[] = []
    for (const d of models) {
      const m = parseLayers(d.layers!, d.palette)
      const g = buildThing(
        m,
        d.pivot ?? defaultPivot(m),
        { style: d.style === 'bevel' ? 'bevel' : 'auto', scale: d.scale, parts: d.parts, palette: d.palette },
        BUILD,
      )
      const tris = g.index.length / 3
      if (tris > BUDGET(isSmall(m, d.scale))) over.push(`${d.id}: ${tris}`)
    }
    expect(over).toEqual([])
  })
})

describe('trees from a file', () => {
  const file = readFileSync(repoPath('content/nature/models/trees.glb'))
  const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8')) as {
    nodes: Array<{ name: string; mesh: number }>
    meshes: Array<{ primitives: Array<{ indices: number }> }>
    accessors: Array<{ count: number }>
  }
  const triangles = new Map(gltf.nodes.map((n) => [n.name, gltf.accessors[gltf.meshes[n.mesh]!.primitives[0]!.indices]!.count / 3]))
  const models = modelsOf('nature').filter((d) => d.mesh?.file === 'nature:trees')

  it("are all there, within a tree's budget, several times lighter far away", () => {
    expect(models.length).toBeGreaterThan(10)
    for (const { id, mesh } of models) {
      const near = triangles.get(mesh!.node)
      const far = triangles.get(mesh!.lod!)
      expect(near, id).toBeLessThanOrEqual(60_000)
      expect(far, id).toBeLessThan(near! / 3)
    }
  })
})
