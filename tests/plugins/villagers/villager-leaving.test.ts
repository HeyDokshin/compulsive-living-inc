/** A neighbour who thinks of moving away says so first: the player may always ask them to stay, also after days away. */
import { describe, expect, it } from 'vitest'
import type { Office } from '../../../src/plugins/villagers/office'
import { island } from '../../helpers/storyIsland'

/** An island where two weeks have passed and nobody has thought of leaving; from then on somebody does as soon as they may. */
function grown() {
  const i = island()
  i.start()
  i.roll(0.99)
  for (let d = 0; d < 14; d++) i.day(i.time.dayIndex + 1)
  i.roll(0)
  const office = i.services['villagers:office'] as Office
  const leaving = () =>
    i
      .bond()
      .ids()
      .filter((id) => office.leaving(id) >= 0)
  expect(leaving()).toEqual([])
  /** The island is opened after so many days: each is lived through, by the clock of the last. */
  const away = (days: number) => {
    const from = i.time.dayIndex
    i.time.dayIndex = from + days
    for (let d = 1; d <= days; d++) i.events.emit('time:day', { dayIndex: from + d, catchUp: d < days, back: false } as never)
  }
  return { i, office, leaving, away }
}

describe('a neighbour who thought of leaving while the player was away', () => {
  it('is still here when they come back, and leaves only after the usual notice', () => {
    const { i, office, leaving, away } = grown()
    const before = i.bond().ids()
    away(10)
    expect(before.filter((id) => !i.bond().ids().includes(id))).toEqual([])
    const [who] = leaving()
    expect(who).toBeTruthy()
    expect(office.leaving(who!)).toBe(i.time.dayIndex + 2)
    i.day(i.time.dayIndex + 1)
    expect(i.bond().ids()).toContain(who)
    i.day(i.time.dayIndex + 1)
    expect(i.bond().ids()).not.toContain(who)
  })

  it('may be asked to stay', () => {
    const { i, office, leaving, away } = grown()
    away(10)
    const [who] = leaving()
    expect(office.keep(who!)).toBe(true)
    i.roll(0.99)
    for (let d = 0; d < 5; d++) i.day(i.time.dayIndex + 1)
    expect(i.bond().ids()).toContain(who)
  })
})
