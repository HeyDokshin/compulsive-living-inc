/** Made things as the library hands them out: by themselves, many at once, still, dyed, on quick graphics. */
import { readdirSync, readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { Box3, InstancedMesh, Mesh, type BufferGeometry, type Object3D } from 'three'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ModelDefSchema, RigDefSchema, type ModelDef } from '../../../src/engine/models/defs'
import { buildMade, facesOf } from '../../../src/engine/models/made'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { Registry } from '../../../src/engine/registry/Registry'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { repoJson5 } from '../../helpers/content'

const models = new Registry('models', ModelDefSchema)
let lib: ModelLibrary

const cupboard = (id: string, more: object = {}) =>
  ModelDefSchema.parse({
    id,
    scale: 0.0625,
    palette: { w: '#a56d3f', b: '#ecbd5e', g: '#cfe6ee', c: '#c94f4f' },
    made: {
      of: { w: 'wood', b: 'brass', g: 'glass', c: 'cloth' },
      dye: 'c',
      shapes: [
        { is: 'board', key: 'w', from: [-6, 1, 0], to: [6, 1, 0], size: [8, 2] },
        { is: 'cushion', key: 'c', at: [0, 2, 0], size: [8, 2, 6] },
        { is: 'panel', key: 'g', at: [0, 4, 0], size: [6, 6], thick: 0.4 },
      ],
      parts: { door: { at: [-6, 2, 4], shapes: [{ is: 'panel', key: 'w', at: [6, 0, 0], size: [12, 10] }, { is: 'turned', key: 'b', at: [11, 5, 0.5], along: [0, 0, 1], profile: [[0.5, 0], [0.5, 1]] }] } }, // prettier-ignore
      ...more,
    },
  })
const meshes = (o: Object3D) => {
  const out: Mesh[] = []
  o.traverse((m) => void (m instanceof Mesh && out.push(m)))
  return out
}
const box = (o: Object3D) => {
  let top = o
  while (top.parent) top = top.parent
  top.updateMatrixWorld(true)
  return new Box3().setFromObject(o, true)
}

beforeAll(async () => {
  models.register(cupboard('test:cupboard'), 'test')
  models.register(cupboard('test:other', { dye: 'w' }), 'test')
  lib = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
  lib.surfaceDetail = true
  await lib.preload(models.all().map((d) => d.id))
})
afterAll(() => lib.dispose())

describe('a made thing', () => {
  it('stands on the ground about its middle, at its size', () => {
    const { min, max } = box(lib.createVoxel('test:cupboard'))
    expect(min.y).toBeCloseTo(0, 2)
    expect(max.y).toBeCloseTo(12 / 16, 2)
    expect(max.x + min.x).toBeCloseTo(0, 1)
  })

  it('is one object to turn over, scale or put in a hand', () => {
    expect(lib.createVoxel('test:cupboard').children).toHaveLength(1)
  })

  it('has a light copy for far away, in one piece', () => {
    const corners = (o: Object3D) => meshes(o).reduce((n, m) => n + m.geometry.index!.count, 0)
    const far = lib.createVoxel('test:cupboard', { far: true })
    expect(far.getObjectByName('door')).toBeUndefined()
    expect(corners(far)).toBeLessThan(corners(lib.createVoxel('test:cupboard')) * 0.6)
    expect(box(far).max.y).toBeCloseTo(12 / 16, 1)
  })

  it('is drawn once for each finish of what stands still and of each part', () => {
    expect(meshes(lib.createVoxel('test:cupboard'))).toHaveLength(4)
    const one = meshes(lib.createVoxel('test:cupboard')).map((m) => m.material)
    const other = meshes(lib.createVoxel('test:other')).map((m) => m.material)
    // the same materials for every made thing
    expect(new Set([...one, ...other]).size).toBe(3)
  })

  it('has a part turn about its own point', () => {
    const view = lib.createVoxel('test:cupboard')
    const door = view.getObjectByName('door')!
    const before = box(door)
    expect(before.max.x).toBeCloseTo(6 / 16, 1)
    door.rotation.y = -Math.PI / 2
    const after = box(door)
    expect(after.max.x).toBeLessThan(-0.3)
    expect(after.max.z).toBeGreaterThan(0.9)
  })

  it('stands many at once in a draw for each finish, its door shut', async () => {
    const at = Array.from({ length: 5 }, (_, i) => ({ x: i * 2, y: 0, z: 0 }))
    const many = lib.createInstanced('test:cupboard', at)
    await expect.poll(() => many.children.length).toBeGreaterThan(2)
    const drawn = many.children.filter((o) => o instanceof InstancedMesh && o.count > 0)
    expect(drawn.length).toBeLessThanOrEqual(3 + 1)
    many.userData.dispose?.()
  })

  it('takes a dye on what it names, and never on metal or glass', () => {
    const plain = meshes(lib.createVoxel('test:cupboard'))
    const dyed = meshes(lib.createVoxel('test:cupboard', { finish: { quality: 'normal', color: '#3366cc' } }))
    const changed = dyed.filter((m, i) => m.material !== plain[i]!.material)
    expect(changed.length).toBe(2)
    for (const m of changed) expect(m.geometry.hasAttribute('dyed')).toBe(true)
    const takes = changed.map((m) => Math.max(...(m.geometry.getAttribute('dyed').array as Float32Array)))
    expect(takes.sort()).toEqual([0, 1])
  })

  it('has its own colours by an entity’s palette', () => {
    const colour = (palette?: Record<string, string>) => [
      ...(meshes(lib.createVoxel('test:cupboard', { palette }))[0]!.geometry.getAttribute('color').array as Float32Array),
    ]
    expect(colour({ w: '#000000' })).not.toEqual(colour())
  })

  it('keeps the shapes of the pictures it had lately, not of all it ever had', () => {
    let gone = 0
    const shown = Array.from({ length: 120 }, (_, day) => {
      const [m] = meshes(lib.createVoxel('test:cupboard', { palette: { 'test:paper': `test:note_${day}` } }))
      m!.geometry.addEventListener('dispose', () => void gone++)
      return m!.geometry
    })
    expect(gone).toBeGreaterThan(20)
    expect(gone).toBeLessThan(120)
    // (the last is still there to be drawn again, the first is made anew)
    const again = (day: number) => meshes(lib.createVoxel('test:cupboard', { palette: { 'test:paper': `test:note_${day}` } }))[0]!.geometry
    expect(again(119)).toBe(shown[119])
    expect(again(0)).not.toBe(shown[0])
  })

  it('lets go of nothing on the screen: the photos of all neighbours, the notice board and the signs of the projects at once', async () => {
    const { entries: neighbours } = repoJson5<{ entries: Array<{ id: string }> }>('content/villagers/villagers.villagers.json5')
    const { entries: projects } = repoJson5<{ entries: Array<{ id: string }> }>('content/projects/projects.projects.json5')
    const shown = [
      ...neighbours.map((v) => ({ id: 'villagers:photo', palette: { 'villagers:photo': v.id.replace(':', ':photo_') } })),
      { id: 'quests:board', palette: { 'quests:paper_1': 'quests:note_build' } },
      ...projects.map((p) => ({ id: 'projects:sign', palette: { 'projects:sign': p.id } })),
    ]
    const ids = [...new Set(shown.map((s) => s.id))]
    for (const pack of ['villagers', 'quests', 'projects'])
      for (const def of repoJson5<Array<{ id: string }>>(`content/${pack}/models.json5`))
        if (ids.includes(def.id)) models.register(ModelDefSchema.parse(def), 'test')
    await lib.preload(ids)
    const drawn = new Set<BufferGeometry>()
    let gone = 0
    const draw = (geo: BufferGeometry | undefined) => {
      if (!geo || drawn.has(geo)) return
      drawn.add(geo)
      geo.addEventListener('dispose', () => void gone++)
    }
    // (standing about, near and far; and each by itself: in a hand, or for its picture in the bag)
    for (const { id, palette } of shown) {
      lib.voxelGeometry(id, palette, (geo, _scale, _key, _material, far, shade) => [geo, far?.geo, shade?.geo].forEach(draw))
      for (const m of meshes(lib.createVoxel(id, { palette }))) draw(m.geometry)
    }
    expect(drawn.size).toBeGreaterThan(shown.length * 2)
    expect(gone).toBe(0)
  })

  it('keeps its own colour where a finish says so', () => {
    const colour = (palette?: Record<string, string>) => [
      ...(meshes(lib.createVoxel('test:cupboard', { palette }))[0]!.geometry.getAttribute('color').array as Float32Array),
    ]
    expect(colour({ w: 'own' })).toEqual(colour())
  })

  it('shows a pattern on glaze too', async () => {
    const cup = cupboard('test:cup')
    cup.made!.of.c = 'glaze'
    models.register(cup, 'test')
    await lib.preload([cup.id])
    const drawn = (pattern?: { material: string; color: string; tile: number }) => {
      const all = meshes(lib.createVoxel(cup.id, { pattern }))
      return [all.length, all.filter((m) => m.geometry.hasAttribute('hardSurface')).length]
    }
    // (by itself its glaze is a draw of its own; patterned, it goes with the wood)
    expect(drawn()).toEqual([5, 2])
    expect(drawn({ material: 'core:motif_dots', color: '#ffffff', tile: 5 })).toEqual([4, 2])
  })

  it('tells where the hand holds it, counted from its least corner', async () => {
    const at = (await lib.info('test:cupboard'))!
    expect(at.size[1]).toBeCloseTo(12, 1)
    expect(at.pivot[0]).toBeCloseTo(at.size[0] / 2, 0)
    expect(at.pivot[1]).toBeCloseTo(0, 1)
  })

  it('needs a colour for every material', () => {
    const bad = cupboard('test:bad')
    delete bad.palette.b
    models.register(bad, 'test')
    expect(meshes(lib.createVoxel('test:bad'))).toHaveLength(0)
  })
})

describe('made things of the game', () => {
  const all: ModelDef[] = []
  const pictures = new Set<string>()
  for (const pack of readdirSync('content')) {
    for (const file of readdirSync(`content/${pack}`)) {
      const read = () => JSON5.parse(readFileSync(`content/${pack}/${file}`, 'utf8')) as Array<{ id: string; made?: object }>
      if (/^(.*\.)?models\.json5$/.test(file)) for (const m of read()) if (m.made) all.push(ModelDefSchema.parse(m))
      if (/^(.*\.)?drawings\.json5$/.test(file)) for (const d of read()) pictures.add(d.id)
    }
  }
  /** Triangles near by: a thing that stands alone on the island may have more. */
  const MOST = 4500
  /** A copy for far away of so few is light, whatever the thing has near by. */
  const LIGHT = 700
  const ALONE: Record<string, number> = {
    'projects:stars': 8000,
    'quests:board': 5200,
    'workshops:tent': 5200,
    // (a building, in parts)
    'projects:glasshouse_front': 8500,
    'projects:glasshouse_roof': 7500,
    'projects:glasshouse_back': 6000,
    'projects:glasshouse_beds': 5500,
  }

  it.each(all.map((d) => [d.id, d] as const))('%s has its colours and pictures, and is no heavier than it may be', (id, def) => {
    const made = def.made!
    const chars = Object.keys(def.palette)
    expect(Object.keys(made.of).filter((k) => !chars.includes(k))).toEqual([])
    expect([...facesOf(made)].filter((f) => !pictures.has(f))).toEqual([])
    const triangles = (fine: number) => buildMade(made, { chars, fine }).reduce((n, g) => n + g.data.index.length / 3, 0)
    expect(triangles(1)).toBeLessThanOrEqual(ALONE[id] ?? MOST)
    expect(triangles(0.45)).toBeLessThan(Math.max(LIGHT, triangles(1) * 0.5))
  })
})
