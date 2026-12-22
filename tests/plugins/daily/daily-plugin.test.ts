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
