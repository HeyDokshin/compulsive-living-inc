import { describe, expect, it } from 'vitest'
import { isLight, nearestWalkers, packShown, regionIsFar, turfBladesFor, zoomGrowth } from '../../../src/plugins/meadow/viewMath'

const walker = (x: number, z: number) => ({ transform: { x, z } })

describe('walkers the grass parts around', () => {
  it('keeps the nearest to the focus, nearest first, and zeroes the rest', () => {
    const push = new Float32Array(3 * 4).fill(9)
    const dist = new Float64Array(3)
    nearestWalkers(push, dist, [walker(10, 0), walker(1, 0), walker(5, 0), walker(3, 0), walker(20, 0)], 0, 0, 0.65, 1)
    expect([...push]).toEqual([1, 0, 0.65, 1, 3, 0, 0.65, 1, 5, 0, 0.65, 1].map((v) => Math.fround(v)))
    nearestWalkers(push, dist, [walker(2, 2)], 0, 0, 0.5, 2)
    expect([...push]).toEqual([2, 2, 0.5, 2, 0, 0, 0, 0, 0, 0, 0, 0])
  })

  it('measures from the focus, not the origin', () => {
    const push = new Float32Array(4)
    nearestWalkers(push, new Float64Array(1), [walker(0, 0), walker(9, 9)], 10, 10, 1, 1)
    expect([push[0], push[1]]).toEqual([9, 9])
  })
})

describe('plants the snow has buried', () => {
  it('packs the ones still shown to the front, in order', () => {
    const at = new Float32Array(3 * 16).map((_, i) => Math.floor(i / 16) + 1)
    const tint = new Float32Array(3 * 3).map((_, i) => (Math.floor(i / 3) + 1) * 10)
    const to = new Float32Array(3 * 16)
    const toTint = new Float32Array(3 * 3)
    expect(packShown(to, toTint, at, tint, new Uint8Array([0, 1, 1]))).toBe(2)
    expect([...to.slice(0, 32)]).toEqual([...Array.from({ length: 16 }, () => 2), ...Array.from({ length: 16 }, () => 3)])
    expect([...toTint.slice(0, 6)]).toEqual([20, 20, 20, 30, 30, 30])
    expect(packShown(to, toTint, at, tint, new Uint8Array([0, 0, 0]))).toBe(0)
  })
})

describe('how much grass the quality and the zoom allow', () => {
  it('has no turf at low vegetation, all of it from `full`, a share in between', () => {
    const turf = { blades: 24, from: 0.3, full: 1.25 }
    expect(turfBladesFor(0.1, turf)).toBe(0)
    expect(turfBladesFor(0.3, turf)).toBe(0)
    expect(turfBladesFor(1.25, turf)).toBe(24)
    expect(turfBladesFor(2, turf)).toBe(24)
    expect(turfBladesFor(1.25, turf, 1.5)).toBe(36)
    expect(turfBladesFor(0.775, turf)).toBe(12)
    // `full` at or below `from`: a step
    expect(turfBladesFor(0.5, { blades: 10, from: 0.5, full: 0.5 })).toBe(0)
    expect(turfBladesFor(0.6, { blades: 10, from: 0.5, full: 0.5 })).toBe(10)
  })

  it('sinks the grass into the ground as the camera pulls back', () => {
    expect(zoomGrowth(6, 12, 24)).toBe(0)
    expect(zoomGrowth(18, 12, 24)).toBe(0.5)
    expect(zoomGrowth(40, 12, 24)).toBe(1)
    // no fade set: always full
    expect(zoomGrowth(1, 24, 24)).toBe(1)
  })
})

describe('regionIsFar', () => {
  it('draws the region the camera looks into, and those beside it, in full', () => {
    expect(regionIsFar(8, 8, 0, 0, 16, 16, 6, 1, true)).toBe(false)
    expect(regionIsFar(20, 8, 0, 0, 16, 16, 6, 1, false)).toBe(false)
    expect(regionIsFar(30, 8, 0, 0, 16, 16, 6, 1, false)).toBe(true)
    // by the corner, not by the sides
    expect(regionIsFar(21, 21, 0, 0, 16, 16, 6, 1, false)).toBe(true)
  })

  it('keeps what it showed a little past the line', () => {
    expect(regionIsFar(22.5, 8, 0, 0, 16, 16, 6, 1, false)).toBe(false)
    expect(regionIsFar(22.5, 8, 0, 0, 16, 16, 6, 1, true)).toBe(true)
  })
})

describe('which plants go by larger regions', () => {
  const model = (triangles: number, indexed = true) => ({
    geo: indexed ? { index: { count: triangles * 3 }, attributes: {} } : { index: null, attributes: { position: { count: triangles * 3 } } },
  })
  it('those whose models are all light', () => {
    expect(isLight([model(18), model(35, false)], 120)).toBe(true)
    expect(isLight([model(18), model(750)], 120)).toBe(false)
    expect(isLight([model(120)], 120)).toBe(false)
  })
})
