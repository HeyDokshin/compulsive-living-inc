/**
 * Mira at the museum's desk on a real island: she is the Mira of the story, so there is one of her; she keeps her
 * chair whatever she does with her hands, and the desk takes finds without her.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../../src/engine/headless/HeadlessGame'
import type { InteractionContext } from '../../../src/engine/interact/Interactions'
import { HALL_ID } from '../../../src/plugins/museum/halls'
import type { Entity } from '../../../src/sdk'
import { cast } from '../../helpers/cast'
import { action, carried, clock, goInto, having, headlessIsland, hold, lawnOf, playerOf, service } from '../../helpers/headlessIsland'
import { hallPlan } from '../../helpers/museum'

const FISH_HALL = 'museum:hall_fish'
const FIND = 'collection:crucian'
const FRAME = 1 / 30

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

let g: HeadlessGame
beforeAll(async () => {
  clock(2026, 6, 15)
  g = await headlessIsland()
}, 60_000)
afterEach(() => {
  g.ui.close()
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
    expect(miras(g)[0]!.transform).toMatchObject({ x: a.x + curator!.x, z: a.z + curator!.z })
    expect(miras(g)[0]!.model!.skin).toBe('museum:mira')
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
    expect(once.mock.calls.map(([name]) => name)).toEqual(['seatedNod', 'seatedWaveL', 'seatedCheer'])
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
    expect(giveFind(g).ok).toBe(true)
    expect(carried(g, FIND)).toBe(0)
    expect(service(g, 'museum:donations').has(FIND)).toBe(true)
    g.ui.close()
    // the scene is over: she is back at the desk
    people.release('mira')
    wait(g, 0.2)
    expect(miras(g)).toHaveLength(1)
    expect(miras(g)[0]!.transform!.x).not.toBe(20)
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
