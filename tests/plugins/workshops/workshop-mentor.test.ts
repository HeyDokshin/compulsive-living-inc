/** Who teaches in a workshop: at work whoever comes near, all ears in a talk, and gone with the room. */
import * as THREE from 'three'
import { beforeEach, expect, it, vi } from 'vitest'
import JSON5 from 'json5'
import { signal, type PluginApi } from '../../../src/sdk'
import { config } from '../../../src/plugins/workshops'
import { CRAFTS } from '../../../src/plugins/workshops/craft'
import { albumSchema, tradeSchema } from '../../../src/plugins/workshops/progress'
import { hall, installRooms } from '../../../src/plugins/workshops/rooms'
import { repoText } from '../../helpers/content'
import { fakeGame } from '../../helpers/fakeApi'

const trades = tradeSchema.array().parse(JSON5.parse(repoText('content/workshops/workshops.trades.json5')))
const kiln = trades.find((t) => t.craft === 'throw')!
type Spot = { x: number; y: number; z: number } | null

/** The kiln at four in the afternoon, when the mentor is at the wheel. `file`: their model is there. */
function workshop(file = true) {
  const g = fakeGame()
  const player = g.player(20)
  Object.assign(player.transform!, { x: 108.5, y: 8, z: 113.5 })
  for (const b of trades) g.registry('workshops:trades').register(b, 'test')
  g.time.hour = 16
  const said = { hands: [undefined, undefined] as (Spot | undefined)[], gaze: undefined as Spot | undefined, glad: 0, gone: 0, played: [] as string[] }
  const anim = {
    ...{ gait: vi.fn(), once: (name: string) => said.played.push(name) },
    hands: (l: Spot, r: Spot) => (said.hands = [l && { ...l }, r && { ...r }]),
    glad: () => said.glad++,
  }
  const scene = new THREE.Group()
  const camera = { shotWeight: 0 }
  const interiors = { current: null as string | null, area: () => ({ x: 100, z: 100, w: 16, d: 16 }), define: vi.fn(), exit: vi.fn() }
  let tick!: (at: { dt: number }) => void
  const rig = (id: string, opts?: { skin?: string }) => {
    const obj = Object.assign(new THREE.Group(), { name: id })
    if (opts?.skin) obj.userData.who = true
    else if (file) for (const part of ['base', 'work', 'beam']) obj.add(Object.assign(new THREE.Group(), { name: part }))
    return obj
  }
  Object.assign(g.api, {
    interiors,
    ui: { ...(g.api.ui as object), openId: signal<string | null>(null) },
    systems: { add: ({ run }: { run: typeof tick }) => (tick = run) },
    onDispose: vi.fn(),
    world: { setBlock: vi.fn() },
    render: {
      three: THREE,
      camera,
      add: (o: THREE.Object3D) => (scene.add(o), o),
      models: { voxel: () => new THREE.Group(), rig, skinned: (o: THREE.Object3D) => (file && o.userData.who ? anim : null), breadth: () => null },
      views: { place: (o: THREE.Object3D) => () => (o.removeFromParent(), said.gone++) },
    },
  })
  /** Whom the face is turned to: by the mentor's own doing, and by the scene of a talk. */
  const face = { at: null as unknown, scene: false }
  g.services['faces:control'] = { look: (_: unknown, at: unknown) => (face.at = at) }
  g.services['characters:pose'] = { habits: vi.fn(), placed: vi.fn(), gaze: (_: unknown, at?: Spot) => (said.gaze = at) }
  g.services['rooms:kit'] = { build: () => ({ dispose: vi.fn() }) }
  let page: string | null = null
  const atHome = installRooms(g.api as unknown as PluginApi, signal(albumSchema.parse({})), vi.fn(), () => page, config.parse({}))
  const go = (id: string | null) => {
    interiors.current = id
    g.events.emit('content:loaded', {} as never)
    g.events.emit('interior:changed', { id })
  }
  go(kiln.id)
  const obj = (id: string) => scene.getObjectByName(id)!
  return {
    ...{ g, said, face, player, go, scene, obj, camera, atHome },
    talk: (trade: string | null) => (page = trade),
    pass(seconds: number) {
      for (let i = 0; i < Math.round(seconds * 60); i++) tick({ dt: 1 / 60 })
    },
    yaw: () => obj(kiln.mentor).rotation.y,
    spin: () => obj(kiln.tool).getObjectByName('work')!.rotation.y,
  }
}
let w: ReturnType<typeof workshop>
beforeEach(() => {
  w = workshop()
  w.pass(1.5)
})
/** Stands two blocks off, before the counter. */
const comeNear = () => Object.assign(w.player.transform!, { x: 109.5, z: 107.1 })

it('at the tool both hands are on it, as far before the mentor as the arms are long', () => {
  const [left, right] = w.said.hands as [NonNullable<Spot>, NonNullable<Spot>]
  const { x, z } = w.obj(kiln.tool).position
  expect(x - w.obj(kiln.mentor).position.x).toBeCloseTo(CRAFTS.throw.at)
  // facing +x the left hand is on the far side from the counter
  for (const h of [left, right]) expect(Math.hypot(h.x - x, h.z - z)).toBeLessThan(0.15)
  expect(left.z).toBeLessThan(z - 0.05)
  expect(right.z).toBeGreaterThan(z + 0.05)
  expect(left.x).toBeLessThan(x)
})

it('what is put aside for the close-up of a talk comes back only when the camera has let go of them', () => {
  const hidden = () => {
    let n = 0
    w.scene.traverse((o) => void (n += Number(!o.visible)))
    return n
  }
  const mentor = w.obj(kiln.mentor).position
  w.talk(kiln.id)
  w.camera.shotWeight = 1
  w.atHome()!.before({ x: mentor.x, y: mentor.y + 1, z: mentor.z + 1, yaw: 0, pitch: 12, clip: 0.5 })
  w.pass(0.5)
  const away = hidden()
  expect(away).toBeGreaterThan(0)
  w.talk(null)
  w.camera.shotWeight = 0.2
  w.pass(0.5)
  expect(hidden()).toBe(away)
  w.camera.shotWeight = 0
  w.pass(1 / 60)
  expect(hidden()).toBe(0)
})

it('someone near is looked at, and the work goes on', () => {
  // (alone at it the eyes are on it)
  expect(w.said.gaze).toMatchObject({ x: w.obj(kiln.tool).position.x, z: w.obj(kiln.tool).position.z })
  comeNear()
  w.pass(1)
  const [spin, yaw] = [w.spin(), w.yaw()]
  w.pass(1)
  expect(w.spin()).toBeGreaterThan(spin + 0.5)
  expect(w.said.hands).not.toContain(null)
  expect(w.said.gaze).toMatchObject({ x: 109.5, z: 107.1 })
  expect(yaw).toBeCloseTo(Math.PI / 2, 2)
  expect(w.yaw()).toBeCloseTo(Math.PI / 2, 2)
  expect(w.said.glad).toBe(0)
  // …also when it is time to go for supplies: not while someone is there
  w.pass(40)
  expect(w.obj(kiln.mentor).position.x).toBe(109.5)
  expect(w.said.hands).not.toContain(null)
})

it('the face is turned to who is near, also at a right angle to the work; in a talk that is for its scene to do', () => {
  w.g.services['cutscene:talk'] = { with: () => w.face.scene, cheat: (yaw: number) => yaw }
  expect(w.face.at).toBeNull()
  comeNear()
  w.pass(1 / 60)
  expect(w.face.at).toBe(w.player)
  // the scene turns them to each other, and lets go of them when it ends: a frame before the window is gone, or after
  w.talk(kiln.id)
  Object.assign(w.face, { scene: true, at: 'scene' })
  w.pass(1)
  expect(w.face.at).toBe('scene')
  w.talk(null)
  w.pass(1 / 60)
  expect(w.face.at).toBe('scene')
  Object.assign(w.face, { scene: false, at: null })
  w.pass(1 / 60)
  expect(w.face.at).toBe(w.player)
  Object.assign(w.player.transform!, { x: 108.5, z: 113.5 })
  w.pass(1 / 60)
  expect(w.face.at).toBeNull()
})

it('in a talk they let go of the tool, step back from it and turn to the player; after it they are at work again', () => {
  comeNear()
  w.talk(kiln.id)
  w.pass(1 / 60)
  expect(w.said.hands).toEqual([null, null])
  w.pass(2)
  const spin = w.spin()
  w.pass(1)
  expect(w.spin()).toBe(spin)
  expect(w.said.hands).toEqual([null, null])
  const { x, z } = w.obj(kiln.mentor).position
  expect(x).toBeLessThan(109.4)
  expect(w.yaw()).toBeCloseTo(Math.atan2(109.5 - x, 107.1 - z), 2)
  expect(w.said.glad).toBe(1)
  expect(w.said.played).toContain('nod')

  w.talk(null)
  w.pass(2)
  expect(w.said.hands).not.toContain(null)
  expect(w.yaw()).toBeCloseTo(Math.PI / 2, 2)
  expect(w.obj(kiln.mentor).position.x).toBe(109.5)
  expect(w.spin()).toBeGreaterThan(spin)
})

it('a page of another workshop is no talk with this one', () => {
  comeNear()
  w.talk(trades.find((t) => t !== kiln)!.id)
  w.pass(1)
  expect(w.said.hands).not.toContain(null)
})

it('goes with the room, and once: when it is left, and when it is put up anew', () => {
  w.go(null)
  expect(w.said.gone).toBe(1)
  expect(w.scene.children[0]!.children).toHaveLength(0)
  w.go(kiln.id)
  expect(w.said.gone).toBe(1)
  w.g.events.emit('session:started', { loaded: true, slot: 'test' })
  expect(w.said.gone).toBe(2)
  w.go(hall)
  expect(w.said.gone).toBe(3)
  w.g.events.emit('workshops:displayed', { key: '' } as never)
  expect(w.said.gone).toBe(3)
})

it('with no model of the mentor the room stands all the same', () => {
  w = workshop(false)
  comeNear()
  w.pass(1)
  w.talk(kiln.id)
  w.pass(1)
  expect(w.obj(kiln.mentor)).toBeDefined()
  w.go(null)
  expect(w.scene.children[0]!.children).toHaveLength(0)
})
