/**
 * Mira at the museum's desk on a real island: she is the Mira of the story, so there is one of her; she keeps her
 * chair whatever she does with her hands, and the desk takes finds without her.
 */
import type { ComponentChildren, VNode } from 'preact'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../../src/engine/headless/HeadlessGame'
import type { InteractionContext } from '../../../src/engine/interact/Interactions'
import { HallConfig } from '../../../src/plugins/museum/hallConfig'
import { HALL_ID } from '../../../src/plugins/museum/halls'
import type { Section } from '../../../src/plugins/museum/sections'
import type { Entity } from '../../../src/sdk'
import { cast } from '../../helpers/cast'
import { mount, walk } from '../../helpers/component'
import { action, carried, clock, goInto, having, headlessIsland, hold, lawnOf, playerOf, savedOf, service } from '../../helpers/headlessIsland'
import { madeCorners } from '../../helpers/made'
import { modelsOf } from '../../helpers/models'
import { hallPlan, LAYOUTS } from '../../helpers/museum'

const FISH_HALL = 'museum:hall_fish'
const FIND = 'collection:crucian'
const FRAME = 1 / 30
/** How high the desk is (blocks). */
const DESK = 1
/** How tall a thing on a desk is (blocks). */
const tall = (id: string): number => {
  const def = modelsOf(id.split(':')[0]!).find((m) => m.id === id)!
  return (def.made ? madeCorners(def).size[1] : def.mesh!.size) * def.scale
}

const frames = (g: HeadlessGame, seconds: number, ...systems: string[]) => {
  const run = systems.map((id) => g.scheduler.list().find((s) => s.id === id)!)
  for (let t = 0; t < seconds; t += FRAME) for (const s of run) s.run({ dt: FRAME, time: t } as never)
}
/** The room as it is so many seconds later: who sits at the desk is seen to every frame. */
const wait = (g: HeadlessGame, seconds: number) => frames(g, seconds, 'museum:curator')
const miras = (g: HeadlessGame): Entity[] => having(g, 'visitor').filter((e) => e.visitor!.id === 'mira')
const askAtDesk = (g: HeadlessGame) => action(g, 'museum:desk').run({ actor: playerOf(g) } as unknown as InteractionContext)
const giveFind = (g: HeadlessGame): { ok: boolean } => {
  const { deps } = (g.ui.openWindow as unknown as { component(): { props: { deps: { donate(actor: Entity, id: string): { ok: boolean } } } } }).component()
    .props
  return deps.donate(playerOf(g), FIND)
}
const closeDesk = (g: HeadlessGame) => {
  g.ui.close()
  g.events.emit('ui:closed', { id: 'museum:desk' })
}
/** The desk's window as it is drawn now: what it says and who says it, what one can answer, her face on a page of it. */
const deskAsDrawn = (g: HeadlessGame) => {
  const v = (g.ui.openWindow as unknown as { component(): VNode<object> }).component()
  const view = mount(v.type as (p: object) => ComponentChildren, v.props)
  const find = (prop: string): Record<string, unknown> => [...walk(view.render())].find((n) => prop in n.props)?.props ?? {}
  const answers = () => ((find('items').items as Array<false | [string, () => void]>) ?? []).filter((c) => !!c)
  return {
    said: () => String(find('speaker').text),
    speaker: () => find('speaker').speaker,
    dialogue: () => find('speaker'),
    answers: () => answers().map(([label]) => label),
    choose: (label: string) => answers().find(([l]) => l === label)![1](),
    page: () => find('section') as unknown as { section: Section; face?: unknown; name: string; said: string },
  }
}

let g: HeadlessGame
beforeAll(async () => {
  clock(2026, 6, 15)
  g = await headlessIsland()
}, 60_000)
// (the shop writes its prices)
beforeEach(() => void vi.stubGlobal('getComputedStyle', () => ({ fontFamily: '' })))
afterEach(() => {
  closeDesk(g)
  if (g.interiors.current) goInto(g, null)
  service(g, 'visitors:people').dismiss('mira')
})
afterAll(() => void vi.useRealTimers())

describe('Mira at the desk of the museum', () => {
  it('there is one Mira: at the desk while you are in, gone when you leave', () => {
    // (the last scene left her on the island)
    service(g, 'visitors:people').put('mira', { x: 20, y: 5, z: 20, rotY: 0 })
    goInto(g, HALL_ID)
    wait(g, 0.2)
    expect(miras(g)).toHaveLength(1)
    const a = g.interiors.area(HALL_ID)
    const { curator } = hallPlan(HALL_ID)
    expect(miras(g)[0]!.transform).toMatchObject({ x: a.x + curator!.x, z: a.z + curator!.z + HallConfig.parse({}).curator.ahead })
    expect(miras(g)[0]!.model!.ref).toBe('museum:mira')
    // the other halls have no desk
    goInto(g, FISH_HALL)
    wait(g, 0.2)
    expect(miras(g)).toHaveLength(0)
    goInto(g, HALL_ID)
    wait(g, 0.2)
    expect(miras(g)).toHaveLength(1)
    goInto(g, null)
    wait(g, 0.2)
    expect(miras(g)).toHaveLength(0)
  })

  it('nothing as tall as her eyes stands on the desk: a talk is filmed along it, from either end', async () => {
    const { desk, away } = LAYOUTS.find((l) => l.id === HALL_ID)!.props
    expect(desk.length).toBeGreaterThan(0)
    const { seat, hips } = HallConfig.parse({}).curator
    const [mira] = await cast(['museum:mira'], true)
    let eyes = 0
    mira!.lib.eachEyes(({ height }) => (eyes = height))
    const over = seat - hips + eyes - DESK
    expect(over).toBeGreaterThan(0.2)
    for (const { model } of [...desk, away!]) expect(tall(model), model).toBeLessThan(over)
    // (what stood there once)
    expect(tall('decor:table_lamp')).toBeGreaterThan(over)
  })

  it.each([
    ['mira', HALL_ID, 'museum:curator'],
    ['kapa', 'administration:hall', 'administration:hall'],
  ])('%s, still walking off after a scene as you come in, is at her desk, and nowhere else', async (id, room, seats) => {
    const people = service(g, 'visitors:people')
    const lawn = lawnOf(g)
    Object.assign(playerOf(g).transform!, { x: lawn.x + 2.5, y: lawn.y, z: lawn.z + 2.5 })
    const came = vi.fn()
    void people.come(id).then(came)
    for (let i = 0; i < 600 && !came.mock.calls.length; i++) {
      frames(g, FRAME, 'visitors:walk')
      await Promise.resolve()
    }
    expect(came).toHaveBeenCalled()
    // (she stands a little, and goes)
    frames(g, 5, 'visitors:leave')
    expect(people.there(id)).toBe(false)
    expect(people.busy(id)).toBe(true)
    goInto(g, room)
    frames(g, 0.2, seats)
    const about = having(g, 'visitor').filter((e) => e.visitor!.id === id)
    expect(about).toHaveLength(1)
    expect(g.interiors.roomAt(about[0]!.transform!.x, about[0]!.transform!.z)).toBe(room)
    goInto(g, null)
    people.dismiss(id)
  })

  it('stays in her chair through a nod, a wave and a cheer', async () => {
    goInto(g, HALL_ID)
    wait(g, 0.1)
    const mira = miras(g)[0]!
    const { y } = mira.transform!
    const [body] = await cast(['museum:mira'], true)
    mira.view = body!.view as never
    const loop = vi.spyOn(body!.anim, 'loop')
    const once = vi.spyOn(body!.anim, 'once')
    for (const name of ['nod', 'wave', 'cheer'] as const) {
      mira.biped!.action = { name, t: 0 }
      for (let t = 0; t < 3; t += FRAME) {
        frames(g, FRAME, 'museum:curator', 'characters:biped')
        expect(mira.transform!.y).toBe(y)
      }
      expect(mira.biped!.action).toBeNull()
    }
    expect(once.mock.calls.map(([name]) => name)).toEqual(['writingNod', 'seatedWaveL', 'seatedCheer'])
    // (the pose was asked for at all, and had)
    expect(loop).toHaveBeenCalled()
    expect(loop.mock.results.every((r) => r.value === true)).toBe(true)
    expect([...new Set(loop.mock.calls.map(([name]) => name))].filter((name) => !/^(seated|writing)/.test(name))).toEqual([])
  })

  it('takes a find at the desk while Mira is away in a scene', () => {
    const people = service(g, 'visitors:people')
    people.put('mira', { x: 20, y: 5, z: 20, rotY: 0 }, { stay: true })
    expect(people.busy('mira')).toBe(true)
    goInto(g, HALL_ID)
    wait(g, 1)
    expect(miras(g).map((e) => e.transform!.x)).toEqual([20])
    hold(g, FIND)
    askAtDesk(g)
    expect(g.ui.openWindow?.id).toBe('museum:desk')
    // nobody speaks: the card on the desk is read, and she has not been met
    const desk = deskAsDrawn(g)
    expect(desk.speaker()).toBe('Стойка музея')
    expect(desk.said()).toContain('Скоро вернусь!')
    expect(desk.answers()).toContain('Подарить находку')
    expect(desk.answers()).not.toContain('Как дела у музея?')
    expect(savedOf(g, 'museum:curator')).toEqual({ met: false })
    // …and a find is given as ever
    desk.choose('Подарить находку')
    expect(desk.page()).toMatchObject({ name: 'Стойка музея', face: undefined, said: 'Что оставить для музея?' })
    desk.page().section.entries[0]!.use!.run()
    expect(desk.said()).toContain('теперь в музее')
    expect(carried(g, FIND)).toBe(0)
    expect(service(g, 'museum:donations').has(FIND)).toBe(true)
    closeDesk(g)
    // the scene is over: she is back at the desk
    people.release('mira')
    wait(g, 0.2)
    expect(miras(g)).toHaveLength(1)
    expect(miras(g)[0]!.transform!.x).not.toBe(20)
    askAtDesk(g)
    expect(deskAsDrawn(g).speaker()).toBe('Мира, смотрительница')
    expect(deskAsDrawn(g).answers()).toContain('Как дела у музея?')
    expect(savedOf(g, 'museum:curator')).toEqual({ met: true })
  })

  it('lets one finish at the desk that was found empty, should she come back meanwhile: no lips move, no close-up', () => {
    const people = service(g, 'visitors:people')
    const talk = service(g, 'cutscene:talk')
    people.put('mira', { x: 20, y: 5, z: 20, rotY: 0 }, { stay: true })
    goInto(g, HALL_ID)
    wait(g, 0.2)
    askAtDesk(g)
    // (as the window tells of itself in the game)
    g.events.emit('ui:opened', { id: 'museum:desk' })
    const desk = deskAsDrawn(g)
    expect(desk.speaker()).toBe('Стойка музея')
    people.release('mira')
    frames(g, 0.5, 'museum:curator', 'cutscene:shot')
    expect(miras(g)[0]!.transform!.x).not.toBe(20)
    expect(talk.active).toBe(false)
    expect(desk.speaker()).toBe('Стойка музея')
    expect(desk.dialogue()).toMatchObject({ onTyping: undefined, onLine: undefined, onBlip: undefined })
    closeDesk(g)
    // …and the next time she is talked to
    askAtDesk(g)
    g.events.emit('ui:opened', { id: 'museum:desk' })
    expect(talk.with(miras(g)[0]!)).toBe(true)
    expect(deskAsDrawn(g).dialogue().onLine).toBeTypeOf('function')
  })

  it.each([
    ['Mira', HALL_ID, 'museum:curator', () => miras(g)[0]!],
    ['Kapa', 'administration:hall', 'administration:hall', () => having(g, 'visitor').find((e) => e.visitor!.id === 'kapa')!],
    ['Tosha', 'shop:room', 'shop:shopRoom', () => service(g, 'shop:counter').keeper()!],
  ] as const)('%s turns to the camera in a talk with her, and not in one with somebody else', (_, room, system, keeper) => {
    goInto(g, room)
    frames(g, 0.2, system)
    const talk = service(g, 'cutscene:talk')
    const cheat = vi.spyOn(talk, 'cheat')
    const other = g.entities.spawn({ transform: { ...playerOf(g).transform! } })
    talk.begin(other)
    frames(g, 0.2, system)
    talk.end()
    g.entities.despawn(other)
    expect(cheat).not.toHaveBeenCalled()
    talk.begin(keeper())
    frames(g, 0.2, system)
    talk.end()
    expect(cheat).toHaveBeenCalled()
    cheat.mockRestore()
  })

  it('has one look, at the desk and in the portrait on its pages', () => {
    const portrait = vi.fn((_model: Entity['model']) => Promise.resolve(''))
    Object.assign(g, { icons: { portrait, item: () => Promise.resolve('') } })
    goInto(g, HALL_ID)
    wait(g, 0.1)
    hold(g, 'collection:dragonfly')
    askAtDesk(g)
    const desk = deskAsDrawn(g)
    desk.choose('Подарить находку')
    expect(desk.page().name).toBe('Мира, смотрительница')
    expect(portrait.mock.lastCall![0]).toEqual(miras(g)[0]!.model)
    expect(miras(g)[0]!.model).toMatchObject({ shape: 'skinned', ref: 'museum:mira' })
  })
})

it('works without the visitors plugin', async () => {
  const errors = vi.spyOn(console, 'error')
  const bare = await headlessIsland(5, {}, ['visitors'])
  goInto(bare, HALL_ID)
  wait(bare, 1)
  expect(having(bare, 'visitor')).toEqual([])
  hold(bare, FIND)
  askAtDesk(bare)
  expect(bare.ui.openWindow?.id).toBe('museum:desk')
  expect(giveFind(bare).ok).toBe(true)
  expect(errors).not.toHaveBeenCalled()
}, 60_000)
