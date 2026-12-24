/**
 * Festival stories as a plugin (stage 34): an arc begins when its guest comes to prepare, steps count what the
 * player does, a part's reward is paid once and waits for room in the pockets, a festival jumped over is played
 * from memory, and a save made in the middle of a step loads. The calendar is a stand-in a test turns by hand.
 */
import { describe, expect, it } from 'vitest'
import festivals from '../../../src/plugins/festivals'
import type { FestivalArcs } from '../../../src/plugins/festivals/defs'
import items from '../../../src/plugins/items'
import type { Entity } from '../../../src/sdk'
import { fakeGame, STAND } from '../../helpers/fakeApi'

type Saver = { version: number; save(): unknown; load(d: unknown): void }
type System = { id: string; run(ctx: { dt: number; time: number }): void }
type Choice = { id: string; label: string; run(): string | void }

const ARC = 'festivals:test'
const EVENT = 'events:test'
const part = (title: string, more: object = {}) => ({ title, ...more })
/** The lanterns of the evening as these tests set them: how many, and how far apart (cells). */
const LANTERNS = 4
const APART = 10

type AddStep = (id: string, p: string, order: number, track: string, more?: object) => void

/** `more`: what else the arc has (its own hours…) and extra steps. */
function game(more: { arc?: object; steps?: (step: AddStep) => void } = {}) {
  const g = fakeGame()
  const savers: Saver[] = []
  const systems: System[] = []
  const calendar = { phase: null as 'prep' | 'on' | null, year: 2026 }
  const wallet = { bells: 0, add: (n: number) => void (wallet.bells += n) }
  const learned: string[] = []
  const letters: Array<{ from: string; gift?: { item: string; count: number } }> = []
  Object.assign(g.api, {
    save: { hasData: false, register: (s: Saver) => void savers.push(s) },
    systems: { add: (s: System) => void systems.push(s) },
    placement: { find: (near: { x: number; z: number }) => ({ x: Math.floor(near.x), z: Math.floor(near.z), y: STAND }) },
    config: { define: (s: { parse(v: unknown): unknown }) => s.parse({ lights: { count: LANTERNS, apart: APART } }), onChange: () => {} },
  })
  g.items(
    { id: 'fish:carp', tags: ['collection:fish'] },
    { id: 'bug:ant', tags: ['collection:bugs'] },
    { id: 'core:wood', tags: ['core:wood'] },
    { id: 'core:stone' },
    { id: 'fest:garland', stack: 1 },
    { id: 'fest:globe', stack: 1 },
    { id: 'fest:hat' },
  )
  g.load(items as never)
  g.services['events:now'] = { event: () => undefined, phase: () => calendar.phase, year: () => calendar.year, guest: () => undefined }
  g.services['economy:wallet'] = wallet
  g.services['crafting:book'] = { learn: (id: string) => !!learned.push(id) }
  g.services['mail:box'] = { send: (l: (typeof letters)[number]) => void letters.push(l) }
  g.load(festivals as never)
  g.registry('crafting:recipes').register({ id: 'fest:recipe', item: 'fest:garland' } as never, 'test')
  g.registry('festivals:arcs').register(
    {
      id: ARC,
      event: EVENT,
      name: 'Test lights',
      memoryNote: 'note',
      ...more.arc,
      parts: {
        prep: part('Getting ready', { reward: { items: [{ item: 'fest:garland', count: 1 }], recipes: ['fest:recipe'] } }),
        evening: part('The evening', { reward: { items: [{ item: 'fest:globe', count: 1 }], bells: 100 } }),
        after: part('The morning after', { letter: { from: 'Guest', text: 'Thanks', gift: { item: 'fest:hat', count: 1 } } }),
      },
    } as never,
    'test',
  )
  const step: AddStep = (id, p, order, track, extra = {}) =>
    void g.registry('festivals:steps').register({ id, arc: ARC, part: p, order, title: id, track, count: 1, ...extra } as never, 'test')
  step('fest:wood', 'prep', 1, 'deliver', { params: { tag: '#core:wood' }, count: 3 })
  step('fest:lantern', 'evening', 1, 'guest', { memory: { track: 'visit', params: { place: 'museum' }, count: 1 } })
  step('fest:snow', 'evening', 5, 'catch', {
    count: 2,
    optional: true,
    reward: { bells: 50 },
    params: { model: 'fest:snow', name: 'Snow light', label: 'Catch' },
  })
  step('fest:lights', 'evening', 6, 'light', {
    count: 3,
    optional: true,
    params: { model: 'fest:lamp', done: 'fest:lamp_lit', dim: { p: '#888888' }, name: 'Lantern', label: 'Light' },
  })
  step('fest:letter', 'after', 1, 'morning')
  more.steps?.(step)

  const inv = () =>
    g.services['items:inventory'] as {
      add(a: Entity, id: string, n?: number): number
      remove(a: Entity, id: string, n?: number): number
      count(a: Entity, id: string): number
    }
  const arcs = () => g.services['festivals:arcs'] as FestivalArcs
  return {
    g,
    calendar,
    wallet,
    learned,
    letters,
    saver: savers[savers.length - 1]!,
    arcs,
    inv,
    /** A second of the evening's activities goes by. */
    tick: () => systems.find((x) => x.id === 'activities')!.run({ dt: 1, time: 0 }),
    lanterns: () => [...g.entities].filter((e) => e.festLantern),
    snowLights: () => [...g.entities].filter((e) => e.snowLight),
    state: () => arcs().list()[0]!.state,
    /** The calendar turns: the guest comes (or has gone) and a day starts. */
    turn: (phase: 'prep' | 'on' | null, dayIndex: number, year = calendar.year) => {
      calendar.phase = phase
      calendar.year = year
      g.day(dayIndex)
    },
    choices: (): Choice[] => g.hooks.run('events:choices' as never, [] as never, { event: { id: EVENT } } as never) as never,
    talk: () => g.events.emit('events:talked' as never, { guest: 'events:guest', event: EVENT } as never),
  }
}
/** The steps up to the morning after, played live. */
function playLive(s: ReturnType<typeof game>, p: Entity) {
  s.turn('prep', 101)
  s.inv().add(p, 'core:wood', 3)
  s.choices()[0]!.run()
  s.turn('on', 108)
  s.talk()
}

describe('festival stories', () => {
  it('begin when the guest comes to prepare; the guest takes what the step asks', () => {
    const s = game()
    const p = s.g.player(6)
    expect(s.state()).toBe('never')
    expect(s.arcs().active()).toBeNull()
    s.turn('prep', 101)
    expect(s.state()).toBe('live')
    expect(s.arcs().active()).toMatchObject({ arc: ARC, step: { id: 'fest:wood' } })
    // nothing to give yet: the button is there, the guest says what is missing
    s.inv().add(p, 'core:wood', 2)
    s.inv().add(p, 'core:stone', 4)
    const [give] = s.choices()
    expect(give!.label).toContain('3')
    give!.run()
    expect(s.inv().count(p, 'core:wood')).toBe(0)
    expect(s.arcs().progress('fest:wood')).toBe(2)
    expect(s.arcs().wanted(ARC)).toMatchObject({ left: 1, have: 0 })
    // one short: the guest says so (a reply in words, with how many are missing) and takes nothing
    expect(s.choices()[0]!.run()).toContain('1')
    expect(s.arcs().progress('fest:wood')).toBe(2)
    s.inv().add(p, 'core:wood', 5)
    s.choices()[0]!.run()
    expect(s.inv().count(p, 'core:wood')).toBe(4) // only what was still needed
    expect(s.inv().count(p, 'core:stone')).toBe(4)
    expect(s.arcs().progress('fest:wood')).toBe(3)
    expect(s.arcs().active()?.step?.id).toBe('fest:lantern')
    expect(s.choices()).toEqual([])
    expect(s.inv().count(p, 'fest:garland')).toBe(1)
    expect(s.learned).toEqual(['fest:recipe'])
  })

  it('evening steps wait for the days of the event, whatever the hour', () => {
    const s = game()
    const p = s.g.player(6)
    s.turn('prep', 101)
    s.inv().add(p, 'core:wood', 3)
    s.choices()[0]!.run()
    s.talk()
    s.arcs().track('catch', 5)
    expect(s.arcs().active()?.step?.id).toBe('fest:lantern')
    expect(s.arcs().progress('fest:snow')).toBe(0)
    s.turn('on', 108)
    s.g.time.hour = 9
    s.talk()
    expect(s.arcs().active()?.step?.id).toBe('fest:letter')
    expect(s.inv().count(p, 'fest:globe')).toBe(1)
    expect(s.wallet.bells).toBe(100)
    // the activity is out in the evening's hours, and counts until the morning after
    expect(s.arcs().active()?.activities).toEqual([])
    s.g.time.hour = 19
    expect(
      s
        .arcs()
        .active()
        ?.activities.map((a) => a.id),
    ).toEqual(['fest:snow', 'fest:lights'])
    s.arcs().track('catch', 2)
    expect(s.wallet.bells).toBe(150)
    expect(
      s
        .arcs()
        .active()
        ?.activities.map((a) => a.id),
    ).toEqual(['fest:lights'])
  })

  it('the evening sets lanterns out to light and snow lights to catch, and takes them away after', () => {
    const s = game()
    const p = s.g.player(6)
    playLive(s, p)
    s.g.time.hour = 12
    s.tick()
    expect(s.lanterns()).toEqual([])
    expect(s.snowLights()).toEqual([])
    s.g.time.hour = 19
    s.tick()
    // as many as the config says (more than the step asks), all dark, apart from each other
    const dark = s.lanterns()
    expect(dark).toHaveLength(LANTERNS)
    expect(dark.every((e) => e.festLantern!.lit === false)).toBe(true)
    // they look as the step says: its model in the colours it has until done, then the model of a done one
    expect(dark[0]!.model).toMatchObject({ ref: 'fest:lamp', palette: { p: '#888888' } })
    expect(dark[0]!.name).toBe('Lantern')
    for (const a of dark)
      for (const b of dark) if (a !== b) expect(Math.hypot(a.transform!.x - b.transform!.x, a.transform!.z - b.transform!.z)).toBeGreaterThanOrEqual(APART)
    s.g.act('festivals:light', { actor: p, target: dark[0] })
    s.g.act('festivals:light', { actor: p, target: dark[1] })
    expect(s.arcs().progress('fest:lights')).toBe(2)
    const lit = s.lanterns().filter((e) => e.festLantern!.lit)
    expect(lit).toHaveLength(2)
    expect(lit[0]!.model).toMatchObject({ ref: 'fest:lamp_lit' })
    expect(lit[0]!.model!.palette).toBeUndefined()
    expect(s.lanterns()).toHaveLength(LANTERNS)
    // a snow light appears by the player; a net swung next to it catches it
    s.tick()
    const [light] = s.snowLights()
    expect(light).toBeDefined()
    const at = light!.transform!
    Object.assign(p.transform!, { x: at.x + 0.5, z: at.z })
    s.g.act('festivals:catch', { actor: p, x: Math.floor(at.x), z: Math.floor(at.z) })
    expect(s.arcs().progress('fest:snow')).toBe(1)
    expect(s.snowLights()).not.toContain(light)
    // a session starts anew in the evening: the lanterns lit before are lit
    s.g.events.emit('session:started', { loaded: true, slot: 'test' } as never)
    expect(s.lanterns()).toEqual([])
    s.tick()
    expect(s.lanterns().filter((e) => e.festLantern!.lit)).toHaveLength(2)
    // the third finishes the activity: the lanterns stay alight for the rest of the evening
    s.g.act('festivals:light', { actor: p, target: s.lanterns().find((e) => !e.festLantern!.lit) })
    expect(
      s
        .arcs()
        .active()
        ?.activities.map((a) => a.id),
    ).toEqual(['fest:snow'])
    s.tick()
    expect(s.lanterns().filter((e) => e.festLantern!.lit)).toHaveLength(3)
    // the morning after: nothing is left of the evening
    s.turn('on', 109)
    s.tick()
    expect(s.snowLights()).toEqual([])
    expect(s.lanterns()).toEqual([])
  })

  it('a festival of the day has its activities out in its own hours; catches and dishes count for them', () => {
    const s = game({
      arc: { hours: [9, 19] },
      steps: (step) => {
        step('fest:fish', 'evening', 7, 'collect', { params: { tag: '#collection:fish' }, count: 2, optional: true })
        step('fest:dishes', 'evening', 8, 'cook', { count: 1, optional: true, reward: { bells: 40 } })
      },
    })
    const p = s.g.player(6)
    const open = () =>
      s
        .arcs()
        .active()
        ?.activities.map((a) => a.id)
    const caught = (id: string) => s.g.deeds.did('catch', { actor: p, id, of: 'items' })
    // during the preparation nothing of the day counts
    s.turn('prep', 101)
    caught('fish:carp')
    expect(s.arcs().progress('fest:fish')).toBe(0)
    s.inv().add(p, 'core:wood', 3)
    s.choices()[0]!.run()
    s.turn('on', 108)
    s.g.time.hour = 21
    expect(open()).toEqual([])
    caught('fish:carp')
    expect(s.arcs().progress('fest:fish')).toBe(0)
    s.g.time.hour = 12
    expect(open()).toEqual(['fest:snow', 'fest:lights', 'fest:fish', 'fest:dishes'])
    s.tick()
    expect(s.lanterns()).toHaveLength(LANTERNS)
    // a bug is not a fish; another actor's catch is not the player's
    caught('bug:ant')
    s.g.deeds.did('catch', { actor: {} as never, id: 'fish:carp', of: 'items' })
    expect(s.arcs().progress('fest:fish')).toBe(0)
    caught('fish:carp')
    caught('fish:carp')
    expect(s.arcs().progress('fest:fish')).toBe(2)
    s.g.deeds.did('cook', { id: 'kitchen:soup', facts: { dish: 'kitchen:soup' } })
    expect(open()).toEqual(['fest:snow', 'fest:lights'])
    expect(s.wallet.bells).toBe(40)
  })

  it('an activity that puts things into the world must say what they look like', () => {
    const s = game()
    const add = (track: string, params?: object) =>
      s.g
        .registry('festivals:steps')
        .register({ id: `fest:bad_${track}`, arc: ARC, part: 'evening', order: 20, title: 'x', track, optional: true, params } as never, 'test')
    expect(() => add('light')).toThrow(/look/)
    expect(() => add('catch', { model: 'fest:x' })).toThrow(/look/)
    expect(() => add('collect')).not.toThrow()
  })

  it('pay a reward once: the date set back into the window restarts nothing', () => {
    const s = game()
    const p = s.g.player(6)
    playLive(s, p)
    s.turn('on', 109) // the morning after: the letter
    expect(s.state()).toBe('finished')
    expect(s.letters).toHaveLength(1)
    expect(s.letters[0]!.gift).toEqual({ item: 'fest:hat', count: 1 })
    // back to a day of preparation, and everything is done again
    s.turn('prep', 102)
    expect(s.state()).toBe('finished')
    expect(s.arcs().active()).toBeNull()
    expect(s.choices()).toEqual([])
    s.inv().add(p, 'core:wood', 3)
    s.talk()
    s.turn('on', 108)
    s.talk()
    s.turn('on', 109)
    expect(s.inv().count(p, 'core:wood')).toBe(3)
    expect(s.inv().count(p, 'fest:garland')).toBe(1)
    expect(s.inv().count(p, 'fest:globe')).toBe(1)
    expect(s.wallet.bells).toBe(100)
    expect(s.learned).toEqual(['fest:recipe'])
    expect(s.letters).toHaveLength(1)
    // the next year it is played anew, and paid anew
    s.turn('prep', 466, 2027)
    expect(s.state()).toBe('live')
    s.choices()[0]!.run()
    expect(s.inv().count(p, 'fest:garland')).toBe(2)
  })

  it('a reward that finds the pockets full waits, and its claim is not spent', () => {
    const s = game()
    const p = s.g.player(2)
    s.turn('prep', 101)
    s.inv().add(p, 'core:wood', 13) // two slots full: 10 and 3
    s.choices()[0]!.run() // 10 left in one slot: the garland takes the other
    expect(s.inv().count(p, 'fest:garland')).toBe(1)
    // the evening's globe has no room
    s.turn('on', 108)
    s.talk()
    const key = `festivals:${ARC}:2026:evening`
    expect(s.inv().count(p, 'fest:globe')).toBe(0)
    expect(s.g.time.claimed(key)).toBe(false)
    expect(s.wallet.bells).toBe(0)
    expect(s.g.drops()).toEqual([]) // not thrown on the ground either
    // still no room the next morning; then there is
    s.turn('on', 109)
    expect(s.g.time.claimed(key)).toBe(false)
    s.inv().remove(p, 'core:wood', 10)
    s.turn('on', 110)
    expect(s.inv().count(p, 'fest:globe')).toBe(1)
    expect(s.wallet.bells).toBe(100)
    expect(s.g.time.claimed(key)).toBe(true)
    s.turn('on', 111)
    expect(s.inv().count(p, 'fest:globe')).toBe(1)
    expect(s.wallet.bells).toBe(100)
  })

  it('a festival jumped over is missed, and is played from memory with the same rewards', () => {
    const s = game()
    const p = s.g.player(6)
    s.turn('prep', 101)
    s.inv().add(p, 'core:wood', 2)
    s.choices()[0]!.run() // half-started
    s.turn(null, 140) // a month on: the whole window is behind
    expect(s.state()).toBe('missed')
    expect(s.arcs().active()).toBeNull()
    s.inv().add(p, 'core:wood', 3)
    expect(s.choices()).toEqual([])
    expect(s.arcs().deliver(ARC)).toBe(0) // not at the guest, not anywhere
    expect(s.arcs().remember(ARC)).toBe(true)
    expect(s.arcs().remember(ARC)).toBe(false) // already being remembered
    expect(s.state()).toBe('memory')
    expect(s.arcs().progress('fest:wood')).toBe(0) // from the start
    expect(s.arcs().deliver(ARC)).toBe(3)
    expect(s.inv().count(p, 'fest:garland')).toBe(1)
    // no guest to talk to: the step's own variant counts instead
    s.talk()
    expect(s.arcs().active()?.step?.id).toBe('fest:lantern')
    s.g.events.emit('interior:changed', { id: 'museum:hall' } as never)
    expect(s.arcs().active()?.step?.id).toBe('fest:letter')
    expect(s.inv().count(p, 'fest:globe')).toBe(1)
    expect(
      s
        .arcs()
        .active()
        ?.activities.map((a) => a.id),
    ).toEqual(['fest:snow', 'fest:lights']) // at any hour
    s.turn(null, 141)
    expect(s.state()).toBe('finished')
    expect(s.letters).toHaveLength(1)
    expect(s.arcs().remember(ARC)).toBe(false)
  })

  it('a festival never met can be remembered, but not while it is on', () => {
    const s = game()
    s.g.player(6)
    s.turn(null, 140)
    expect(s.state()).toBe('never')
    s.calendar.phase = 'on'
    expect(s.arcs().remember(ARC)).toBe(false)
    s.calendar.phase = null
    expect(s.arcs().remember(ARC)).toBe(true)
    expect(s.arcs().list()[0]).toMatchObject({ id: ARC, year: 2026, state: 'memory' })
  })

  it('a save made in the middle of a step loads; no save at all is a fresh start', () => {
    const s = game()
    const p = s.g.player(6)
    s.turn('prep', 101)
    s.inv().add(p, 'core:wood', 2)
    s.choices()[0]!.run()
    const saved = JSON.parse(JSON.stringify(s.saver.save()))
    expect(s.saver.version).toBe(1)

    const again = game()
    again.g.player(6)
    again.calendar.phase = 'prep'
    again.saver.load(saved)
    again.g.events.emit('session:started', { loaded: true, slot: 'test' } as never)
    expect(again.arcs().progress('fest:wood')).toBe(2)
    expect(again.arcs().active()).toMatchObject({ arc: ARC, step: { id: 'fest:wood' } })
    expect(JSON.parse(JSON.stringify(again.saver.save()))).toEqual(saved)

    const old = game()
    old.saver.load(undefined)
    expect(old.saver.save()).toEqual({ arcs: {} })
    old.saver.load({ arcs: { [ARC]: { done: ['fest:wood', 'fest:wood'], year: 2026, mode: 'live' } } })
    old.calendar.phase = 'prep'
    expect(old.arcs().active()?.step?.id).toBe('fest:lantern')
  })
})
