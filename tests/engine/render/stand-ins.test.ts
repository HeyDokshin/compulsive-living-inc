/** The graphics turned while the game goes on: a character goes over to its other file, and is there all the while. */
import { AnimationClip, Bone, BoxGeometry, Group, Mesh, Quaternion, QuaternionKeyframeTrack, Scene, type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { LAYS, type SkinnedAnim } from '../../../src/engine/models/skinnedTypes'
import { Registry } from '../../../src/engine/registry/Registry'
import { EntityRenderer } from '../../../src/engine/render/EntityRenderer'
import { applyCharacterLook } from '../../../src/engine/render/look'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { QUALITY_PRESETS } from '../../../src/engine/session/settings'
import type { Quality } from '../../../src/engine/session/settings'
import { noPictures } from '../../helpers/models'

beforeEach(() => {
  const ctx2d = { createRadialGradient: () => ({ addColorStop: () => undefined }), fillRect: () => undefined }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx2d }) })
})
afterEach(() => vi.unstubAllGlobals())

/** Standing and sitting still, the hips each at an angle of its own; walking and running they turn to and fro. */
const CLIPS = Object.entries({ idle: [0, 0, 0], seated: [1, 1, 1], walk: [0, 1, 0], run: [0, 1, 0] }).map(
  ([name, at]) =>
    new AnimationClip(name, 1, [
      new QuaternionKeyframeTrack(
        'spine.quaternion',
        [0, 0.5, 1],
        at.flatMap((x) => [Math.sin(x / 2), 0, 0, Math.cos(x / 2)]),
      ),
    ]),
)

/** One character on the island. Its files come when the test says so, each with a mesh named after it. */
function stage() {
  const models = new Registry('models', ModelDefSchema)
  const library = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
  for (const id of ['t:cat', 't:dog']) models.register({ id, url: 'x.glb', skinned: { height: 1, clips: {} } } as never, 't')
  const arrive: Array<() => void> = []
  const load = async (_: string, light: boolean) => {
    await new Promise<void>((done) => arrive.push(done))
    const body = new Mesh(new BoxGeometry())
    body.name = light ? 'light' : 'full'
    const lays = Object.fromEntries(LAYS.map((name) => [name, []]))
    const hips = Object.assign(new Bone(), { name: 'spine' })
    const none = { pictures: noPictures(), scale: 1, sole: 0, roles: {}, hits: {}, grip: new Quaternion(), lays, soft: [], idleRise: 0 }
    const steps = { stride: 1, contact: [[1], [1]], rise: 0 }
    const paces = { walkPace: 1, runPace: 1.8, walkSteps: steps, runSteps: steps }
    return { ...none, ...paces, scene: new Group().add(body, hips), clips: new Map(CLIPS.map((c) => [c.name, c])) }
  }
  Object.assign(library.skinned, { load })
  const entities = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
  const scene = new Scene()
  const renderer = new EntityRenderer(library.uniforms, scene, entities, library, { surfaceY: () => 0 } as never)
  const who = entities.world.add({
    transform: { x: 1, y: 0, z: 2, rotY: 0.5 },
    model: { shape: 'skinned', ref: 't:cat', size: [1, 1, 1] },
  } as never) as never as { view: Group; transform: { x: number } }
  const frame = () => renderer.render({ dt: 1 / 60, alpha: 1 } as never)
  let key = ''
  /** The graphics turned to this level, as the Renderer does it. */
  const quality = (level: Quality) => {
    const characters: Record<string, unknown> = {}
    for (const [knob, value] of Object.entries(QUALITY_PRESETS[level]))
      if (knob.startsWith('render.characters.')) characters[knob.slice('render.characters.'.length)] = value
    const now = applyCharacterLook(library.uniforms, library, renderer, EngineConfigSchema.parse({ render: { characters } }).render)
    if (key && key !== now) renderer.rebuildAll(true)
    key = now
  }
  /** Which bodies are in the picture. */
  const seen = () => {
    const names: string[] = []
    scene.traverseVisible((o: Object3D) => void ((o as Mesh).isMesh && /light|full/.test(o.name) && names.push(o.name)))
    return names
  }
  const comes = async () => {
    arrive.shift()!()
    await new Promise((done) => setTimeout(done))
  }
  return { renderer, entities, who, frame, quality, seen, comes, arrive }
}

describe('the graphics turned on the way', () => {
  /** …with the full body there, and the light one asked for. */
  async function turned() {
    const s = stage()
    s.quality('high')
    s.frame()
    await s.comes()
    s.frame()
    expect(s.seen()).toEqual(['full'])
    const old = s.who.view
    s.quality('low')
    s.frame()
    return { ...s, old, anim: old.userData.skinned as SkinnedAnim & { disposed: boolean } }
  }

  it('the old body stays until the new one has come, and goes where its owner goes', async () => {
    const { frame, seen, comes, who, old, anim } = await turned()
    expect(who.view).not.toBe(old)
    expect(seen()).toEqual(['full'])
    who.transform.x = 1.2
    frame()
    expect(old.position.x).toBeCloseTo(1.2)
    expect(old.rotation.y).toBeCloseTo(who.view.rotation.y)
    await comes()
    frame()
    expect(seen()).toEqual(['light'])
    expect(anim.disposed).toBe(true)
    expect(old.parent).toBeNull()
  })

  it('the old body does what the new one is told: walks, stops, sits down', async () => {
    const { frame, who, old } = await turned()
    const hips = old.getObjectByName('spine')!
    /** How far the hips turn over so many frames, and where they are at the end (radians). */
    const watch = (told: (a: SkinnedAnim) => void, frames = 90) => {
      let [least, most] = [Infinity, -Infinity]
      for (let i = 0; i < frames; i++) {
        told(who.view.userData.skinned as SkinnedAnim)
        frame()
        if (i < frames - 60) continue
        const at = 2 * Math.asin(hips.quaternion.x)
        ;[least, most] = [Math.min(least, at), Math.max(most, at)]
      }
      return { swing: most - least, at: most }
    }
    expect(watch((a) => a.gait(1)).swing).toBeGreaterThan(0.8)
    expect(watch((a) => a.gait(0), 240).swing).toBeLessThan(0.01)
    expect(watch((a) => void a.loop('seated')).at).toBeCloseTo(1, 2)
    // …and stands with its feet on the ground, as whoever has all their files does
    const update = vi.spyOn(old.userData.skinned as SkinnedAnim, 'update')
    Object.assign(who, { biped: { speed: 0 } })
    frame()
    expect(update.mock.lastCall![1]).toBeTypeOf('function')
  })

  it('turned there and back before the file came, one is still seen once', async () => {
    const { frame, seen, comes, quality, who } = await turned()
    quality('high')
    frame()
    expect(seen()).toEqual(['full'])
    await comes()
    frame()
    expect(seen()).toEqual(['full'])
    expect(who.view.children).toHaveLength(1)
  })

  it('whoever is out of the picture, or gone, has nobody standing in', async () => {
    const { frame, seen, renderer, entities, who, anim } = await turned()
    renderer.inView = () => false
    frame()
    expect(seen()).toEqual([])
    renderer.inView = () => true
    frame()
    expect(seen()).toEqual(['full'])
    entities.world.remove(who as never)
    frame()
    expect(seen()).toEqual([])
    expect(anim.disposed).toBe(true)
  })

  it('in new clothes one is seen in the old ones until those have come', async () => {
    const { frame, seen, comes, quality, renderer, who } = stage()
    quality('high')
    frame()
    await comes()
    frame()
    // (a body that is not there at once)
    Object.assign(who, { model: { shape: 'skinned', ref: 't:dog', size: [1, 1, 1] } })
    renderer.refresh(who as never)
    frame()
    expect([seen(), who.view.children.length]).toEqual([['full'], 0])
    await comes()
    frame()
    expect([seen(), who.view.children.length]).toEqual([['full'], 1])
  })

  it('one who is far off is let go of, with whoever stood in', async () => {
    const { frame, seen, renderer, who, anim } = await turned()
    renderer.reach = 10
    renderer.inView = () => false
    who.transform.x = 100
    frame()
    expect(who.view).toBeUndefined()
    expect(anim.disposed).toBe(true)
    expect(seen()).toEqual([])
  })

  it('other content is not waited for: its files went with it', async () => {
    const { frame, seen, comes, renderer } = await turned()
    await comes()
    frame()
    renderer.rebuildAll()
    expect(seen()).toEqual([])
  })
})
