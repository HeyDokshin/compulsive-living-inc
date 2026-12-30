/** What a change of date, or a night spent in a neighbour's home, must leave as it was. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { Paint } from '../../src/plugins/meadow/paint'
import { clock, goInto, having, headlessIsland, reload, savedOf, service } from '../helpers/headlessIsland'

const DAY = 86_400_000
interface Residents {
  residents: Record<string, { leaving: number }>
  nextArrival: number
}
const neighbours = (g: HeadlessGame) => savedOf<Residents>(g, 'villagers')
const furniture = (g: HeadlessGame, room: string) => having(g, 'decor').filter((e) => g.interiors.roomAt(e.transform!.x, e.transform!.z) === room)
afterEach(() => void vi.useRealTimers())

it('the grass of an island whose date was moved has the colours of its season after the page is opened anew', async () => {
  clock(2026, 5, 1)
  const g = await headlessIsland()
  g.time.setDate(2026, 9, 10)
  g.tick(5)
  await g.sessions.save()
  const save = (await g.sessions.storage.read(g.sessions.session.slot))!
  const page = await headlessIsland()
  await page.sessions.storage.write(save)
  const painted = vi.spyOn(Paint.prototype, 'season')
  await page.sessions.load()
  page.tick(50)
  expect(page.time.now().season).toBe('autumn')
  const last = painted.mock.calls.at(-1)?.[0]
  painted.mockRestore()
  expect(last).toBe('autumn')
}, 60_000)

it('a neighbour who left while the player was in their home comes back to a home furnished once', async () => {
  clock(2026, 5, 1)
  const g = await headlessIsland()
  const id = Object.keys(neighbours(g).residents)[0]!
  const room = `villagers:home_${id.split(':')[1]}`
  goInto(g, room)
  service(g, 'villagers:office').askToLeave(id)
  g.time.shift(DAY)
  expect(neighbours(g).residents[id]).toBeUndefined()
  await reload(g) // (saved and opened again where one was)
  goInto(g, null)
  expect(service(g, 'villagers:bond').invite(id)).toBe(true)
  goInto(g, room)
  const pieces = furniture(g, room).map((e) => e.decor!.piece)
  expect(pieces.filter((p) => p === 'decor:bed')).toHaveLength(1)
}, 60_000)

describe('the date set a year ahead for a look and back again', () => {
  const travelled = async () => {
    clock(2026, 5, 1)
    const g = await headlessIsland()
    g.days(3, 5)
    g.time.setDate(2027, 5, 4)
    g.tick(5)
    g.time.setDate(2026, 5, 4)
    g.tick(5)
    return g
  }
  it('new neighbours still come to an island that has room', async () => {
    const g = await travelled()
    for (const id of Object.keys(neighbours(g).residents).slice(0, 6)) service(g, 'villagers:office').askToLeave(id)
    g.days(1, 5)
    const left = Object.keys(neighbours(g).residents).length
    g.days(60, 2)
    expect(Object.keys(neighbours(g).residents).length).toBeGreaterThan(left)
  }, 120_000)
  it('nobody is about to leave for a year', async () => {
    const g = await travelled()
    const today = g.time.now().dayIndex
    const until = Object.values(neighbours(g).residents).map((r) => r.leaving - today)
    expect(Math.max(...until)).toBeLessThan(30)
  }, 60_000)
})
