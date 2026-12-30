/** The scenes plugin itself: one scene at a time, whoever asks for the next one and whenever they do. */
import { describe, expect, it, vi } from 'vitest'
import scenes, { type PlayOptions, type Scenes } from '../../../src/plugins/scenes'
import type { Entity } from '@sdk'
import { fakeControl, fakeGame, nothing } from '../../helpers/fakeApi'

type System = { id: string; run(ctx: { dt: number; time: number }): void }
const CAST = { who: { name: 'Кто-то', voice: 300, speed: 0.03 } }

function stage() {
  const g = fakeGame()
  const systems: System[] = []
  const control = fakeControl()
  const disposers: Array<() => void> = []
  const keys = new Map<string, () => void>()
  g.services['player:control'] = { walking: false, stop: () => undefined, walkTo: () => false }
  Object.assign(g.api, {
    control,
    systems: { add: (s: System) => void systems.push(s) },
    input: { device: { value: 'keyboard' }, on: (a: string, fn: () => void) => void keys.set(a, fn), keyLabel: (a: string) => a },
    render: nothing,
    // a step up from x = 8 on
    walk: { floorAt: (x: number) => (x > 7.9 ? 1 : 0) },
    onDispose: (fn: () => void) => void disposers.push(fn),
    log: { warn: () => undefined, error: () => undefined },
  })
  g.load(scenes)
  g.player(1)
  const reg = g.registry('scenes:scripts')
  reg.register(
    {
      id: 'test:task',
      cast: CAST,
      steps: [
        { task: 'do', text: 'Сделай' },
        { say: 'who', text: 'Готово' },
      ],
    } as never,
    'test',
  )
  reg.register(
    {
      id: 'test:line',
      cast: CAST,
      steps: [
        { say: 'who', text: 'Раз' },
        { say: 'who', text: 'Два' },
      ],
    } as never,
    'test',
  )
  reg.register({ id: 'test:pause', cast: CAST, steps: [{ wait: 1 }] } as never, 'test')
  reg.register({ id: 'test:run', cast: CAST, steps: [{ run: 'act' }, { wait: 1 }] } as never, 'test')
  const log: string[] = []
  g.events.on('scenes:started', ({ id }) => void log.push(`start ${id}`))
  g.events.on('scenes:ended', ({ id, skipped }) => void log.push(`end ${id}${skipped ? ' skipped' : ''}`))
  const service = g.services['scenes:play'] as Scenes
  /** Whatever was promised by now has happened. */
  const settle = async () => {
    for (let i = 0; i < 50; i++) await Promise.resolve()
  }
  const frame = async (seconds: number) => {
    systems.find((s) => s.id === 'scene')!.run({ dt: seconds, time: 0 })
    await settle()
  }
  /** Free for long enough: what there is to tell is told. */
  const tell = () => systems.find((s) => s.id === 'tell')!.run({ dt: 60, time: 0 })
  const holds = () => control.holds.list().map((h) => h.reason)
  return { g, keys, service, log, settle, frame, tell, holds, dispose: () => disposers.forEach((f) => f()) }
}
const never: PlayOptions = { tasks: { do: { check: () => false } } }

describe('a scene asked for by the player while another plays', () => {
  for (const [when, first, opts] of [
    ['a task of the player’s', 'test:task', never],
    ['a line', 'test:line', {}],
    ['a pause', 'test:pause', {}],
  ] as const)
    it(`skips it during ${when}, begins once it is over, and leaves the player free`, async () => {
      const s = stage()
      const one = s.service.play(first, opts)
      await s.settle()
      expect(s.service.current.value).toBe(first)
      const two = s.service.play('test:pause', { interrupt: true })
      await s.settle()
      expect(s.log).toEqual([`start ${first}`, `end ${first} skipped`, 'start test:pause'])
      expect(await one).toEqual({ skipped: true, how: 'interrupted' })
      expect(s.service.current.value).toBe('test:pause')
      expect(s.holds().sort()).toEqual(['scenes:play', 'scenes:stage'])
      await s.frame(2)
      expect(await two).toEqual({ skipped: false, how: 'played' })
      expect(s.service.current.value).toBeNull()
      expect(s.holds()).toEqual([])
    })

  it('several asked for at once play one after another', async () => {
    const s = stage()
    const all = Promise.all([s.service.play('test:task', never), s.service.play('test:pause'), s.service.play('test:pause')])
    await s.settle()
    expect(s.log).toEqual(['start test:task'])
    s.service.skip()
    await s.settle()
    await s.frame(2)
    await s.frame(2)
    expect(await all).toEqual([
      { skipped: true, how: 'skipped' },
      { skipped: false, how: 'played' },
      { skipped: false, how: 'played' },
    ])
    expect(s.log).toEqual(['start test:task', 'end test:task skipped', 'start test:pause', 'end test:pause', 'start test:pause', 'end test:pause'])
    expect(s.holds()).toEqual([])
  })

  it('without a word about it waits for the end of the one playing: nobody is cut short', async () => {
    const s = stage()
    const one = s.service.play('test:line')
    await s.settle()
    const two = s.service.play('test:pause')
    await s.settle()
    expect(s.log).toEqual(['start test:line'])
    s.keys.get('player:use')!()
    await s.settle()
    s.keys.get('player:use')!()
    await s.settle()
    expect(await one).toEqual({ skipped: false, how: 'played' })
    expect(s.log).toEqual(['start test:line', 'end test:line', 'start test:pause'])
    await s.frame(2)
    expect(await two).toEqual({ skipped: false, how: 'played' })
    expect(s.holds()).toEqual([])
  })

  it('by an action of its own, which waits for the other to end, comes after it', async () => {
    for (const late of [false, true]) {
      const s = stage()
      const after = vi.fn()
      const act = async () => {
        if (late) await Promise.resolve()
        await s.service.play('test:pause')
        after()
      }
      void s.service.play('test:run', { actions: { act } })
      await s.settle()
      await s.frame(2)
      expect(s.log).toEqual(['start test:run', 'end test:run', 'start test:pause'])
      expect(after).not.toHaveBeenCalled()
      await s.frame(2)
      expect(after).toHaveBeenCalledTimes(1)
      expect(s.holds()).toEqual([])
    }
  })

  it('does not begin when the plugin is gone, or the player, by the time the first has ended', async () => {
    const s = stage()
    void s.service.play('test:task', never)
    await s.settle()
    const then = vi.fn()
    void s.service.play('test:pause').then(then)
    s.dispose()
    await s.settle()
    expect(then).not.toHaveBeenCalled() // (whoever waits must not go on on the next island)
    expect(s.log).toEqual(['start test:task', 'end test:task skipped'])

    const p = stage()
    void p.service.play('test:task', never)
    await p.settle()
    const other = p.service.play('test:pause', { interrupt: true })
    p.g.entities.clear()
    expect(await other).toEqual({ skipped: true, how: 'failed' })
    expect(p.holds()).toEqual([])
  })

  it('one who has just spoken walks away: the close-up, which holds them turned to the player, lets go of them first', async () => {
    const s = stage()
    const cut = { begin: vi.fn(), end: vi.fn() }
    s.g.services['cutscene:talk'] = cut
    s.g.registry('scenes:scripts').register(
      {
        id: 'test:leave',
        cast: CAST,
        steps: [
          { say: 'who', text: 'Пойду' },
          { walk: 'who', to: 'there' },
        ],
      } as never,
      'test',
    )
    const who = { transform: { x: 5, y: 0, z: 5, rotY: 3 } } as Entity
    s.g.entities.add(who as never)
    const done = s.service.play('test:leave', { actors: { who }, spots: { there: { x: 8, z: 5 } } })
    await s.settle()
    expect(cut.begin).toHaveBeenCalledWith(who)
    expect(cut.end).not.toHaveBeenCalled()
    s.keys.get('player:use')!()
    await s.settle()
    expect(cut.end).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 600 && s.service.current.value; i++) await s.frame(1 / 60)
    expect(await done).toEqual({ skipped: false, how: 'played' })
    expect(who.transform!.x).toBeCloseTo(8)
    // (nobody is left hanging before the top of the last step)
    expect(who.transform!.y).toBe(1)
  })
})

describe('a scene with something long going on in it', () => {
  it('is over as soon as it is skipped, and what comes after it is not done', async () => {
    const s = stage()
    const after = vi.fn()
    s.g.registry('scenes:scripts').register({ id: 'test:boat', cast: CAST, steps: [{ run: 'boat' }, { run: 'after' }] } as never, 'test')
    // a boat that never comes
    const done = s.service.play('test:boat', { actions: { boat: () => new Promise<void>(() => {}), after } })
    await s.settle()
    s.service.skip()
    await s.settle()
    expect(s.service.current.value).toBeNull()
    expect(await done).toEqual({ skipped: true, how: 'skipped' })
    expect(after).not.toHaveBeenCalled()
    expect(s.holds()).toEqual([])
  })

  it('that went wrong is told from one that was played', async () => {
    const s = stage()
    const done = s.service.play('test:run', { actions: { act: () => Promise.reject(new Error('no boat')) } })
    await s.settle()
    expect(await done).toEqual({ skipped: false, how: 'failed' })
    expect(await s.service.play('test:nothing')).toEqual({ skipped: true, how: 'failed' })
    expect(s.holds()).toEqual([])
  })
})

it('a line said over the wide picture: no close-up, and the one that was on is over', async () => {
  const s = stage()
  const cut = { begin: vi.fn(), end: vi.fn() }
  s.g.services['cutscene:talk'] = cut
  s.g.registry('scenes:scripts').register(
    {
      id: 'test:wide',
      cast: CAST,
      steps: [
        { say: 'who', text: 'Все здесь', wide: true },
        { say: 'who', text: 'А ты?' },
        { say: 'who', text: 'Смотрите!', wide: true },
      ],
    } as never,
    'test',
  )
  const who = { transform: { x: 5, y: 0, z: 5, rotY: 3 } } as Entity
  s.g.entities.add(who as never)
  const done = s.service.play('test:wide', { actors: { who } })
  const next = async () => {
    s.keys.get('player:use')!()
    await s.settle()
  }
  await s.settle()
  expect(cut.begin).not.toHaveBeenCalled()
  await next()
  expect(cut.begin).toHaveBeenCalledTimes(1)
  expect(cut.end).not.toHaveBeenCalled()
  await next()
  expect(cut.begin).toHaveBeenCalledTimes(1)
  expect(cut.end).toHaveBeenCalledTimes(1)
  await next()
  expect(await done).toEqual({ skipped: false, how: 'played' })
})

it('after a wide line the player answers whom they talked with, and the camera goes back to what is told of', async () => {
  const s = stage()
  const cut = { begin: vi.fn(), end: vi.fn(), show: vi.fn(), away: false }
  s.g.services['cutscene:talk'] = cut
  s.g.registry('scenes:scripts').register(
    {
      id: 'test:answer',
      cast: { ...CAST, other: CAST.who },
      steps: [
        { say: 'other', text: 'Раз' },
        { say: 'who', text: 'Все сюда', wide: true },
        { say: 'player', text: 'Два' },
      ],
    } as never,
    'test',
  )
  const at = (x: number) => ({ transform: { x, y: 0, z: 5, rotY: 0 } }) as Entity
  const [who, other] = [at(5), at(6)]
  for (const e of [who, other]) s.g.entities.add(e as never)
  const place = { x: 1, y: 0, z: 1, reach: 2, height: 5 }
  const done = s.service.tell({ topic: 'test', teller: 'who', script: 'test:answer', facts: { place }, stage: () => ({ actors: { who, other } }) })
  const next = async () => {
    s.keys.get('player:use')!()
    await s.settle()
  }
  s.tell()
  await s.settle()
  expect(cut.show.mock.calls).toEqual([[place]])
  await next()
  expect(cut.end).toHaveBeenCalledTimes(1)
  expect(cut.show.mock.calls).toEqual([[place]])
  await next()
  expect(cut.begin.mock.calls).toEqual([[other], [other]])
  expect(cut.show.mock.calls).toEqual([[place], [place]])
  await next()
  await s.frame(1) // (the camera is back)
  expect(await done).toEqual({ skipped: false, how: 'played' })
})
