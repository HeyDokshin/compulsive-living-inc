/** Who speaks and who listens in a talk, and one that opens before the other one is there. */
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import cutscene, { type Cutscene } from '../../../src/plugins/cutscene'
import type { Entity } from '../../../src/sdk'
import { fakeGame } from '../../helpers/fakeApi'

function stage(plain = false) {
  const g = fakeGame()
  const player = g.player(1)
  const other = g.spawn({ transform: { x: 11.8, y: 8, z: 10.5, rotY: 0 }, biped: { speed: 0 } })
  const names = new Map<unknown, string>([
    [player, 'player'],
    [other, 'other'],
  ])
  /** Whose lips move, and what was said to the faces. */
  const talks = new Map<string, boolean>()
  const listens = new Map<string, boolean>()
  const letters: string[] = []
  g.services['faces:control'] = {
    ofLine: () => null,
    show: () => undefined,
    look: () => undefined,
    talk: (who: Entity, on: boolean) => void talks.set(names.get(who)!, on),
    listen: (who: Entity, on: boolean) => void listens.set(names.get(who)!, on),
    letter: (who: Entity, at: number, text: string) => void letters.push(names.get(who)! + ':' + text[at]),
  }
  let run!: (ctx: { dt: number }) => void
  const shot = { target: new THREE.Vector3(), yaw: 45, pitch: 30, zoom: 4, clip: 0, indoors: false, clear: 0, end: () => undefined }
  let shots = 0
  Object.assign(g.api, {
    render: {
      three: THREE,
      camera: { viewYaw: 45, shotWeight: 1, shot: () => (shots++, shot) },
      models: { skinned: () => null },
      weather: { drawsMist: !plain },
    },
    engineConfig: { camera: { viewSize: 24, fov: 22 } },
    options: { get: () => true },
    walk: { walker: () => ({ move: () => undefined }) },
    systems: { add: (s: { run: typeof run }) => void (run = s.run) },
  })
  Object.assign(g.api.world!, { blockerAt: () => undefined })
  g.load(cutscene)
  return { g, other, shot, talks, listens, letters, shots: () => shots, frame: () => run({ dt: 1 / 60 }), scene: g.services['cutscene:talk'] as Cutscene }
}

describe('a talk', () => {
  let s: ReturnType<typeof stage>
  beforeEach(() => void (s = stage()))
  afterEach(() => vi.unstubAllGlobals())
  const who = (m: Map<string, boolean>) => [...m].filter(([, on]) => on).map(([name]) => name)

  it('moves the lips of the one who speaks, and the other one listens', () => {
    s.scene.begin(s.other)
    s.scene.line('Привет')
    s.scene.typing(true)
    s.scene.letter(0, 'Привет')
    expect(who(s.talks)).toEqual(['other'])
    expect(who(s.listens)).toEqual(['player'])
    s.scene.typing(false)
    expect(who(s.talks)).toEqual([])
  })

  it('moves the lips of the player when the line is the player’s', () => {
    const player = s.g.api.entities!.player!() as Entity
    s.scene.begin(s.other)
    s.scene.line('Привет')
    s.scene.typing(true)
    s.scene.line('Ого', player)
    s.scene.typing(true, player)
    s.scene.letter(0, 'Ого')
    expect(who(s.talks)).toEqual(['player'])
    expect(who(s.listens)).toEqual(['other'])
    expect(s.letters).toEqual(['player:О'])
  })

  it('leaves both at rest when it is over', () => {
    s.scene.begin(s.other)
    s.scene.typing(true)
    s.scene.end()
    expect(who(s.talks)).toEqual([])
    expect(who(s.listens)).toEqual([])
  })

  it('is with the one talked to, nobody else, and with nobody once it is over', () => {
    const third = s.g.spawn({ transform: { x: 12.8, y: 8, z: 10.5, rotY: 0 } })
    expect(s.scene.with(s.other)).toBe(false)
    s.scene.begin(s.other)
    expect([s.scene.with(s.other), s.scene.with(third)]).toEqual([true, false])
    s.scene.begin(third)
    expect([s.scene.with(s.other), s.scene.with(third)]).toEqual([false, true])
    s.scene.end()
    expect(s.scene.with(third)).toBe(false)
  })

  it('gladdens one that is a thing of the room with what it does for joy, and not with a nod', () => {
    const keeper = new THREE.Object3D()
    const did: string[] = []
    const clips = { once: (name: string) => did.push(name), glad: (share: number) => did.push(`glad ${share}`) }
    Object.assign(s.g.api.render!.models!, { skinned: (o: unknown) => (o === keeper ? clips : null) })
    const faces = s.g.services['faces:control'] as { ofLine: () => string | null }
    const says = (feeling: string | null, chance: number) => {
      did.length = 0
      faces.ofLine = () => feeling
      vi.spyOn(Math, 'random').mockReturnValue(chance)
      s.scene.line('Привет')
      vi.restoreAllMocks()
      return [...did]
    }
    s.scene.begin(keeper as never)
    expect(says('joy', 0)).toEqual(['cheer', 'glad 1'])
    expect(says(null, 0)).toEqual(['nod'])
  })

  it('that opens before the other one is there begins once they are', () => {
    let there: Entity | null = null
    s.scene.conversation('test:desk', () => there)
    s.g.events.emit('ui:opened', { id: 'test:desk' } as never)
    s.frame()
    expect(s.scene.active).toBe(false)
    there = s.other
    s.frame()
    expect(s.scene.active).toBe(true)
    expect(s.shots()).toBe(1)
    s.g.events.emit('ui:closed', { id: 'test:desk' } as never)
    expect(s.scene.active).toBe(false)
  })

  it('that was closed before they came does not begin', () => {
    let there: Entity | null = null
    s.scene.conversation('test:desk', () => there)
    s.g.events.emit('ui:opened', { id: 'test:desk' } as never)
    s.g.events.emit('ui:closed', { id: 'test:desk' } as never)
    there = s.other
    s.frame()
    expect(s.scene.active).toBe(false)
  })

  it('cuts away what is before them in a room too, and opens the crowns', () => {
    s.scene.begin(s.other)
    s.frame()
    expect(s.shot.indoors).toBe(true)
    expect(s.shot.clear).toBeGreaterThan(0.5)
  })

  it('is taken wider when the phone is turned upright in the middle of it, from the same side', () => {
    const screen = Object.assign(new EventTarget(), { innerWidth: 1280, innerHeight: 760 })
    vi.stubGlobal('window', screen)
    s = stage()
    s.scene.begin(s.other)
    for (let i = 0; i < 300; i++) s.frame()
    const { zoom, yaw } = s.shot
    Object.assign(screen, { innerWidth: 430, innerHeight: 860 })
    screen.dispatchEvent(new Event('resize'))
    for (let i = 0; i < 300; i++) s.frame()
    expect(s.shot.zoom).toBeLessThan(zoom * 0.5)
    expect(s.shot.yaw).toBeCloseTo(yaw, 3)
  })

  it('is seen from higher up on the island with quick graphics: no mist hides the rest of it there', () => {
    const pitch = (plain: boolean, room: string | null) => {
      s = stage(plain)
      Object.assign(s.g.api.interiors!, { current: room })
      s.scene.begin(s.other)
      for (let i = 0; i < 600; i++) s.frame()
      return Math.round(s.shot.pitch)
    }
    expect([pitch(false, null), pitch(true, null), pitch(true, 'villagers:home_test')]).toEqual([12, 20, 12])
  })

  it('turns a neighbour to the player in a room, where the life of the island stands still; outdoors they turn by themselves', () => {
    const turned = (room: string | null) => {
      s = stage()
      Object.assign(s.g.api.interiors!, { current: room })
      Object.assign(s.other, { villager: { id: 'test:host' } })
      s.other.transform!.rotY = Math.PI / 2 // (away from the player, who is to the west)
      s.scene.begin(s.other)
      for (let i = 0; i < 120; i++) s.frame()
      return Math.sin(s.other.transform!.rotY) < 0
    }
    expect(turned('villagers:home_test')).toBe(true)
    expect(turned(null)).toBe(false)
  })
})
