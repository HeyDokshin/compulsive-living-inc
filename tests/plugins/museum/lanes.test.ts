import { describe, expect, it } from 'vitest'
import type { Box } from '../../../src/plugins/museum/forms'
import { settle } from '../../../src/plugins/museum/lanes'
import { HALL, tenants, touches } from './hall'

describe.each(Object.keys(HALL))('the %s', (tank) => {
  const { box } = HALL[tank]!
  it.each([
    ['all its fish', () => false],
    ['half of them, and the shapes of the rest', (i: number) => i % 2 === 0],
    ['one of them', (i: number) => i !== 3],
  ])('has room for %s: none ever goes through another', (_, missing) => {
    const all = tenants(tank, missing)
    const settled = settle(all, box)
    // (as big as they should be, but for those too long to turn round there)
    expect(settled.reduce((sum, s) => sum + s.share, 0) / all.length).toBeGreaterThan(0.85)
    // (ten minutes, and after an evening of it)
    expect(touches(all, settled, box)).toBe(0)
  })

  it('keeps each near its own cells, and most of them have few companions', () => {
    const all = tenants(tank, () => false)
    const settled = settle(all, box)
    const alongX = box.x1 - box.x0 > box.z1 - box.z0
    const far = all.map(({ wish }, i) => Math.abs(alongX ? settled[i]!.lane.x - wish.x : settled[i]!.lane.z - wish.z))
    expect(far.reduce((a, b) => a + b, 0) / far.length).toBeLessThan((alongX ? box.x1 - box.x0 : box.z1 - box.z0) / 4)
    expect(new Set(settled.map(({ lane }) => `${lane.x},${lane.z},${lane.a}`)).size).toBeGreaterThan(all.length / 4)
  })
})

it('more fish than there is water for are smaller', () => {
  const box: Box = { x0: 0, y0: 0, z0: 0, x1: 3, y1: 0.8, z1: 1.94 }
  const { fish } = HALL.river!
  const settled = settle(
    fish.map(([long, high, wide], i) => ({ size: { long, high, wide }, still: false, wish: { x: 1.5, z: 1, roam: 2, level: 0.5, pace: 0.3, phase: i } })),
    box,
  )
  expect(settled).toHaveLength(fish.length)
  for (const { share } of settled) expect(share).toBeLessThan(0.9)
})
