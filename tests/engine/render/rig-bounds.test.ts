/** What is put together of moving parts (a rig: an insect, a tree, a tool) is no person: it is seen and pointed at by its own size. */
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Scene, Vector3 } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { Registry } from '../../../src/engine/registry/Registry'
import { EntityRenderer } from '../../../src/engine/render/EntityRenderer'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { ScenePicker } from '../../../src/engine/render/ScenePicker'
import type { Ball } from '../../../src/engine/render/viewBounds'
import type { Entity } from '../../../src/engine/types'

beforeEach(() => {
  const ctx2d = { createRadialGradient: () => ({ addColorStop: () => undefined }), fillRect: () => undefined }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx2d }) })
})
afterEach(() => vi.unstubAllGlobals())

/** A rig so many blocks wide and high standing at (4.5, 0, 4.5), drawn, and the thing under a point of the world as seen from the south. */
function stage(wide: number, high: number, components: object = {}) {
  const library = new ModelLibrary(createSceneUniforms(), new Registry('models', ModelDefSchema), new Registry('rigs', RigDefSchema))
  const part = new Mesh(new BoxGeometry(wide, high, wide))
  part.position.y = high / 2
  library.createRig = (id) => Object.assign(new Group().add(part), { userData: { rig: id } })
  const entities = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
  const renderer = new EntityRenderer(library.uniforms, new Scene(), entities, library, { get: () => 0, surfaceY: () => 0 } as never)
  const thing = entities.world.add({
    transform: { x: 4.5, y: 0, z: 4.5, rotY: 0 },
    model: { shape: 'rig', ref: 't:thing', size: [1, 1, 1], color: '#fff', anchor: 'bottom' },
    ...components,
  } as never) as never as Entity
  // (a second: what has just come grows to its size)
  for (let i = 0; i < 60; i++) renderer.render({ dt: 1 / 60, alpha: 1 } as never)
  thing.view!.updateMatrixWorld(true)

  const camera = new PerspectiveCamera(40, 1, 0.1, 100)
  camera.position.set(4.5, 1, 14.5)
  camera.lookAt(4.5, 1, 4.5)
  camera.updateMatrixWorld()
  const picker = new ScenePicker(
    {
      dom: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) } as never,
      iso: { camera, forwardXZ: () => ({ x: 0, z: -1 }) } as never,
      cfg: EngineConfigSchema.parse({}),
      atlas: {} as never,
      entities: { visibleAt: () => true } as never,
      things: [thing],
      curveCenter: new Vector3(),
      curvature: () => 0,
      round: () => false,
      groundLift: () => 0,
    },
    {} as never,
  )
  const at = (x: number, y: number) => {
    const p = new Vector3(x, y, 4.5).project(camera)
    return picker.pickThing(((p.x + 1) / 2) * 100, ((1 - p.y) / 2) * 100, 100, () => true)?.entity === thing
  }
  return { ball: thing.view!.userData.ball as Ball, at }
}

it('a beetle is met where it is, not in the air over it', () => {
  const { ball, at } = stage(0.2, 0.1)
  expect(ball.r).toBeLessThan(0.2)
  expect([at(4.5, 0.05), at(4.5, 1.2), at(4.8, 0.05)]).toEqual([true, false, false])
})

it('a tree as high as it is, no wider than its trunk’s cell', () => {
  const { ball, at } = stage(3, 6, { blocker: { w: 1, d: 1, h: 7 } })
  expect(ball.y + ball.r).toBeGreaterThan(6)
  expect([at(4.5, 3), at(5.6, 1)]).toEqual([true, false])
})
