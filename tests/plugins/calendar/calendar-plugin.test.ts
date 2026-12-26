/** The calendar gathers what others know: a broken source keeps nobody's day from it, and it opens where it is asked to. */
import { describe, expect, it } from 'vitest'
import calendar from '../../../src/plugins/calendar'
import { fakeGame, TODAY } from '../../helpers/fakeApi'

function withCalendar() {
  const g = fakeGame()
  const windows: Record<string, { component(): { props: Record<string, never> }; onBack(): boolean }> = {}
  const opened: string[] = []
  Object.assign(g.api, {
    commands: { register: () => {} },
    log: { warn: () => {} },
    onDispose: () => {},
    ui: { window: (w: { id: string }) => void (windows[w.id] = w as never), open: (id: string) => void opened.push(id) },
  })
  globalThis.document ??= { createElement: () => ({ remove: () => {} }), head: { append: () => {} } } as never
  g.load(calendar as never)
  const props = () => windows['calendar:month']!.component().props as unknown as { start: number; collect(from: number, to: number): Array<{ id: string }> }
  return { ...g, windows, opened, props }
}

describe('the calendar', () => {
  it('asks every source in order and leaves out what is of other days', () => {
    const g = withCalendar()
    const sources = g.registry('calendar:events')
    const at = (id: string, from: number, to = from) => ({ id, name: id, icon: 'star', from, to })
    sources.register({ id: 't:late', order: 20, events: () => [at('late', TODAY)] } as never, 'test')
    sources.register({ id: 't:bad', order: 10, events: () => { throw new Error('no') } } as never, 'test') // prettier-ignore
    sources.register({ id: 't:early', order: 5, events: () => [at('long', TODAY - 9, TODAY), at('gone', TODAY - 9), at('far', TODAY + 40)] } as never, 'test')
    expect(
      g
        .props()
        .collect(TODAY - 3, TODAY + 3)
        .map((e) => e.id),
    ).toEqual(['long', 'late'])
  })

  it('opens at the day asked for, once: the next time it is today again', () => {
    const g = withCalendar()
    ;(g.services['calendar:show'] as (day: number) => void)(TODAY + 12)
    expect(g.opened).toEqual(['calendar:month'])
    expect(g.props().start).toBe(TODAY + 12)
    g.events.emit('ui:closed', { id: 'calendar:month' } as never)
    expect(g.props().start).toBe(TODAY)
  })
})
