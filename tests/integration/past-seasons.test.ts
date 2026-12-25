/** Days gone by (yesterday, and those one was away) are judged by the season they were in, not by today's. */
import { afterEach, expect, it, vi } from 'vitest'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { having, clock, headlessIsland, lawnOf, playerOf, service } from '../helpers/headlessIsland'

const DAY = 86_400_000
afterEach(() => void vi.useRealTimers())

/** A bed on the lawn: a pea (a spring crop) one good day from ripe, watered today. */
function pea(g: HeadlessGame) {
  const lawn = lawnOf(g)
  const watered = g.time.now().dayIndex
  g.entities.spawn({ transform: { x: lawn.x + 2.5, y: lawn.y, z: lawn.z + 2.5, rotY: 0 }, crop: { crop: 'farm:pea', stage: 2, days: 0, watered } } as never)
}

it.each([20, 31])(
  'a pea watered on %i May has that spring day counted the next morning',
  async (day) => {
    clock(2026, 4, day)
    const g = await headlessIsland()
    pea(g)
    g.days(1, 3)
    expect(having(g, 'crop')[0]!.crop!.stage).toBe(3)
  },
  60_000,
)

it('of the days one was away, each is judged for crops by its own season', async () => {
  clock(2026, 4, 29)
  const g = await headlessIsland()
  pea(g)
  const asked: string[] = []
  g.hooks.tap('farm:grows', (_good, { day, season }) => {
    asked.push(`${new Date(day * DAY).getUTCDate()} ${season}`)
    return false
  })
  g.time.shift(5 * DAY)
  expect(asked).toEqual(['29 spring', '30 spring', '31 spring', '1 summer', '2 summer'])
}, 60_000)

it('it rained on the same days of spring, asked in spring or in summer', async () => {
  clock(2026, 4, 31)
  const g = await headlessIsland()
  const today = g.time.now().dayIndex
  const rain = () => Array.from({ length: 60 }, (_, i) => service(g, 'weather:forecast').rainedOn(today - 1 - i))
  const inSpring = rain()
  expect(inSpring).toContain(true)
  g.time.shift(DAY)
  expect(g.time.now().season).toBe('summer')
  expect(rain()).toEqual(inSpring)
}, 60_000)

it('grass pulled up in winter does not grow back in the winter nights one was away', async () => {
  clock(2026, 1, 25)
  const g = await headlessIsland()
  const lawn = lawnOf(g)
  g.events.emit('interaction:performed', { id: 'weeds:pull', ctx: { actor: playerOf(g), x: lawn.x, y: lawn.y - 1, z: lawn.z } } as never)
  const growing = () => (g.sessions.saves.snapshot().meadow!.data as { growing: Array<[number, number]> }).growing.map(([, v]) => v)
  expect(growing()).toEqual([0])
  g.time.shift(4 * DAY) // the nights after 25, 26, 27 and 28 February
  expect(g.time.now().season).toBe('spring')
  expect(growing()).toEqual([0])
}, 60_000)
