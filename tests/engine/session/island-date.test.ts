/** The island's date in the settings: typed a digit at a time, it is taken when the typing is done. */
import { beforeEach, expect, it, vi } from 'vitest'
import type { Game } from '../../../src/engine/Game'
import { IslandDate } from '../../../src/engine/session/SettingsTab'
import { mount, walk } from '../../helpers/component'

const DAY = new Date(2026, 5, 10, 9, 30)
let now: Date
const setDate = vi.fn((y: number, m: number, d: number) => {
  now = new Date(DAY)
  now.setFullYear(y, m, d)
})
beforeEach(() => {
  now = DAY
  setDate.mockClear()
})

function field() {
  const page = mount(IslandDate, { game: { time: { nowMs: () => now.getTime(), setDate } } as unknown as Game })
  const input = () => [...walk(page.render())].find((v) => v.type === 'input')!.props as Record<string, unknown> as { value: string; min: string; max: string }
  /** What the browser has in the field after a key or a pick, and says it is within `min` and `max`. */
  const target = (value: string) => ({ value, validity: { valid: value === '' || (value >= input().min && value <= input().max && value.length === 10) } })
  const tell = (what: string, value: string, more: object = {}) => {
    ;((input() as Record<string, unknown>)[what] as undefined | ((e: object) => void))?.({ target: target(value), currentTarget: target(value), ...more })
  }
  return {
    input,
    type: (value: string) => (tell('onInput', value), tell('onChange', value)),
    leave: (value: string) => tell('onBlur', value),
    enter: (value: string) => tell('onKeyDown', value, { key: 'Enter' }),
  }
}

it('nothing happens to the island while the year is typed; leaving the field takes the date', () => {
  const f = field()
  for (const year of ['0002', '0020', '0202', '2027']) f.type(`${year}-06-10`)
  expect(setDate).not.toHaveBeenCalled()
  expect(f.input().value).toBe('2027-06-10')
  f.leave('2027-06-10')
  expect(setDate.mock.calls).toEqual([[2027, 5, 10]])
  f.leave('2027-06-10') // the date it is already: the day does not begin again
  expect(setDate).toHaveBeenCalledOnce()
})

it('Enter takes it too, once', () => {
  const f = field()
  f.type('2026-06-01')
  f.type('2026-06-15')
  f.enter('2026-06-15')
  f.leave('2026-06-15')
  expect(setDate.mock.calls).toEqual([[2026, 5, 15]])
})

it('a date left half typed, or out of what there is, gives way to the island’s own', () => {
  for (const typed of ['', '0002-06-10', '12027-06-10']) {
    const f = field()
    f.type(typed)
    f.leave(typed)
    expect(setDate).not.toHaveBeenCalled()
    expect(f.input().value).toBe('2026-06-10')
  }
})

it('a field only passed over does not move the island, however old the date it shows', () => {
  now = new Date(2026, 5, 10, 23, 59)
  const f = field()
  expect(f.input().value).toBe('2026-06-10')
  now = new Date(2026, 5, 11, 0, 1) // midnight, with the settings open
  f.leave('2026-06-10')
  expect(setDate).not.toHaveBeenCalled()
  expect(f.input().value).toBe('2026-06-11')
  // …nor once a date was taken from it
  f.type('2026-06-15')
  f.enter('2026-06-15')
  now = new Date(2026, 5, 16, 0, 1)
  f.leave('2026-06-15')
  expect(setDate.mock.calls).toEqual([[2026, 5, 15]])
})
