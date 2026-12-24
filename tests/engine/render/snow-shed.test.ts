import { describe, expect, it } from 'vitest'
import { createSnowShed, shedSnow, SNOW_SHED_SPOTS } from '../../../src/engine/render/snowShed'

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

  it('takes a spot the snow has come back to before one that is still bare', () => {
    const spots = createSnowShed()
    shedSnow(spots, 0, 0, 1, 0, 10)
    for (let i = 1; i < SNOW_SHED_SPOTS; i++) shedSnow(spots, i * 10, 0, 1, 100 + i, 1000)
    shedSnow(spots, 500, 0, 1, 200, 1000)
    expect(spots[0]).toBe(500)
    expect(spots[4]).toBe(10)
  })
})
