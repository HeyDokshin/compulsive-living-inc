/** Neighbours' homes begin as tents: nobody is let in, and the island office has a house built in its place. */
import { describe, expect, it } from 'vitest'
import type { Office } from '../../../src/plugins/villagers/office'
import type { InteractionContext } from '../../../src/sdk'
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
