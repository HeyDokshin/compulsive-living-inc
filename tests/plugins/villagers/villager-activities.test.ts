/** What a villager does at an hour is an entry of `villagers:activities`: the game's own by short names, a mod's by its id. */
import { expect, it } from 'vitest'
import { Config } from '../../../src/plugins/villagers/config'
import { setupRoutine } from '../../../src/plugins/villagers/routine'
import type { ActivityDef, Brain } from '../../../src/plugins/villagers/types'
import type { PluginApi } from '../../../src/sdk'
import { fakeGame, nothing } from '../../helpers/fakeApi'

/** `way`: may a way be found when they look for one? */
function village(schedule: Array<[number, number, string]>, way: () => boolean = () => true) {
  const g = fakeGame()
  let tick!: (ctx: { dt: number }) => void
  const asked: Array<{ to: { x: number; z: number }; beside: boolean }> = []
  Object.assign(g.api, {
    systems: { add: (s: { id: string; run: typeof tick }) => void (s.id === 'brains' && (tick = s.run)) },
    walk: {
      stand: () => 4,
      floorAt: () => 4,
      // (a straight way there: the cell asked for, or the one before it when told to stop beside)
      path: (_from: unknown, o: { to: { x: number; z: number }; goal?: unknown }) => (asked.push({ to: o.to, beside: !!o.goal }), way() ? [o.to] : null),
    },
    onDispose: () => {},
  })
  Object.assign(g.api.interiors as object, { roomAt: () => null })
  Object.assign(g.time, { hour: 10 })
  const activities = g.registry('villagers:activities') as unknown as Parameters<typeof setupRoutine>[1]['activities']
  const home = g.spawn({ villagerHome: { id: 'v:mila' }, transform: { x: 30.5, y: 4, z: 30.5, rotY: 0 } } as never)
  const npc = g.spawn({ villager: { id: 'v:mila' }, biped: { speed: 0 }, transform: { x: 12.5, y: 4, z: 12.5, rotY: 0 } } as never)
  const one = <T>(value: T) => ({ get: () => value }) as never
  Object.assign(g.api, { placement: { sizeX: 64, sizeZ: 64 } })
  const routine = setupRoutine(new Proxy(g.api, { get: (o, k) => (k in o ? o[k as never] : nothing) }) as never, {
    cfg: Config.parse({}),
    defs: one({ id: 'v:mila', personality: 'p:calm', she: true }),
    personalities: one({ id: 'p:calm', schedule }),
    lines: { all: () => [] } as never,
    activities,
    npcs: [npc] as never,
    homeOf: () => home as never,
    door: () => ({ x: 30, z: 32 }),
    resident: () => undefined,
    situation: () => ({}) as never,
    moodDefOf: () => undefined,
    wearMood: () => {},
  })
  const brain = (dt = 5): Brain => (tick({ dt }), routine.brains.get(npc)!)
  return { g, activities, brain, asked, npc, routine }
}

it("a mod's activity is where its villager goes at its hour, and what they turn to there", () => {
  const v = village([[0, 24, 'mymod:dance']])
  const seen: string[] = []
  v.activities.register({
    id: 'mymod:dance',
    emote: 'emotes:note',
    place: (ctx) => (seen.push(`${ctx.id} from ${ctx.door.x},${ctx.door.z}`), { to: { x: 20, z: 21 }, face: { x: 20.5, z: 25.5 } }),
  } satisfies ActivityDef as never)
  const b = v.brain()
  expect(b.activity).toBe('mymod:dance')
  expect(seen).toEqual(['v:mila from 30,32'])
  expect(v.asked).toEqual([{ to: { x: 20, z: 21 }, beside: false }])
  expect(b.face).toEqual({ x: 20.5, z: 25.5 })
})

it("the game's own go by their short names, and an activity nobody knows is a stroll near home", () => {
  const plaza = village([[0, 24, 'plaza']])
  expect(plaza.g.registry('villagers:activities').ids().sort()).toEqual(['villagers:own', 'villagers:plaza', 'villagers:shore', 'villagers:visit'])
  plaza.brain()
  // the plaza is south of the island's middle (the island is 64 × 64)
  expect(plaza.asked).toHaveLength(1)
  expect(Math.hypot(plaza.asked[0]!.to.x - 32, plaza.asked[0]!.to.z - 38)).toBeLessThan(9)

  const lost = village([[0, 24, 'mymod:gone']])
  lost.brain()
  expect(lost.asked).toHaveLength(1)
  expect(Math.hypot(lost.asked[0]!.to.x - 30, lost.asked[0]!.to.z - 34)).toBeLessThan(9)
})

it('an activity may send them beside a thing, not onto it, or nowhere at all', () => {
  const v = village([[0, 24, 'mymod:stall']])
  let open = true
  v.activities.register({ id: 'mymod:stall', place: () => (open ? { to: { x: 8, z: 8 }, beside: true } : null) } as never)
  v.brain()
  expect(v.asked).toEqual([{ to: { x: 8, z: 8 }, beside: true }])
  // closed: nowhere to do it, so a stroll near home the next time they think of where to go
  open = false
  const b = v.brain()
  b.path = []
  b.wait = 0
  v.brain()
  expect(v.asked).toHaveLength(2)
  expect(v.asked.at(-1)!.beside).toBe(false)
})

it('one who found no way looks for it again soon, and does not turn to a place they are not at', () => {
  let way = false
  const v = village([[0, 24, 'mymod:view']], () => way)
  v.activities.register({ id: 'mymod:view', place: () => ({ to: { x: 20, z: 21 }, face: { x: 20.5, z: 25.5 } }) } as never)
  const was = v.npc.transform!.rotY
  const b = v.brain()
  expect(b.face).toBeUndefined()
  expect(b.wait).toBeLessThanOrEqual(4)
  way = true
  v.brain()
  expect(v.npc.transform!.rotY).toBe(was)
  expect(b.path).toEqual([{ x: 20, z: 21 }])
  expect(b.face).toEqual({ x: 20.5, z: 25.5 })
})

it('one who is there already, or has only something to look at, turns to it', () => {
  for (const place of [{ to: { x: 12, z: 12 }, face: { x: 12.5, z: 20.5 } }, { face: { x: 12.5, z: 20.5 } }]) {
    const v = village([[0, 24, 'mymod:view']], () => false)
    v.npc.transform!.rotY = 2
    v.activities.register({ id: 'mymod:view', place: () => place } as never)
    v.brain()
    v.brain()
    v.brain() // (they turn, they don't snap round)
    expect(v.npc.transform!.rotY).toBe(0)
  }
})

it('one on their way stops short of a player who is busy, and goes on when they are free', () => {
  const v = village([[0, 24, 'mymod:view']])
  v.activities.register({ id: 'mymod:view', place: () => ({ to: { x: 12, z: 22 } }) } as never)
  const me = v.g.spawn({ player: {}, transform: { x: 13.5, y: 4, z: 20.5, rotY: 0 } } as never) as unknown as { transform: { x: number; z: number } }
  const at = v.npc.transform!
  const apart = () => Math.hypot(at.x - me.transform.x, at.z - me.transform.z)
  const b = v.brain()
  b.path = Array.from({ length: 10 }, (_, i) => ({ x: 12, z: 13 + i }))
  const talk = (v.g.api.control as PluginApi['control']).hold('test:talk')
  for (let i = 0; i < 400; i++) v.brain(0.05)
  expect(apart()).toBeGreaterThan(2.5)
  expect(at.z).toBeGreaterThan(16)
  // one who is near already goes away freely
  me.transform.z = at.z - 1
  for (let i = 0; i < 20; i++) v.brain(0.05)
  expect(at.z).toBeGreaterThan(18.5)
  me.transform.z = 21.5
  const stopped = at.z
  talk()
  for (let i = 0; i < 100; i++) v.brain(0.05)
  expect(at.z).toBeGreaterThan(stopped)
})

it('goes in by a door that is open by then, and comes out by one', () => {
  let activity = 'sleep'
  const v = village([[0, 24, 'sleep']])
  const passed: number[] = []
  let seen = true
  v.g.services['doors:way'] = { pass: () => (passed.push(1), seen ? 0.5 : 0) }
  v.g.hooks.tap('villagers:activity', () => activity)
  const sizes: Array<number | null> = []
  Object.assign(v.g.api, {
    render: { views: { setLit: () => {}, offset: (_e: unknown, x: number | null, ...o: number[]) => void sizes.push(x === null ? null : o[4]!) } },
  })
  const at = v.npc.transform!
  Object.assign(at, { x: 30.5, z: 32.5 })
  const b = v.brain(0.1)
  // at the door: it opens first, they stand before it and look at it
  for (let i = 0; i < 3; i++) v.brain(0.1)
  expect([passed.length, b.asleep, at.z]).toEqual([1, false, 32.5])
  for (let i = 0; i < 6; i++) v.brain(0.1)
  expect([passed.length, b.asleep, at.z]).toEqual([1, true, 30.5])
  // (in there they are not drawn: their head would stick out of the floor behind the open door; a visitor sees them)
  expect(sizes).toEqual([0])
  v.g.events.emit('interior:changed', { id: 'v:room' })
  v.brain(0.1)
  expect(sizes).toEqual([0, null, 0])
  // morning: they are seen once it is open
  activity = 'plaza'
  v.brain(0.1)
  expect([passed.length, b.asleep, at.z]).toEqual([2, true, 30.5])
  for (let i = 0; i < 6; i++) v.brain(0.1)
  expect([passed.length, b.asleep, sizes.at(-1)]).toEqual([2, false, null])
  expect(at.z).toBeGreaterThan(31.5)
  // nobody looks: in at once
  seen = false
  activity = 'sleep'
  Object.assign(at, { x: 30.5, z: 32.5 })
  for (let i = 0; i < 3; i++) v.brain(0.1)
  expect(b.asleep).toBe(true)
})

/** A neighbour with a spoon in hand beside a dry flower, at the moment they have begun to water it. */
function gardener(carried: number | null = 1) {
  const v = village([[0, 24, 'garden']])
  v.g.spawn({ flower: { watered: 0 }, transform: { x: 12.5, y: 4, z: 14.5, rotY: 0 } } as never)
  const usedWith: Array<number | null> = []
  Object.assign(v.g.api, {
    interactions: { at: (e: typeof v.npc) => (usedWith.push(e.inventory!.equipped), {}), perform: () => ({ id: 'garden:water' }) },
  })
  const inventory = {
    slots: [
      { id: 'core:watering_can', count: 1 },
      { id: 'core:spoon', count: 1 },
    ],
    equipped: carried,
  }
  Object.assign(v.npc, { inventory })
  const start = () => {
    for (let i = 0; i < 200 && !v.npc.biped!.action; i++) v.brain(0.1)
    expect(v.npc.biped!.action?.name).toBe('water')
  }
  start()
  return { ...v, inventory, usedWith, start }
}

it('one who waters a flower has the can in hand till the move is over, then what they carried', () => {
  for (const carried of [1, null]) {
    const v = gardener(carried)
    expect([v.usedWith, v.inventory.equipped]).toEqual([[0], 0])
    for (let i = 0; i < 5; i++) v.brain(0.1)
    expect(v.inventory.equipped).toBe(0)
    v.npc.biped!.action = null
    v.brain(0.1)
    expect(v.inventory.equipped).toBe(carried)
    // and so the next time
    v.start()
    expect(v.inventory.equipped).toBe(0)
    v.npc.biped!.action = { name: 'wave', t: 0 }
    v.brain(0.1)
    expect(v.inventory.equipped).toBe(carried)
    expect(v.npc.biped!.action.name).toBe('wave')
  }
})

it('nothing to water after all: the can does not stay in hand', () => {
  const v = gardener()
  v.npc.biped!.action = null
  v.brain(0.1)
  Object.assign(v.g.api.interactions as object, { perform: () => null })
  for (let i = 0; i < 200 && v.usedWith.length < 2; i++) v.brain(0.1)
  expect([v.usedWith, v.inventory.equipped]).toEqual([[0, 0], 1])
})

it('called away while watering, they put the can away and the move ends there', () => {
  const calls: Array<(v: ReturnType<typeof gardener>) => void> = [
    (v) => v.routine.talkWith(v.npc),
    (v) => void v.routine.held.set('v:mila', null),
    (v) => void v.routine.put('v:mila', { x: 20, z: 20 }),
    (v) => v.g.events.emit('interior:changed', { id: 'v:room' }),
  ]
  for (const call of calls) {
    const v = gardener()
    v.npc.biped!.action!.t = 0.4
    call(v)
    v.brain(0.1)
    expect(v.inventory.equipped).toBe(1)
    // (the next frame that moves the body ends it: see `characters:biped`)
    expect(v.npc.biped!.action).toEqual({ name: 'water', t: 0.4, duration: 0.4 })
    // not begun yet: there is nothing to end
    const w = gardener()
    call(w)
    w.brain(0.1)
    expect([w.inventory.equipped, w.npc.biped!.action]).toEqual([1, null])
  }
})

it('dressed anew while watering, they go back to what they carry now', () => {
  const v = gardener()
  Object.assign(v.inventory, { slots: [{ id: 'core:watering_can', count: 1 }], equipped: null })
  v.brain(0.1)
  expect(v.inventory.equipped).toBe(0)
  v.npc.biped!.action = null
  v.brain(0.1)
  expect(v.inventory.equipped).toBeNull()
})
