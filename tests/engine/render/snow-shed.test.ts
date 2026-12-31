import { describe, expect, it } from 'vitest'
import { bareSpots, createSnowShed, shedSnow, SNOW_SHED_SPOTS } from '../../../src/engine/render/snowShed'

describe('shedSnow', () => {
  it('bares a place once: a second shake brings nothing down until the snow gathers again', () => {
    const spots = createSnowShed()
    expect(shedSnow(spots, 10, 20, 2, 100, 60)).toBe(true)
    expect([...spots.slice(0, 4)]).toEqual([10, 20, 2, 100])
    expect(shedSnow(spots, 10.3, 20, 2, 110, 60)).toBe(false)
    // gathering again (past the bare share of the time), and lying again
    expect(shedSnow(spots, 10, 20, 2, 150, 60)).toBe(true)
    expect(shedSnow(spots, 10, 20, 2, 300, 60)).toBe(true)
  })

  it('keeps other places bare, and gives up the oldest when there are too many', () => {
    const spots = createSnowShed()
    for (let i = 0; i < SNOW_SHED_SPOTS; i++) expect(shedSnow(spots, i * 10, 0, 1, i, 1000)).toBe(true)
    expect(shedSnow(spots, 500, 0, 1, 50, 1000)).toBe(true)
    // the first one's place was taken; the second is still bare
    expect(spots[0]).toBe(500)
    expect(shedSnow(spots, 10, 0, 1, 51, 1000)).toBe(false)
  })

  it('has none in use behind one never used: the shader stops there', () => {
    const spots = createSnowShed()
    for (let i = 0; i < 40; i++) {
      shedSnow(spots, i * 7, (i * 13) % 50, 1, i * 3, 10 + ((i * 5) % 17))
      const used = Array.from({ length: SNOW_SHED_SPOTS }, (_, n) => spots[n * 4 + 2]! > 0)
      expect(used.lastIndexOf(true)).toBe(used.filter(Boolean).length - 1)
    }
  })

  it('takes none that reaches nowhere: it would hide those behind it from the shader', () => {
    const spots = createSnowShed()
    shedSnow(spots, 0, 0, 0.6, 0, 240)
    shedSnow(spots, 20, 0, 0.6, 200, 240)
    expect(shedSnow(spots, 40, 0, 0, 250, 240)).toBe(false)
    expect(spots[2]).toBeCloseTo(0.6)
  })

  it('takes a spot the snow has come back to before one that is still bare', () => {
    const spots = createSnowShed()
    shedSnow(spots, 0, 0, 1, 0, 10)
    for (let i = 1; i < SNOW_SHED_SPOTS; i++) shedSnow(spots, i * 10, 0, 1, 100 + i, 1000)
    shedSnow(spots, 500, 0, 1, 200, 1000)
    expect(spots[0]).toBe(500)
    expect(spots[4]).toBe(10)
  })
})

describe('bareSpots', () => {
  it('lists what is still bare, and comes back the same on another clock', () => {
    const spots = createSnowShed()
    shedSnow(spots, 50, 60, 0.3, 20, 600) // the snow lies on this one again by the time of the save
    shedSnow(spots, 10.123, 20, 0.8, 100, 600)
    shedSnow(spots, 30, 40, 0.3, 130, 600)
    const saved = bareSpots(spots, 140, 60)
    expect(saved).toEqual([
      [10.12, 20, 0.8, 40],
      [30, 40, 0.3, 10],
    ])
    // a new session: the clock starts from nothing
    const again = createSnowShed()
    for (const [x, z, r, ago] of saved) shedSnow(again, x, z, r, 5, 60, ago)
    expect(bareSpots(again, 5, 60)).toEqual(saved)
    expect(bareSpots(again, 30, 60)).toEqual([[30, 40, 0.3, 35]])
  })
})
