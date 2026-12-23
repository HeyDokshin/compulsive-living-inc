/** Neighbours' homes begin as tents: nobody is let in, and the island office has a house built in its place. */
import { describe, expect, it } from 'vitest'
import type { Office } from '../../../src/plugins/villagers/office'
import type { InteractionContext } from '../../../src/sdk'
import { knockAnswer } from '../../../src/plugins/villagers/knock'
import { island } from '../../helpers/storyIsland'

function camp() {
  const i = island()
  i.start()
  const office = () => i.services['villagers:office'] as Office
  const residents = () => i.bond().ids()
  const home = (id: string) => [...i.entities].find((e) => e.villagerHome?.id === id)!
  const saved = () => i.savers.villagers!.save() as { residents: Record<string, { tent?: boolean }> }
  return { i, office, residents, home, saved }
}

describe('a neighbour’s tent', () => {
  it('whoever comes to the island pitches a tent first', () => {
    const { office, residents, home, saved } = camp()
    expect(residents().length).toBeGreaterThan(0)
    for (const id of residents()) {
      expect(office().inTent(id), id).toBe(true)
      expect(saved().residents[id]!.tent, id).toBe(true)
      expect(home(id).model!.ref, id).toBe('villagers:tent')
    }
  })

  it('a house is built in its place, once, on the same plot', () => {
    const { office, residents, home } = camp()
    const who = residents()[0]!
    const at = { ...home(who).transform! }
    expect(office().build(who)).toBe(true)
    expect(office().inTent(who)).toBe(false)
    expect(home(who).model!.ref).toMatch(/^villagers:house_/)
    expect(home(who).transform).toEqual(at)
    expect(office().build(who)).toBe(false)
    expect(office().build('villagers:nobody')).toBe(false)
  })

  it('one whose house was built comes back to a house, the others to a tent', () => {
    const { i, office, residents } = camp()
    const [a, b] = residents() as [string, string]
    office().build(a)
    let day = i.time.dayIndex
    for (const id of [a, b]) office().askToLeave(id)
    i.day(++day)
    expect(residents()).not.toContain(a)
    const invite = (id: string) => (i.services['villagers:bond'] as { invite(id: string): boolean }).invite(id)
    expect([invite(a), invite(b)]).toEqual([true, true])
    expect([office().inTent(a), office().inTent(b)]).toEqual([false, true])
  })

  it('stays a tent, or a house, after a load', () => {
    const { i, office, residents, home } = camp()
    const [a, b] = residents() as [string, string]
    office().build(a)
    i.reload()
    expect([office().inTent(a), office().inTent(b)]).toEqual([false, true])
    expect(home(a).model!.ref).toMatch(/^villagers:house_/)
    expect(home(b).model!.ref).toBe('villagers:tent')
  })

  it('there is no going into a tent: a knock only says so', () => {
    const { i, office, residents, home } = camp()
    const who = residents()[0]!
    const entered: string[] = []
    i.events.on('interior:changed' as never, () => void entered.push('in'))
    const said: string[] = []
    ;(i.api.ui as { toast(text: string): void }).toast = (text) => void said.push(text)
    const knock = () => i.act('villagers:knock', { actor: i.player, target: home(who) } as Partial<InteractionContext>)
    knock()
    expect(said).toHaveLength(1)
    expect(entered).toEqual([])
    office().build(who)
    said.length = 0
    knock()
    expect(said.join()).not.toContain('палатк')
  })
})

describe('a knock at a neighbour’s door', () => {
  const k = { tent: false, home: true, asleep: false, mayWake: false }
  it('lets one in when they are in, but not into a tent', () => {
    expect(knockAnswer(k)).toBe('enter')
    expect(knockAnswer({ ...k, tent: true })).toBe('tent')
  })
  it('wakes one with something on their mind, in a tent as well', () => {
    expect(knockAnswer({ ...k, home: false, asleep: true, mayWake: true })).toBe('wake')
    expect(knockAnswer({ ...k, tent: true, home: false, asleep: true, mayWake: true })).toBe('wake')
  })
  it('says who sleeps and who is out, whatever they live in', () => {
    expect(knockAnswer({ ...k, tent: true, home: false, asleep: true })).toBe('asleep')
    expect(knockAnswer({ ...k, tent: true, home: false })).toBe('away')
  })
})
