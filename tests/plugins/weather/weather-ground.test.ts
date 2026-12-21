import { describe, expect, it } from 'vitest'
import { groundAfter, type Ground, type GroundRules, type HourSky } from '../../../src/plugins/weather/ground'
import { puddleAt, puddleField, puddleSky } from '../../../src/engine/render/puddles'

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

describe('puddles', () => {
  const REACH = 0.26
  const share = (wet: number) => {
    let n = 0
    let covered = 0
    for (let x = 0; x < 160; x += 0.5)
      for (let z = 0; z < 160; z += 0.5) {
        n++
        if (puddleAt(x, z, wet, REACH) > 0.5) covered++
      }
    return covered / n
  }
  it('stand in hollows after rain, more of them the wetter it is, and never drown the island', () => {
    expect(share(0)).toBe(0)
    expect(share(0.4)).toBeLessThan(share(1))
    expect(share(1)).toBeGreaterThan(0.03)
    expect(share(1)).toBeLessThan(0.25)
  })
  it('lie in the deepest hollows first', () => {
    for (let x = 0; x < 60; x += 0.7)
      for (let z = 0; z < 60; z += 0.7) {
        expect(puddleField(x, z)).toBeGreaterThanOrEqual(0)
        expect(puddleAt(x, z, 1, REACH)).toBeGreaterThanOrEqual(puddleAt(x, z, 0.5, REACH))
      }
  })
})

describe('ground that soaks', () => {
  it('keeps fewer puddles the more it drinks, and none when it drinks all', () => {
    const pooled = (soaks: number) => {
      let n = 0
      for (let x = 0; x < 60; x++) for (let z = 0; z < 60; z++) n += puddleAt(x * 0.5, z * 0.5, 1, 0.4, soaks)
      return n
    }
    expect(pooled(0.14)).toBeGreaterThan(0)
    expect(pooled(0.14)).toBeLessThan(pooled(0))
    expect(pooled(1)).toBe(0)
  })
})

describe('the sky a puddle mirrors', () => {
  const bg = [0.5, 0.6, 0.85] as const
  const at = (gloom: number, dim = 0.8) => {
    const out: [number, number, number] = [0, 0, 0]
    puddleSky(bg, gloom, dim, out)
    return out
  }
  it('is the sky, a little greyer, on a bright day', () => {
    expect(at(0)[0]).toBeCloseTo(0.575)
    expect(at(0)[1]).toBeCloseTo(0.625)
    expect(at(0)[2]).toBeCloseTo(0.75)
  })
  it('is darker the gloomier the day, and never black', () => {
    for (let c = 0; c < 3; c++) {
      expect(at(0.72)[c]).toBeLessThan(at(0.3)[c]!)
      expect(at(0.3)[c]).toBeLessThan(at(0)[c]!)
      expect(at(1)[c]).toBeGreaterThan(0)
    }
  })
  it('stays as it was where it is not to be dimmed', () => {
    expect(at(0.72, 0)).toEqual(at(0))
  })
  it('writes into what it is given', () => {
    const out: [number, number, number] = [0, 0, 0]
    expect(puddleSky(bg, 0.5, 0.8, out)).toBeUndefined()
    expect(out[0]).toBeGreaterThan(0)
  })
})
