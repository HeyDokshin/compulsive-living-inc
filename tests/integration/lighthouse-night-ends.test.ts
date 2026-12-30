/**
 * However the night of the lighthouse ends, and whenever the player comes to it: watched, skipped, broken or cut short, late
 * at night, without a boat — what it leaves is the same, or it has not been.
 */
import type { VNode } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { Entity } from '../../src/engine/types'
import type { Page } from '../../src/plugins/lighthouse/creditsText'
import { t } from '../../src/sdk'
import { mount } from '../helpers/component'
import { action, clock, having, playerOf, reload, service } from '../helpers/headlessIsland'
import {
  been,
  begin,
  bodies,
  bond,
  canBegin,
  command,
  credits,
  evening,
  gather,
  left,
  lineOf,
  NIGHT,
  pass,
  saved,
  scene,
  step,
  tower,
  until,
} from '../helpers/lighthouseNight'

beforeEach(() => clock(2026, 5, 1))
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const from = (e: Entity, to: Entity) => Math.hypot(e.transform!.x - to.transform!.x, e.transform!.z - to.transform!.z)
/** How far each neighbour is from their own house or tent. */
const fromHome = (g: HeadlessGame) =>
  bond(g)
    .ids()
    .map((id) =>
      from(
        bond(g).body(id)!,
        having(g, 'villagerHome').find((e) => (e.villagerHome as { id: string }).id === id)!,
      ),
    )
const inland = (g: HeadlessGame) => Object.assign(playerOf(g).transform!, { x: g.placement.sizeX / 2 + 0.5, z: g.placement.sizeZ / 2 + 6.5 })
/** What the night has put over the screen, and the lights it holds. */
const overlay = (g: HeadlessGame) => {
  const own = g.ui.inSlot('screen').find((e) => e.owner === 'lighthouse')!.component as unknown as () => VNode<Record<'running' | 'lights', { value: unknown }>>
  const { running, lights } = own().props
  return { running: running.value, lights: lights.value }
}
/** The pages the credits' own window shows now. */
const pages = (g: HeadlessGame): readonly Page[] => {
  const windows = (g.ui as unknown as { windows: { value: Map<string, { component: () => VNode }> } }).windows.value
  const told = windows.get('lighthouse:credits')!.component()
  return (mount(told.type as never, {}).render() as VNode<{ pages: readonly Page[] }>).props.pages
}
const cameOn = (all: readonly Page[]) => all.flatMap((p) => (p.kind === 'guests' ? p.guests : []))
/** All that a night leaves behind, but for where the player stands. */
const outcome = (g: HeadlessGame) => ({
  done: saved(g).story.done,
  guests: saved(g).guests,
  bells: service(g, 'economy:wallet').bells.value,
  credits: pages(g),
  left: left(g),
  overlay: overlay(g),
})
const AFTER = { efims: 1, osya: 0, held: ['lighthouse:credits'] }

describe('the night, however it ends', () => {
  it.each([0, 12, 40, 75])(
    'skipped after %i steps, leaves what one watched to its end does',
    async (steps) => {
      const watched = await evening(11, 3)
      await begin(watched)
      expect(await until(watched, () => credits(watched))).toBe(true)
      const g = await evening(11, 3)
      const had = service(g, 'economy:wallet').bells.value
      await begin(g)
      for (let i = 0; i < steps; i++) await step(g)
      expect(scene(g)).toBe(NIGHT)
      const save = vi.spyOn(g.sessions, 'save')
      service(g, 'scenes:play').skip()
      expect(await until(g, () => credits(g), false)).toBe(true)
      expect(save).toHaveBeenCalled()
      expect(outcome(g)).toEqual(outcome(watched))
      expect(left(g)).toEqual(AFTER)
      expect(overlay(g)).toEqual({ running: false, lights: null })
      expect(service(g, 'economy:wallet').bells.value - had).toBe(10000)
      expect(been(g)).toBe(true)
    },
    60_000,
  )

  it('is rewarded once: remembered, it gives nothing more', async () => {
    const g = await evening(11, 3)
    expect(await pass(g)).toBe(true)
    g.ui.close()
    const { bells } = service(g, 'economy:wallet')
    const had = bells.value
    action(g, 'lighthouse:again').run({ actor: playerOf(g), target: tower(g) } as never)
    await until(g, () => scene(g) !== null, false)
    service(g, 'scenes:play').skip()
    expect(await until(g, () => credits(g), false)).toBe(true)
    expect(bells.value).toBe(had)
    expect(left(g)).toEqual(AFTER)
  }, 60_000)

  it.each(['dark', 'sea', 'land', 'wave'])(
    'broken at “%s”, has not been, gives everything back and can be begun again',
    async (what) => {
      const g = await evening(5, 2)
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const scenes = service(g, 'scenes:play')
      const play = scenes.play.bind(scenes)
      vi.spyOn(scenes, 'play').mockImplementationOnce((id, opts) => {
        const broken = () => {
          throw new Error('a broken step')
        }
        return play(id, { ...opts, actions: { ...opts!.actions, [what]: broken } })
      })
      await begin(g)
      expect(await until(g, () => g.ui.holds.list().length === 0)).toBe(true)
      expect([been(g), credits(g), canBegin(g)]).toEqual([false, false, true])
      expect(left(g)).toEqual({ efims: 0, osya: 0, held: [] })
      expect(overlay(g)).toEqual({ running: false, lights: null })
    },
    60_000,
  )

  it('closed in the middle and opened again by day, finds everybody at home and nobody at the tower', async () => {
    const g = await evening(23, 8)
    await begin(g)
    for (let i = 0; i < 30; i++) await step(g)
    await g.sessions.save()
    g.engineConfig.light.time = 12
    await g.sessions.load()
    g.engineConfig.light.time = 12
    expect(Math.max(...fromHome(g))).toBeLessThan(8)
    expect(left(g)).toEqual({ efims: 0, osya: 0, held: [] })
    expect(canBegin(g)).toBe(false)
  }, 60_000)

  it('without a way in for a boat, has Efim come on foot', async () => {
    const g = await evening(11, 2)
    vi.spyOn(service(g, 'terrain:water'), 'kindAt').mockReturnValue(null as never)
    await begin(g)
    const said = new Set<string>()
    let walked = 0
    let last: { x: number; z: number } | null = null
    await until(g, () => {
      const line = lineOf(g)
      if (line) said.add(line.text)
      const at = having(g, 'lightkeeper')[0]?.transform
      if (at && last) walked += Math.hypot(at.x - last.x, at.z - last.z)
      last = at ? { x: at.x, z: at.z } : null
      return credits(g)
    })
    expect(credits(g)).toBe(true)
    expect(walked).toBeGreaterThan(4)
    expect([...said]).toContain(t('lh.s.f3_night.nobody'))
    expect(left(g)).toEqual(AFTER)
  }, 60_000)
})

describe('the neighbours, late in the evening', () => {
  /** A minute and a half of their walk. */
  const walk = (g: HeadlessGame) => {
    for (let i = 0; i < 90; i++) {
      g.scheduler.run('frame', { dt: 1, alpha: 1 } as never)
      g.tick(20)
    }
  }
  it('get up and come as the player does, and go to their own beds when he leaves', async () => {
    clock(2026, 5, 1, 23)
    const g = await evening(11, 4)
    const cape = { ...playerOf(g).transform! }
    inland(g)
    walk(g)
    expect(Math.max(...fromHome(g))).toBeLessThan(2)
    Object.assign(playerOf(g).transform!, cape)
    walk(g)
    for (const e of bodies(g)) expect(from(e, tower(g))).toBeLessThan(14)
    expect(having(g, 'visitor')).toHaveLength(2)
    inland(g)
    gather(g)
    expect(having(g, 'visitor')).toHaveLength(0)
    walk(g)
    expect(Math.max(...fromHome(g))).toBeLessThan(2)
  }, 60_000)

  it('who promised to come do not move away before it', async () => {
    const g = await evening(11, 8)
    const may = (id: string) => g.hooks.run('villagers:mayLeave', true, { id } as never)
    // (those in the middle of a story of their own stay for that anyway)
    const [one, other] = bond(g).ids().filter(may) as [string, string]
    expect(other).toBeDefined()
    const choices = g.hooks.run('villagers:choices', [] as Array<[string, () => void]>, { id: one, npc: bond(g).body(one)! } as never)
    choices.find(([label]) => label.includes(t('lh.invite')))![1]()
    expect(saved(g).guests[one]).toBe('comes')
    expect([may(one), may(other)]).toEqual([false, true])
  }, 60_000)
})

describe('the credits of an island', () => {
  it('have everybody who came with what they brought, what was done, and the island’s music quiet meanwhile', async () => {
    const g = await evening(11, 9)
    vi.spyOn(service(g, 'museum:donations'), 'count').mockReturnValue(7)
    const back = vi.fn()
    const hush = vi.spyOn(service(g, 'ambience:music'), 'hush').mockReturnValue(back)
    expect(await pass(g)).toBe(true)
    expect(hush).toHaveBeenCalledOnce()
    const came = cameOn(pages(g))
    expect(came.map((x) => x.name).sort()).toEqual(
      bond(g)
        .ids()
        .map((id) => t(bond(g).def(id)!.name))
        .sort(),
    )
    for (const one of came) expect(one.brings).toBe(t(`lh.g.${one.id.split(':')[1]}.brings`))
    const deeds = pages(g).find((p) => p.kind === 'deeds')
    expect(deeds?.kind === 'deeds' && deeds.deeds).toContainEqual({ text: 'lh.credits.museum', count: 7 })
    // (motion reduced: as many on a page as fit it)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    expect(pages(g).flatMap((p) => (p.kind === 'guests' ? [p.guests.length] : []))).toEqual([4, 4, 1])
    expect(back).not.toHaveBeenCalled()
    g.ui.close()
    expect(back).toHaveBeenCalledOnce()
    expect(g.ui.holds.list()).toEqual([])
  }, 60_000)

  it('are the same a month later, whoever has come and gone since', async () => {
    const g = await evening(11, 3)
    const [gone] = bond(g).ids() as [string]
    expect(await pass(g)).toBe(true)
    const then = cameOn(pages(g))
    expect(then).toHaveLength(3)
    g.ui.close()
    command(g, 'villagers', 'leave', gone)
    g.days(15)
    command(g, 'villagers', 'add')
    await reload(g)
    g.days(15)
    expect(cameOn(pages(g))).toEqual(then)
  }, 60_000)
})
