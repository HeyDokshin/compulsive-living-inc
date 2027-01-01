/** Who keeps a room is a thing of the room and no entity, and is drawn and behaves all the same: a neighbour stands beside it to compare. */
import {
  BoxGeometry,
  Group,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Scene,
  Skeleton,
  Bone,
  SkinnedMesh,
  Vector2,
  type InstancedMesh,
  type Object3D,
} from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Entities } from '../../src/engine/ecs/Entities'
import { EventBus } from '../../src/engine/events/EventBus'
import { Hooks } from '../../src/engine/events/Hooks'
import { ModelDefSchema, RigDefSchema } from '../../src/engine/models/defs'
import { ModelLibrary } from '../../src/engine/models/ModelLibrary'
import { furLayers, furOf } from '../../src/engine/models/skinFur'
import { LAYS, type SkinnedAnim } from '../../src/engine/models/skinnedTypes'
import { createModelsApi } from '../../src/engine/plugins/api/models'
import { Registry } from '../../src/engine/registry/Registry'
import { EntityRenderer } from '../../src/engine/render/EntityRenderer'
import { createSceneUniforms } from '../../src/engine/render/SceneUniforms'
import characters from '../../src/plugins/characters/index'
import { makeKeeper, type KeeperLook } from '../../src/shared/keeper'
import { fakeGame } from '../helpers/fakeApi'
import { noPictures } from '../helpers/models'

const LOOK: KeeperLook = { ref: 't:cat', pace: 2, nodEvery: 1 }
const SIDE = 0.41
const none = () => undefined

beforeEach(() => {
  const ctx2d = { createRadialGradient: () => ({ addColorStop: none }), fillRect: none }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx2d }) })
})
afterEach(() => vi.unstubAllGlobals())

type Anim = SkinnedAnim & { disposed: boolean }

/** A room with a keeper at x = 2 and, `beside` it, a neighbour at x = 3; the player at x = 20. Files come when `comes` says so. */
async function stage() {
  const models = new Registry('models', ModelDefSchema)
  const library = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
  models.register({ id: 't:cat', url: 'x.glb', skinned: { height: 1, clips: {}, wide: { side: SIDE, front: 0.3 } } } as never, 't')
  const arrive: Array<() => void> = []
  const load = async (_: string, light: boolean) => {
    await new Promise<void>((done) => arrive.push(done))
    const body = new Mesh(new BoxGeometry())
    body.name = light ? 'light' : 'full'
    const lays = Object.fromEntries(LAYS.map((name) => [name, []]))
    return {
      scene: new Group().add(body),
      pictures: noPictures(),
      scale: 1,
      sole: 0,
      clips: new Map(),
      roles: {},
      hits: {},
      grip: new Quaternion(),
      lays,
      soft: [],
      idleRise: 0,
    }
  }
  Object.assign(library.skinned, { load })
  const entities = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
  const scene = new Scene()
  const renderer = new EntityRenderer(library.uniforms, scene, entities, library, { get: () => 0, height: 8, surfaceY: () => 0 } as never)
  const cat = entities.world.add({
    transform: { x: 3, y: 0, z: 0, rotY: 0 },
    model: { shape: 'skinned', ref: 't:cat', size: [1, 1, 1] },
    biped: { speed: 0 },
    blobShadow: { radius: SIDE, opacity: 0.3 },
  } as never) as never as { view: Group; biped: object }
  const hero = { transform: { x: 20, y: 0, z: 0, rotY: 0 }, view: new Group(), biped: { speed: 0 }, player: {} }

  const g = fakeGame()
  let biped: (c: { dt: number }) => void = none
  const track = (fn: () => void) => fn
  Object.assign(g.api, {
    systems: { add: (s: { id: string; run: typeof biped }) => void (s.id === 'biped' && (biped = s.run)) },
    interiors: { current: 't:room' },
    ui: { modalOpen: { value: false } },
    placement: { mark: none },
    components: { define: none },
    render: {
      models: createModelsApi({ modelLibrary: library } as never, track),
      views: { place: (who: Object3D, shade: { radius: number; opacity: number }) => renderer.rooms.add(who, shade) },
    },
  })
  Object.assign(g.api.entities as object, {
    query: () => ({ [Symbol.iterator]: () => [cat, hero].filter((e) => e.view)[Symbol.iterator]() }),
    player: () => hero,
  })
  g.load(characters as never)
  const heroLooks: unknown[] = []
  hero.view.userData.skinned = { gaze: (at: unknown) => heroLooks.push(at), gait: none, grab: none, has: () => false, rest: none }

  const room = new Group()
  scene.add(room)
  const keeper = makeKeeper(g.api as never, LOOK)
  keeper.obj.position.set(2, 0, 0)
  room.add(keeper.obj)
  const frame = (dt = 1 / 60) => {
    hero.view.position.x = hero.transform.x
    keeper.update(dt, false)
    biped({ dt })
    renderer.render({ dt, alpha: 1 } as never)
  }
  const comes = async (all = arrive.length) => {
    for (let i = 0; i < all; i++) arrive.shift()!()
    await new Promise((done) => setTimeout(done))
  }
  const anim = (view: Object3D) => view.userData.skinned as Anim
  /** What was asked of both of them, by the same name. */
  const both = (name: 'update' | 'gaze' | 'glad') => [keeper.obj, cat.view].map((v) => vi.spyOn(anim(v), name).mockImplementation(none as never))
  /** The soft shadows round x: how wide and how dark each is, a foot's told by its sign. */
  const shades = (x: number) => {
    const out: string[] = []
    scene.traverse((o) => {
      const mesh = o as InstancedMesh
      const alpha = mesh.geometry?.getAttribute?.('aAlpha')
      if (!alpha) return
      for (let i = 0; i < mesh.count; i++) {
        const m = mesh.instanceMatrix.array
        if (Math.abs(m[i * 16 + 12]! - x) < 0.4) out.push(`${alpha.getX(i).toFixed(3)} wide ${Math.hypot(m[i * 16]!, m[i * 16 + 2]!).toFixed(3)}`)
      }
    })
    return out
  }
  frame()
  await comes()
  frame()
  return { ...{ library, renderer, scene, room, keeper, cat, hero, heroLooks }, ...{ frame, comes, anim, both, shades, arrive } }
}

describe('a keeper gets what a neighbour gets', () => {
  it('has its moves played on the ground under it, and further off as one far off, once a frame', async () => {
    const { frame, both, renderer } = await stage()
    const [one, other] = both('update')
    frame(0.02)
    expect(one!.mock.calls).toEqual([[0.02, renderer.footSurfaces.height, false]])
    expect(other!.mock.calls).toEqual(one!.mock.calls)
    renderer.focusX = 200
    frame(0.02)
    expect(one!.mock.calls[1]).toEqual([0.02, undefined, true])
    expect(other!.mock.calls).toEqual(one!.mock.calls)
  })

  it('a round shade under it, and one under each foot', async () => {
    const { frame, shades, keeper, cat, anim, renderer } = await stage()
    expect(shades(2)).toHaveLength(1)
    expect(shades(2)).toEqual(shades(3))
    renderer.feet.strength = 0.35
    for (const v of [keeper.obj, cat.view]) {
      const sole = (x: number) => ({ x: v.position.x + x, y: 0, z: 0, yaw: 0, pitch: 0, length: 0.3, press: 1, height: 0 })
      Object.defineProperties(anim(v), { soles: { value: [sole(-0.1), sole(0.1)] } })
    }
    frame()
    expect(shades(2)).toHaveLength(3)
    expect(shades(2)).toEqual(shades(3))
  })

  it('fur by how near it is now, not by how it was when it came', async () => {
    const { frame, keeper, cat, library, renderer } = await stage()
    const furs = [keeper.obj, cat.view].map((v) => {
      const body = new SkinnedMesh(new BoxGeometry(), new MeshBasicMaterial())
      body.bind(new Skeleton([new Bone()]))
      furOf(v)!.add(body, new InstancedBufferGeometry(), new MeshBasicMaterial(), furLayers())
      return body.children[0]!
    })
    const seen = () => furs.map((f) => f.visible)
    expect(seen()).toEqual([false, false])
    library.skinned.fur.layers = 8
    frame()
    expect(seen()).toEqual([true, true])
    renderer.focusX = 30
    frame()
    expect(seen()).toEqual([false, false])
  })

  it('snow melts off it in the room', async () => {
    const { frame, keeper, renderer } = await stage()
    const worn = (keeper.obj.userData.worn = new Vector2())
    renderer.worn.under(true, 1, 0)
    for (let i = 0; i < 60; i++) frame(0.5)
    expect(worn.x).toBeGreaterThan(0.5)
    renderer.worn.under(false, 0, 0)
    for (let i = 0; i < 30; i++) frame(0.5)
    expect(worn.x).toBe(0)
  })

  it('looks at the player and is glad when they come up; the player looks at whoever is nearer', async () => {
    const { frame, both, hero, heroLooks, keeper, cat } = await stage()
    const gazes = both('gaze')
    const glads = both('glad')
    hero.transform.x = 2.4
    frame()
    frame()
    for (const g of gazes) expect(g.mock.lastCall![0]).toMatchObject({ x: 2.4 })
    expect(glads.map((g) => g.mock.calls.length)).toEqual([1, 1])
    expect(heroLooks.at(-1)).toBe(keeper.obj.position)
    hero.transform.x = 2.7
    frame()
    frame()
    expect(heroLooks.at(-1)).toBe(cat.view.position)
    expect(glads.map((g) => g.mock.calls.length)).toEqual([1, 1])
  })

  it('its other file when the graphics change, and it is seen all the while', async () => {
    const { frame, comes, anim, keeper, library, renderer, both, arrive } = await stage()
    const bodies = () => keeper.obj.children.map((c) => c.children[0]?.name)
    const old = anim(keeper.obj)
    expect(bodies()).toEqual(['full'])
    library.skinned.light = true
    renderer.rebuildAll(true)
    frame()
    expect(bodies()).toEqual(['full'])
    // (turned back and forth before it has come, it comes once)
    renderer.rebuildAll(true)
    frame()
    await comes(arrive.length)
    frame()
    expect(bodies()).toEqual(['light'])
    expect(old.disposed).toBe(true)
    expect(keeper.moves).toBe(anim(keeper.obj))
    expect(keeper.moves).not.toBe(old)
    const [update] = both('update')
    frame()
    expect(update).toHaveBeenCalledOnce()
  })
})

describe('once the room is left', () => {
  it('nobody is held: neither drawn, nor looked at, nor in memory', async () => {
    const { frame, comes, anim, keeper, hero, heroLooks, renderer, shades, cat } = await stage()
    hero.transform.x = 1.9
    cat.view.visible = false
    frame()
    frame()
    expect(heroLooks.at(-1)).toBe(keeper.obj.position)
    renderer.rebuildAll(true)
    const body = anim(keeper.obj)
    const skeleton = new Skeleton([new Bone()])
    const freed = vi.spyOn(skeleton, 'dispose')
    const skin = new SkinnedMesh(new BoxGeometry(), new MeshBasicMaterial())
    skin.bind(skeleton)
    keeper.obj.add(skin)
    keeper.remove()
    expect(keeper.obj.parent).toBeNull()
    expect(body.disposed).toBe(true)
    expect(freed).toHaveBeenCalled()
    const update = vi.spyOn(body, 'update')
    renderer.render({ dt: 1 / 60, alpha: 1 } as never)
    await comes()
    renderer.render({ dt: 1 / 60, alpha: 1 } as never)
    expect(update).not.toHaveBeenCalled()
    expect(shades(2)).toEqual([])
    // (a second call is none)
    expect(() => keeper.remove()).not.toThrow()
  })

  it('out of sight with its room, it costs nothing and has no shade', async () => {
    const { both, room, renderer, shades } = await stage()
    const [update] = both('update')
    room.visible = false
    renderer.render({ dt: 1 / 60, alpha: 1 } as never)
    expect(update).not.toHaveBeenCalled()
    expect(shades(2)).toEqual([])
  })
})
