import { describe, expect, it } from 'vitest'
import { groundAfter, type Ground, type GroundRules, type HourSky } from '../../../src/plugins/weather/ground'

const rules: GroundRules = {
  soak: 0.9,
  dry: 0.2,
  dryInSun: 0.3,
  pile: 0.3,
  melt: 0.05,
  meltInRain: 0.3,
  rime: 1.5,
  thaw: 0.6,
  slush: 0.1,
  slushInMild: 0.05,
  freeze: 0.05,
  dryOpen: 2.5,
  dryShade: 0.3,
}
const sky = (over: Partial<HourSky> = {}): HourSky => ({ rain: 0, snow: 0, frost: 0, sun: 0, ...over })
const after = (hours: HourSky[], part = 1): Ground => groundAfter(hours, part, rules, { wet: 9, snow: 9, frost: 9, thawed: 9, wetOpen: 9, wetShade: 9 })
const times = (n: number, s: HourSky) => Array.from({ length: n }, () => s)

describe('the ground after the weather', () => {
  it('is dry and bare without any, whatever was there before', () => {
    expect(after([])).toEqual({ wet: 0, snow: 0, frost: 0, thawed: 0, wetOpen: 0, wetShade: 0 })
    expect(after(times(5, sky({ sun: 1 })))).toEqual({ wet: 0, snow: 0, frost: 0, thawed: 0, wetOpen: 0, wetShade: 0 })
  })
  it('gets wet bit by bit within the hour and dries after, sooner in the sun', () => {
    const half = after([sky({ rain: 1 })], 0.5).wet
    expect(half).toBeCloseTo(0.45)
    expect(after([sky({ rain: 1 })]).wet).toBeGreaterThan(half)
    const rained = times(3, sky({ rain: 1 }))
    expect(after(rained).wet).toBe(1)
    expect(after([...rained, sky()]).wet).toBeGreaterThan(after([...rained, sky({ sun: 1 })]).wet)
    expect(after([...rained, ...times(5, sky())]).wet).toBeCloseTo(0)
  })
  it('sand dries first and sheltered ground last', () => {
    const rained = times(3, sky({ rain: 1 }))
    const g = after([...rained, ...times(2, sky())])
    expect(g.wetOpen).toBeLessThan(g.wet)
    expect(g.wetShade).toBeGreaterThan(g.wet)
    // five dry hours: the open and the ordinary ground are dry, the shelter is still damp
    const later = after([...rained, ...times(5, sky())])
    expect(later.wetOpen).toBe(0)
    expect(later.wet).toBeCloseTo(0)
    expect(later.wetShade).toBeGreaterThan(0.5)
  })
  it('all three soak alike and never leave 0…1 or their order', () => {
    expect(after(times(3, sky({ rain: 1 })))).toMatchObject({ wet: 1, wetOpen: 1, wetShade: 1 })
    const g = after([...times(3, sky({ rain: 1.7 })), ...times(20, sky({ rain: 0.4 }))])
    expect(g.wetOpen).toBeCloseTo(0.4)
    expect(g.wetShade).toBeCloseTo(0.4)
    expect(after([])).toMatchObject({ wetOpen: 0, wetShade: 0 })
  })
  it('a drizzle never floods, and lets what a downpour left dry down to its own', () => {
    expect(after(times(20, sky({ rain: 0.4 }))).wet).toBeCloseTo(0.4)
    expect(after([...times(3, sky({ rain: 1.7 })), ...times(20, sky({ rain: 0.4 }))]).wet).toBeCloseTo(0.4)
  })
  it('snow piles up by how hard it falls, stays for hours and melts faster in rain', () => {
    expect(after([sky({ snow: 0.45 })]).snow).toBeLessThan(after([sky({ snow: 1.8 })]).snow)
    const snowed = times(4, sky({ snow: 1 }))
    expect(after(snowed).snow).toBe(1)
    expect(after([...snowed, ...times(6, sky())]).snow).toBeCloseTo(0.7)
    expect(after([...snowed, ...times(2, sky({ rain: 1 }))]).snow).toBeCloseTo(0.3)
  })
  it('rain and mild air thaw the lasting snow, frost and new snow set it again', () => {
    const rained = times(6, sky({ rain: 1 }))
    expect(after(rained).thawed).toBeCloseTo(0.6)
    expect(after(times(4, sky({ mild: 1 }))).thawed).toBeCloseTo(0.2)
    expect(after([...rained, ...times(4, sky())]).thawed).toBeCloseTo(0.4)
    expect(after([...rained, ...times(2, sky({ snow: 1 }))]).thawed).toBe(0)
  })
  it('rime comes and goes with the morning', () => {
    expect(after([sky({ frost: 1 })]).frost).toBe(1)
    expect(after([sky({ frost: 1 }), sky(), sky()]).frost).toBe(0)
  })
  it('goes on without a jump as one hour becomes the next', () => {
    const hours = [sky({ rain: 1 }), sky({ snow: 1 }), sky({ frost: 1 })]
    for (let n = 1; n < hours.length; n++) {
      const end = after(hours.slice(0, n), 1)
      const start = after(hours.slice(0, n + 1), 0)
      expect(start).toEqual(end)
    }
  })
})
