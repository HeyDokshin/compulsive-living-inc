/** A gesture is over when it is over, seen or not: nobody makes it a minute late, when the camera comes back to them. */
import { AnimationClip, Bone, Group, Mesh, Quaternion, QuaternionKeyframeTrack, Scene, Vector3 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { LAYS } from '../../../src/engine/models/skinnedTypes'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { Registry } from '../../../src/engine/registry/Registry'
import { EntityRenderer } from '../../../src/engine/render/EntityRenderer'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import characters from '../../../src/plugins/characters/index'
import { fakeGame } from '../../helpers/fakeApi'

afterEach(() => vi.unstubAllGlobals())

const X = new Vector3(1, 0, 0)
/** A bone turned to these angles one after another, over a second. */
const turns = (bone: string, ...angles: number[]) =>
  new QuaternionKeyframeTrack(
    `${bone}.quaternion`,
    angles.map((_, i) => i / (angles.length - 1)),
    angles.flatMap((a) => new Quaternion().setFromAxisAngle(X, a).toArray()),
  )

/** The real plugin, renderer and mixer round one character; its file is a two-bone skeleton that raises an arm to water. */
async function stage() {
  const ctx2d = { createRadialGradient: () => ({ addColorStop: () => undefined }), fillRect: () => undefined }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx2d }) })
  const models = new Registry('models', ModelDefSchema)
  const library = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
  models.register({ id: 't:boy', url: 'x.glb', skinned: {} } as never, 't')
  Object.assign(library.skinned, {
    load: () => {
      const scene = new Group()
      const [hips, arm] = [new Bone(), new Bone()]
      hips.name = 'spine'
      arm.name = 'arm'
      scene.add(new Mesh(), hips.add(arm))
      const clip = (name: string, ...a: number[]) => [name, new AnimationClip(name, 1, [turns('arm', ...a), turns('spine', 0, 0)])] as const
      const clips = new Map([clip('idle', 0, 0), clip('walk', 0, 0), clip('run', 0, 0), clip('water', 0, 2, 2, 0)])
      const none = { lays: Object.fromEntries(LAYS.map((name) => [name, []])), soft: [], idleRise: 0 }
      const steps = { stride: 1, contact: [[1], [1]], rise: 0 }
      const paces = { walkPace: 1, runPace: 1.8, walkSteps: steps, runSteps: steps }
      return Promise.resolve({ ...none, ...paces, scene, clips, scale: 1, sole: 0, roles: {}, hits: {}, grip: new Quaternion() })
    },
  })
  const entities = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
  const renderer = new EntityRenderer(library.uniforms, new Scene(), entities, library, { surfaceY: () => 0 } as never)
  const who = entities.world.add({
    transform: { x: 0, y: 0, z: 0, rotY: 0 },
    model: { shape: 'rig', ref: 't:boy', skin: 't:boy', size: [1, 1, 1] },
    biped: { speed: 0 },
  } as never) as never as { view: Group; biped: { action: { name: string; t: number } | null } }
  const g = fakeGame()
  let biped: (c: { dt: number }) => void = () => undefined
  Object.assign(g.api, {
    systems: { add: (s: { id: string; run: typeof biped }) => void (s.id === 'biped' && (biped = s.run)) },
    render: { models: { skinned: (v: Group) => (v.userData.skinned as unknown) ?? null } },
  })
  ;(g.api.entities as { query: unknown }).query = (...k: string[]) => entities.world.with(...(k as never[]))
  g.load(characters as never)
  const frame = () => {
    biped({ dt: 1 / 60 })
    renderer.render({ dt: 1 / 60, alpha: 1 } as never)
  }
  /** Plays so many seconds; the furthest the arm was from hanging (radians). */
  const play = (seconds: number) => {
    let most = 0
    for (let i = 0; i < seconds * 60; i++) {
      frame()
      most = Math.max(most, who.view.getObjectByName('arm')!.quaternion.angleTo(new Quaternion()))
    }
    return most
  }
  frame()
  await expect.poll(() => who.view.getObjectByName('arm')).toBeTruthy()
  return { play, water: () => void (who.biped.action = { name: 'water', t: 0 }), who, see: (on: boolean) => void (renderer.inView = () => on) }
}

it('in the picture it plays whole, once', async () => {
  const { play, water, who } = await stage()
  expect(play(1)).toBeLessThan(0.01)
  water()
  expect(play(0.6)).toBeGreaterThan(1.9)
  expect(play(1)).toBeGreaterThan(1)
  expect(who.biped.action).toBeNull()
  expect(play(1)).toBeLessThan(0.01)
  // and again
  water()
  expect(play(0.6)).toBeGreaterThan(1.9)
})

it('made out of the picture, it is not made again when one looks', async () => {
  const { play, water, who, see } = await stage()
  play(1)
  see(false)
  play(0.2)
  water()
  play(60)
  expect(who.biped.action).toBeNull()
  see(true)
  expect(play(1.5)).toBeLessThan(0.01)
  // the next one is seen as ever
  water()
  expect(play(0.6)).toBeGreaterThan(1.9)
})

it('begun in the picture and ended out of it, it only settles when one looks again', async () => {
  const { play, water, see } = await stage()
  play(1)
  water()
  play(0.3)
  see(false)
  play(60)
  see(true)
  play(0.5)
  expect(play(1.5)).toBeLessThan(0.01)
})
