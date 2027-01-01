/** A gesture is over when it is over, seen or not: nobody makes it a minute late, when the camera comes back to them. */
import { AnimationClip, Bone, Group, Mesh, Quaternion, QuaternionKeyframeTrack, Scene, Vector3 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { LAYS } from '../../../src/engine/models/skinnedTypes'
import { noPictures } from '../../helpers/models'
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
async function stage(late?: Promise<unknown>) {
  const ctx2d = { createRadialGradient: () => ({ addColorStop: () => undefined }), fillRect: () => undefined }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx2d }) })
  const models = new Registry('models', ModelDefSchema)
  const library = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
  models.register({ id: 't:boy', url: 'x.glb', skinned: {} } as never, 't')
  Object.assign(library.skinned, {
    load: async () => {
      await late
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
      return { ...none, ...paces, pictures: noPictures(), scene, clips, scale: 1, sole: 0, roles: {}, hits: {}, grip: new Quaternion() }
    },
  })
  const entities = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
  const renderer = new EntityRenderer(library.uniforms, new Scene(), entities, library, { surfaceY: () => 0 } as never)
  const who = entities.world.add({
    transform: { x: 0, y: 0, z: 0, rotY: 0 },
    model: { shape: 'skinned', ref: 't:boy', size: [1, 1, 1] },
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
      most = Math.max(most, who.view.getObjectByName('arm')?.quaternion.angleTo(new Quaternion()) ?? 0)
    }
    return most
  }
  const there = () => expect.poll(() => who.view.getObjectByName('arm')).toBeTruthy()
  frame()
  if (!late) await there()
  return {
    there,
    play,
    water: () => void (who.biped.action = { name: 'water', t: 0 }),
    who,
    see: (on: boolean) => void (renderer.inView = () => on),
    asPlayer: () => void ((g.api.entities as { player: unknown }).player = () => who),
  }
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

it('asked for while the file is on its way, it is made whole and at its own pace once that is there', async () => {
  let come = () => undefined as void
  const { there, play, water, who } = await stage(new Promise<void>((ok) => (come = ok)))
  water()
  // (longer than the gesture itself takes)
  play(2)
  expect(who.biped.action).toMatchObject({ name: 'water', t: 0 })
  come()
  await there()
  // from its beginning: the arm is on its way up, up in the middle, and down at the end of the second it takes
  expect(play(0.1)).toBeLessThan(1)
  expect(play(0.4)).toBeGreaterThan(1.9)
  expect(who.biped.action).not.toBeNull()
  play(0.6)
  expect(who.biped.action).toBeNull()
  play(0.5)
  expect(play(1)).toBeLessThan(0.01)
})

it('…and not at all when that takes long: nobody answers minutes late, and the gesture is over in its time', async () => {
  let come = () => undefined as void
  const { there, play, water, who } = await stage(new Promise<void>((ok) => (come = ok)))
  water()
  play(2.6)
  expect(who.biped.action!.t).toBeGreaterThan(0)
  play(0.6)
  expect(who.biped.action).toBeNull()
  come()
  await there()
  expect(play(1.5)).toBeLessThan(0.01)
})

/** The plugin alone round one character that only notes what it is told to play. */
function noting(settings: { season?: string; rain?: boolean; hour?: number } = {}) {
  const played: string[] = []
  const jars: Array<[number, number]> = []
  const anim = {
    ...{ names: ['idle'], holding: false, has: () => true, seconds: () => 1, once: (name: string) => played.push(name) },
    ...{ rest: (name: string) => played.push(`-${name}`), gaze: () => undefined, gait: () => undefined, grab: () => undefined },
    jar: (degrees: number, hold: number) => jars.push([degrees, hold]),
  }
  const who = { uid: 4, biped: { speed: 0 }, view: { visible: true, position: new Vector3() } }
  const g = fakeGame()
  let biped: (c: { dt: number }) => void = () => undefined
  Object.assign(g.api, {
    systems: { add: (s: { run: typeof biped }) => void (biped = s.run) },
    render: { models: { skinned: () => anim } },
  })
  Object.assign(g.time, { season: settings.season ?? 'summer', hour: settings.hour ?? 12 })
  if (settings.rain) g.services['weather:forecast'] = { current: () => ({ precipitation: 'rain' }), temperature: () => 15 }
  ;(g.api.entities as { query: unknown }).query = () => [who]
  g.load(characters as never)
  const stand = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.1) biped({ dt: 0.1 })
  }
  return { g, who, anim, played, jars, stand }
}

it('someone left standing finds something to do, by the weather and the season', () => {
  const summer = noting()
  summer.stand(4)
  expect(summer.played).toEqual([])
  summer.stand(600)
  expect(summer.played.length).toBeGreaterThan(30)
  expect(summer.played).not.toContain('shiver')
  const winter = noting({ season: 'winter' })
  winter.stand(600)
  expect(winter.played).toContain('shiver')
  const wet = noting({ rain: true })
  wet.stand(600)
  expect(wet.played).toContain('wipe')
})

it('walking off breaks an idle gesture off, and a full hand keeps off the face', () => {
  const { who, anim, played, stand } = noting({ season: 'winter' })
  while (!played.length) stand(0.1)
  const doing = played[0]!
  who.biped.speed = 1
  stand(0.2)
  expect(played).toEqual([doing, `-${doing}`])
  who.biped.speed = 0
  anim.holding = true
  played.length = 0
  stand(600)
  expect([...new Set(played)].sort()).toEqual(['peer', 'rock', 'roll'])
})

it('a tool that hits something is felt in the arms, as hard as the tool kicks back', () => {
  const { g, who, jars } = noting()
  g.registry('items').register({ id: 't:axe', name: 'Axe', held: { recoil: 0.2 } } as never, 't')
  g.registry('interactions').register({ id: 't:chop', tool: '#t:axes' } as never, 't')
  g.registry('interactions').register({ id: 't:look' } as never, 't')
  const act = (id: string, held: string | null) => g.events.emit('interaction:performed', { id, ctx: { held, actor: who } } as never)
  act('t:chop', 't:axe')
  act('t:look', 't:axe')
  act('t:chop', null)
  expect(jars).toEqual([[9, 0.055]])
})

it('gestures of someone in a seat are made in the seat, and the eyes follow what they are told to', () => {
  const { g, who, anim, played, stand } = noting()
  const looks: unknown[] = []
  Object.assign(anim, { loop: () => true, gaze: (at: unknown) => void looks.push(at) })
  const pose = g.services['characters:pose'] as { set(e: unknown, p: string | null): void; gaze(e: unknown, at: object | null): void }
  const nod = () => {
    played.length = 0
    Object.assign(who.biped, { action: { name: 'nod', t: 0 } })
    stand(1.5)
    return [...played]
  }
  const guest = { x: 1, y: 2, z: 3 }
  pose.set(who, 'writing')
  pose.gaze(who, guest)
  expect(nod()).toEqual(['writingNod', '-writingNod'])
  pose.set(who, 'seated')
  expect(nod()).toEqual(['seatedNod', '-seatedNod'])
  expect(looks.at(-1)).toBe(guest)
  pose.set(who, null)
  pose.gaze(who, null)
  expect(nod()).toEqual(['nod', '-nod'])
  expect(looks.at(-1)).toBeNull()
})

it('a guest, or whoever else is no resident, looks at the player near them', () => {
  const { g, who, anim, stand } = noting()
  const looks: unknown[] = []
  Object.assign(anim, { gaze: (at: unknown) => void looks.push(at), glad: () => undefined })
  Object.assign(who, { visitor: { id: 'kapa' } })
  const player = { transform: { x: 1, y: 0, z: 2 } }
  ;(g.api.entities as { player: unknown }).player = () => player
  stand(0.1)
  expect(looks).toEqual([player.transform])
  // told to look at nobody (one writes at a desk), they do not, till their eyes are their own again
  const pose = g.services['characters:pose'] as { gaze(e: unknown, at: object | null | undefined): void }
  pose.gaze(who, null)
  stand(0.1)
  expect(looks.at(-1)).toBeNull()
  pose.gaze(who, undefined)
  stand(0.1)
  expect(looks.at(-1)).toBe(player.transform)
})

it('everyone has habits of their own, till they are told otherwise', () => {
  const { g, who, played, stand } = noting()
  const pose = g.services['characters:pose'] as { habits(e: unknown, h: object | null): void }
  const others = ['peer', 'roll', 'stretch', 'skyward', 'brush', 'scratch', 'yawn']
  pose.habits(who, { moves: Object.fromEntries(others.map((m) => [m, 0])) })
  stand(600)
  expect(new Set(played)).toEqual(new Set(['rock']))
  // (the only one left to make: made again)
  expect(played.length).toBeGreaterThan(1)
  played.length = 0
  pose.habits(who, null)
  stand(600)
  expect(new Set(played).size).toBeGreaterThan(4)
})

it('settings of the rig’s steps left in a config file are passed over', () => {
  const g = fakeGame()
  let read: object = {}
  const define = (s: { parse(v: unknown): object }) => (read = s.parse({ stride: 2, armSwing: 1, seat: 0.3 }))
  Object.assign(g.api, { config: { define, onChange: () => {} } })
  g.load(characters as never)
  expect(Object.keys(read)).not.toHaveLength(0)
  expect(read).not.toHaveProperty('stride')
})

it('one who is drawn by no character model ends what they began in its time, too', () => {
  const who = { uid: 5, biped: { speed: 0, action: { name: 'wave', t: 0 } as object | null }, view: { visible: true, position: new Vector3() } }
  const g = fakeGame()
  let biped: (c: { dt: number }) => void = () => undefined
  Object.assign(g.api, {
    systems: { add: (s: { run: typeof biped }) => void (biped = s.run) },
    render: { models: { skinned: () => null } },
  })
  ;(g.api.entities as { query: unknown }).query = () => [who]
  g.load(characters as never)
  biped({ dt: 0.5 })
  expect(who.biped.action).toMatchObject({ t: 0.5 })
  for (let i = 0; i < 3; i++) biped({ dt: 0.5 })
  expect(who.biped.action).toBeNull()
})

it('the player waits for no file: what they do is over in its time, and they may walk on', async () => {
  const { play, water, who, asPlayer } = await stage(new Promise(() => undefined))
  asPlayer()
  water()
  play(1.5)
  expect(who.biped.action).toBeNull()
})
