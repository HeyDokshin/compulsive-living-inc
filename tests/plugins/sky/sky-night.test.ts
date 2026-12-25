/** What a night has in store (falling stars, a glowing sea) stays the same the whole night long, past midnight too. */
import { expect, it } from 'vitest'
import { roll } from '../../../src/plugins/sky/events'
import sky from '../../../src/plugins/sky'
import { ISLAND, sunlit, WINTER, type Sun } from '../../helpers/sunlit'

const DAY = 86_400_000
const SEED = 7
const BASE = 100
const GLOW = 7
const STARS = 3

/** The sky at an hour of a day: does the sea glow, and do stars fall? */
function night(day: number, hour: number, sun: Sun) {
  const { g, systems } = sunlit(hour, sun)
  const set: Array<{ seaGlow?: number }> = []
  const midnight = new Date(2026, 5, 1).getTime() + (day - BASE) * DAY
  Object.assign(g.api.time as object, { dayIndex: day, moon: 0, now: () => ({ dayIndex: day, hour, ms: midnight + hour * 3_600_000 }) })
  Object.assign(g.api, { interiors: { current: null, roomAt: () => null, outdoors: true } })
  ;(g.api.render as { weather: unknown }).weather = { set: (c: object) => void set.push({ ...c }), direction: [1, 0] }
  g.load(sky as never)
  systems.sky!({ dt: 0.016 })
  return { sea: set.at(-1)!.seaGlow! > 0, stars: (g.services['sky:observation'] as () => string)() === 'shower' }
}
/** A day whose night has it, before one whose night has not. */
const last = (salt: number, share: number) => {
  let d = BASE
  while (!(roll(SEED, d, salt) < share && roll(SEED, d + 1, salt) >= share)) d++
  return d
}

it('with the sun down at 20: through midnight till the morning', () => {
  const glow = last(GLOW, 0.1)
  for (const [day, hour] of [
    [0, 23.9],
    [1, 0.2],
    [1, 0.8],
    [1, 1.2],
    [1, 3],
  ] as const)
    expect(night(glow + day, hour, ISLAND).sea, `${hour}`).toBe(true)
  expect(night(glow + 1, 23, ISLAND).sea).toBe(false)
  const stars = last(STARS, 0.12)
  for (const [day, hour] of [
    [0, 23.9],
    [1, 0.5],
    [1, 3],
  ] as const)
    expect(night(stars + day, hour, ISLAND).stars, `${hour}`).toBe(true)
  expect(night(stars + 1, 23, ISLAND).stars).toBe(false)
})

it('with a night whose middle is before midnight: the evening’s own to the end of the day', () => {
  // (sunset at 15, sunrise at 7: the hour of light passes midnight at 23:00)
  const early = { sunrise: 7, sunset: 15 }
  const glow = last(GLOW, 0.1)
  expect(night(glow, 23.75, early).sea).toBe(true)
  expect(night(glow + 1, 23.75, early).sea).toBe(false)
  expect(night(glow, 23.75, WINTER).sea).toBe(true)
})
