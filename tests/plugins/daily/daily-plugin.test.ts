/**
 * The morning as a plugin: the day's card opens once a new date is played (after loading, after midnight),
 * not again for a day already told (the day is saved), and not on an island's first day.
 */
import { describe, expect, it } from 'vitest'
import daily from '../../../src/plugins/daily'
import { fakeControl, fakeGame } from '../../helpers/fakeApi'

type Saver = { version: number; save(): unknown; load(d: unknown): void }
type System = { id: string; run(ctx: { dt: number; time: number }): void }

function withDaily() {
  const g = fakeGame()
  const savers: Saver[] = []
  const systems: System[] = []
  const opened: string[] = []
  const save = { hasData: false, register: (s: Saver) => void savers.push(s) }
  Object.assign(g.api, {
    testing: false,
    save,
    systems: { add: (s: System) => void systems.push(s) },
    commands: { register: () => {} },
    control: fakeControl(),
    ui: { modalOpen: { value: false }, window: () => {}, open: (id: string) => void opened.push(id) },
  })
  g.load(daily)
  /** A few seconds of play go by. */
  const play = () => systems.find((s) => s.id === 'open')!.run({ dt: 5, time: 0 })
  const start = () => g.events.emit('session:started', { loaded: save.hasData, slot: 'test' } as never)
  return { ...g, savers, save, opened, play, start }
}

describe('daily plugin', () => {
  it('opens the card once for a new date, and not again for a day already told after a reload', () => {
    const g = withDaily()
    g.start()
    g.play()
    expect(g.opened).toEqual(['daily:summary'])
    g.play()
    expect(g.opened).toHaveLength(1)

    // saved, and loaded the same day: nothing new to tell
    const saved = JSON.parse(JSON.stringify(g.savers[0]!.save()))
    const again = withDaily()
    again.save.hasData = true
    again.savers[0]!.load(saved)
    again.start()
    again.play()
    expect(again.opened).toEqual([])

    // midnight comes while playing
    again.day(101)
    again.play()
    expect(again.opened).toEqual(['daily:summary'])
  })

  it('tells nothing on an island’s first day', () => {
    const g = withDaily()
    g.events.emit('session:created', { slot: 'test', intro: false } as never)
    g.start()
    g.play()
    expect(g.opened).toEqual([])
  })
})

describe('the narrator’s eight lines', () => {
  type Line = { icon: string; text: string; today?: boolean }
  /** What the narrator is given to say of a day with these lines (in this order), the greeting and the goodbye aside. */
  const told = (lines: Line[]) => {
    const g = fakeGame()
    const commands: Array<{ name: string; run(args: string[]): unknown }> = []
    let vars: Record<string, string> = {}
    const now = { hour: 9, ms: new Date(2026, 5, 1, 9).getTime(), season: 'summer' }
    Object.assign(g.api, {
      time: { ...g.time, now: () => now },
      save: { hasData: true, register: () => {} },
      systems: { add: () => {} },
      session: { player: 'Аня' },
      commands: { register: (c: (typeof commands)[number]) => void commands.push(c) },
    })
    g.services['scenes:play'] = { play: (_id: string, o: { vars: Record<string, string> }) => void (vars = o.vars) }
    g.registry('scenes:scripts').register({ id: 'daily:morning' } as never, 'test')
    g.load(daily)
    // (registered from the last to the first: the order is theirs)
    lines.map((l, i) => g.registry('daily:sections').register({ id: `t:${lines.length - i}`, order: i, line: () => l } as never, 'test'))
    commands.find((c) => c.name === 'daily')!.run([])
    return Array.from({ length: 8 }, (_, i) => vars[`line${i + 1}`]!)
  }
  const line = (n: number, today = false): Line => ({ icon: 'sunCloud', text: `${n}`, ...(today ? { today } : {}) })

  // (the names of their pictures are for the card: they are not said)
  it('are all the day has, when it has no more', () => {
    expect(told([line(1), line(2, true), line(3)])).toEqual(['1', '2', '3', '', '', '', '', ''])
  })

  it('leave out what is so every day before what is of today only, and keep the order', () => {
    const day = [line(1), line(2), line(3), line(4), line(5), line(6), line(7), line(8), line(9, true), line(10), line(11, true), line(12)]
    expect(told(day)).toEqual([1, 2, 3, 4, 5, 6, 9, 11].map(String))
  })

  it('are the first of today’s, when even those are more', () => {
    const day = Array.from({ length: 12 }, (_, i) => line(i + 1, i > 1))
    expect(told(day)).toEqual([3, 4, 5, 6, 7, 8, 9, 10].map(String))
  })
})
