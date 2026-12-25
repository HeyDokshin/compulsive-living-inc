/** What the island office may ask of the neighbours: to move away, to stay after all, to have a home moved. */
import { describe, expect, it } from 'vitest'
import type { Office } from '../../../src/plugins/villagers/office'
import type { Entity } from '../../../src/sdk'
import { island } from '../../helpers/storyIsland'

function settled() {
  const i = island()
  i.start()
  const office = () => i.services['villagers:office'] as Office
  const residents = () => i.bond().ids()
  const home = (id: string) => [...i.entities].find((e) => e.villagerHome?.id === id)!
  const body = (id: string) => [...i.entities].find((e) => e.villager?.id === id)!
  let day = i.time.dayIndex
  const morning = () => i.day(++day)
  return { i, office, residents, home, body, morning, today: () => day }
}

describe('asking a neighbour to move away', () => {
  it('they leave the next morning, and the friendship waits for them', () => {
    const { i, office, residents, morning, today } = settled()
    const who = residents()[0]!
    i.bond().respond(who, 'good')
    const pointsOf = () => (i.savers.villagers!.save() as { residents: Record<string, { points: number }> }).residents[who]!.points
    const points = pointsOf()
    expect(points).toBeGreaterThan(0)
    expect(office().askToLeave(who)).toBe(true)
    expect(office().leaving(who)).toBe(today() + 1)
    expect(residents()).toContain(who)
    morning()
    expect(residents()).not.toContain(who)
    expect((i.services['villagers:bond'] as { invite(id: string): boolean }).invite(who)).toBe(true)
    expect(pointsOf()).toBe(points)
  })

  it('the place stays free for a few days: time to ask a tourist to stay', () => {
    const { office, residents, morning } = settled()
    for (let d = 0; d < 9; d++) morning()
    const who = residents()[0]!
    office().askToLeave(who)
    morning()
    expect(residents()).not.toContain(who)
    const known = new Set([...residents(), who])
    const newcomers = () => residents().filter((id) => !known.has(id))
    morning()
    morning()
    morning()
    expect(newcomers()).toEqual([])
    for (let d = 0; d < 6; d++) morning()
    expect(newcomers().length).toBeGreaterThan(0)
  })

  it('until the morning they may be told to stay after all', () => {
    const { office, residents, morning } = settled()
    const who = residents()[0]!
    office().askToLeave(who)
    expect(office().keep(who)).toBe(true)
    expect(office().leaving(who)).toBe(-1)
    morning()
    expect(residents()).toContain(who)
    expect(office().keep(who)).toBe(false)
  })

  it('one whose story is not told yet may be asked as well', () => {
    const { i, office, residents, morning } = settled()
    const who = residents().find((id) => !i.hooks.run('villagers:mayLeave', true, { id }))!
    expect(who).toBeTruthy()
    expect(office().askToLeave(who)).toBe(true)
    morning()
    expect(residents()).not.toContain(who)
  })

  it('nobody who doesn’t live here', () => {
    const { office } = settled()
    expect(office().askToLeave('villagers:nobody')).toBe(false)
    expect(office().leaving('villagers:nobody')).toBe(-1)
  })
})

describe('moving a home', () => {
  it('the home stands on the new plot and its neighbour at the door', () => {
    const { office, residents, home, body } = settled()
    const who = residents()[0]!
    expect(office().moveHome(who, 70, 20)).toBe(true)
    const h = home(who)
    expect([h.transform!.x, h.transform!.z]).toEqual([72, 22])
    expect(h.blocker).toMatchObject({ w: 4, d: 4 })
    const b = body(who)
    expect(Math.abs(b.transform!.x - h.transform!.x)).toBeLessThan(2.5)
    expect(b.transform!.z).toBeGreaterThan(h.transform!.z)
  })

  it('one that found no room to grow on an older island is as big as the others on its new plot', () => {
    const { office, residents, home } = settled()
    const who = residents()[0]!
    const h = home(who)
    h.blocker = { ...h.blocker!, w: 3, d: 3 }
    expect(office().moveHome(who, 70, 20)).toBe(true)
    expect([h.transform!.x, h.transform!.z]).toEqual([72, 22])
    expect(h.blocker).toMatchObject({ w: 4, d: 4 })
  })

  it('stays where it is when the plot doesn’t fit', () => {
    const { i, office, residents, home } = settled()
    const who = residents()[0]!
    const was = { ...home(who).transform! }
    ;(i.api.placement as { relax: () => null }).relax = () => null
    expect(office().fits(who, 70, 20)).toBe(false)
    expect(office().moveHome(who, 70, 20)).toBe(false)
    expect(home(who).transform).toEqual(was)
    expect(home(who).blocker).toBeTruthy()
  })

  it('a plot the strict rules refuse fits when the eased ones take it, as a new home’s does', () => {
    const { i, office, residents, home } = settled()
    const who = residents()[0]!
    ;(i.api.placement as { fits: () => number | null }).fits = () => null
    expect(office().fits(who, 70, 20)).toBe(true)
    expect(office().moveHome(who, 70, 20)).toBe(true)
    expect([home(who).transform!.x, home(who).transform!.z]).toEqual([72, 22])
  })

  it('not right next to another home, though its own old plot is no hindrance', () => {
    const { office, residents, home } = settled()
    const [who, other] = residents() as [string, string]
    const near: Entity = home(other)
    expect(office().moveHome(who, Math.floor(near.transform!.x), Math.floor(near.transform!.z) + 3)).toBe(false)
    const own = home(who).transform!
    expect(office().moveHome(who, Math.floor(own.x) - 1, Math.floor(own.z) - 2)).toBe(true)
  })
})
