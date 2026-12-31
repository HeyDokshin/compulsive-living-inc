/** Which characters the renderer steps the snow and the water of (`wornWeather.ts`), and how often it looks what is over them. */
import { Group, Scene, Vector2 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
afterEach(() => vi.unstubAllGlobals())

/** `count` characters in a row on an island in the snow, all of it on them after 40 seconds; `roof`: is there one over everybody now. */
function stage(count = 1) {
  const sky = { roof: false }
  const library = new ModelLibrary(createSceneUniforms(), new Registry('models', ModelDefSchema), new Registry('rigs', RigDefSchema))
  const entities = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
  const world = { height: 12, surfaceY: () => 0, get: vi.fn((_x: number, y: number) => (sky.roof && y === 9 ? 1 : 0)) }
  const renderer = new EntityRenderer(library.uniforms, new Scene(), entities, library, world as never)
  // (each view as a character's: with a place for its weather, and its own)
  vi.spyOn(renderer, 'create').mockImplementation(() => Object.assign(new Group(), { userData: { worn: new Vector2() } }))
  const all = Array.from(
    { length: count },
    (_, i) =>
      entities.world.add({ uid: i, transform: { x: i * 2 + 0.5, y: 0, z: 0.5, rotY: 0 }, model: { shape: 'box', size: [1, 1, 1] } } as never) as never as {
        view: Group
      },
  )
  const frame = (frames = 1, dt = 1) => {
    for (let i = 0; i < frames; i++) renderer.render({ dt, alpha: 1 } as never)
  }
  const snow = (i = 0) => (all[i]!.view.userData.worn as Vector2).x
  renderer.worn.under(true, 1, 0)
  return { sky, world, renderer, all, frame, snow }
}

describe('the weather on the characters of the island', () => {
  it('looks up over each of them once in 15 frames, over one of them at a time', () => {
    const { sky, world, frame, snow } = stage(3)
    frame()
    world.get.mockClear()
    // the columns looked at in each frame, by the character they are over
    const looked = Array.from({ length: 30 }, () => {
      frame()
      const over = new Set(world.get.mock.calls.map(([x]) => Math.floor(x / 2)))
      world.get.mockClear()
      return [...over]
    })
    expect(Math.max(...looked.map((l) => l.length))).toBe(1)
    for (const who of [0, 1, 2]) {
      const frames = looked.flatMap((l, i) => (l.includes(who) ? [i] : []))
      expect(frames, `${who}`).toHaveLength(2)
      expect(frames[1]! - frames[0]!).toBe(15)
    }
    // a roof put up is found within those 15 frames, and from then on it gathers no more
    sky.roof = true
    frame(15, 0.001)
    const had = snow()
    frame(5)
    expect(snow()).toBeLessThan(had)
  })

  it('keeps what lies on one whose view is made anew, by new clothes or other graphics', () => {
    const { renderer, all, frame, snow } = stage()
    frame(20)
    expect(snow()).toBeCloseTo(0.5, 5)
    const old = all[0]!.view
    renderer.refresh(all[0] as never)
    frame()
    expect(all[0]!.view).not.toBe(old)
    expect(snow()).toBeCloseTo(21 / 40, 5)
    renderer.rebuildAll(true)
    frame()
    expect(snow()).toBeCloseTo(22 / 40, 5)
  })

  it('goes on for one out of the picture, and stands still for one the player has left outside', () => {
    const { renderer, frame, snow } = stage(2)
    frame(10)
    renderer.inView = (x) => x > 1.5
    frame(10)
    expect(snow(0)).toBeCloseTo(0.5, 5)
    // in a room only who is there is drawn: the first one's snow neither melts nor grows
    renderer.visibleAt = (x) => x > 1.5
    renderer.worn.under(false, 0, 0)
    frame(8)
    expect(snow(0)).toBeCloseTo(0.5, 5)
    expect(snow(1)).toBe(0)
    renderer.visibleAt = () => true
    renderer.worn.under(true, 1, 0)
    frame()
    expect(snow(0)).toBeCloseTo(21 / 40, 5)
  })
})
