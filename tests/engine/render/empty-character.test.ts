/** A character whose file is on its way, or is not there at all, is a soft shadow on the ground: no box, no figure of voxels. */
import { Scene, type InstancedMesh, type Mesh, type Object3D } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { Registry } from '../../../src/engine/registry/Registry'
import { EntityRenderer } from '../../../src/engine/render/EntityRenderer'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

beforeEach(() => {
  const ctx2d = { createRadialGradient: () => ({ addColorStop: () => undefined }), fillRect: () => undefined }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx2d }) })
})
afterEach(() => (vi.unstubAllGlobals(), vi.restoreAllMocks()))

it.each<[string, { ref?: string }]>([
  ['whose file is on its way', { ref: 't:cat' }],
  ['whose model is gone', { ref: 't:nobody' }],
  ['who has none', {}],
])('one %s is drawn as nothing but the shadow', async (_, look) => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const models = new Registry('models', ModelDefSchema)
  models.register({ id: 't:cat', url: 'x.glb', skinned: { height: 1, clips: {} } } as never, 't')
  const library = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
  if (look.ref === 't:cat') Object.assign(library.skinned, { load: () => new Promise(() => undefined) })
  const scene = new Scene()
  const entities = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
  const renderer = new EntityRenderer(library.uniforms, scene, entities, library, { get: () => 0, surfaceY: () => 0 } as never)
  const who = entities.world.add({
    transform: { x: 1, y: 0, z: 2, rotY: 0 },
    model: { shape: 'skinned', size: [1, 1, 1], color: '#fff', anchor: 'bottom', ...look },
    blobShadow: { radius: 0.4, opacity: 0.3 },
  } as never) as never as { view: Object3D }
  const frame = () => renderer.render({ dt: 1 / 60, alpha: 1 } as never)
  frame()
  await new Promise((done) => setTimeout(done))
  frame()
  let bodies = 0
  who.view.traverse((o) => void ((o as Mesh).isMesh && bodies++))
  expect(bodies).toBe(0)
  const shadows: number[] = []
  scene.traverse((o) => void ((o as InstancedMesh).geometry?.getAttribute('aAlpha') && shadows.push((o as InstancedMesh).count)))
  expect(shadows).toEqual([1])
})
