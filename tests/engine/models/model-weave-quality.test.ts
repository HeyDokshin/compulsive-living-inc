/** The graphics level raised or lowered in play: a model has the surface a game started on that level would give it. */
import { Mesh, type BufferGeometry, type Material, type Object3D } from 'three'
import { afterEach, expect, it } from 'vitest'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { Registry } from '../../../src/engine/registry/Registry'
import { FabricTextures } from '../../../src/engine/render/fabric'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const made: ModelLibrary[] = []
afterEach(() => made.splice(0).forEach((l) => l.dispose()))

const cube = [
  ['aaa', 'aaa', 'aaa'],
  ['aaa', 'aaa', 'aaa'],
  ['aaa', 'aaa', 'aaa'],
]
type Level = 'low' | 'high'

/** What the thing shows on the last of these levels, seen on each of them in turn. */
async function shown(more: object, levels: Level[], rig = false) {
  const models = new Registry('models', ModelDefSchema)
  const rigs = new Registry('rigs', RigDefSchema)
  const library = new ModelLibrary(createSceneUniforms(), models, rigs)
  made.push(library)
  library.fabrics = new FabricTextures({ has: () => false } as never)
  models.register({ id: 't:thing', palette: { a: '#8a5a33' }, layers: cube, ...more } as never, 't')
  rigs.register({ id: 't:rig', scale: 1, round: {}, parts: [{ name: 'body', model: 't:thing', at: [0, 0, 0], pivot: [0, 0, 0] }] } as never, 't')
  await library.preload(['t:thing'])
  let object: Object3D | undefined
  for (const level of levels) {
    library.look.fabric = level === 'high'
    library.build = { ...library.build, style: level === 'high' ? 'auto' : 'blocks' }
    object = rig ? library.createRig('t:rig') : library.createVoxel('t:thing')
  }
  let mesh: Mesh<BufferGeometry, Material> | undefined
  object!.traverse((o) => void (o instanceof Mesh && (mesh ??= o as Mesh<BufferGeometry, Material>)))
  const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' }
  mesh!.material.onBeforeCompile(shader as never, undefined as never)
  return { weights: mesh!.geometry.hasAttribute('fabric'), weave: 'uMat0' in shader.uniforms }
}

const things: Array<[string, object, boolean?]> = [
  ['a plain thing', {}],
  ['blocks', { style: 'blocks' }],
  ['round', { round: {} }],
  ['glossy', { gloss: { a: 0.8 } }],
  ['glossy, with a fabric of its own', { gloss: { a: 0.8 }, fabric: { keys: { a: 'core:knit' } } }],
  ['a part of a round rig', {}, true],
]
it.each(things)('%s: seen on Low, then the level goes up', async (_name, more, rig) => {
  expect(await shown(more, ['high'], rig)).toEqual({ weights: true, weave: true })
  expect(await shown(more, ['low', 'high'], rig)).toEqual({ weights: true, weave: true })
})
it.each(things)('%s: seen on High, then the level goes down', async (_name, more, rig) => {
  const { weave } = await shown(more, ['low'], rig)
  expect(weave).toBe(false)
  expect((await shown(more, ['high', 'low'], rig)).weave).toBe(false)
})
