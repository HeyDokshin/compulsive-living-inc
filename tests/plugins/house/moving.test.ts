import { expect, it } from 'vitest'
import { outward } from '../../../src/plugins/house/moving'
import type { RoomPlan } from '../../../src/plugins/house/room'

const plan = (x0: number, z0: number, w: number, d: number) => ({ x0, z0, w, d }) as RoomPlan
const tent = plan(4, 4, 8, 8)
const hut = plan(3, 2, 10, 12)
const at = (x0: number, z0: number, x1 = x0 + 1, z1 = z0 + 1) => ({ x0, z0, x1, z1 })

it('furniture goes out with the walls it stands by as a room grows', () => {
  expect(outward(tent, hut, at(5, 5, 6, 7))).toEqual({ x: -1, z: -2 }) // a bed in the back left corner
  expect(outward(tent, hut, at(10, 10))).toEqual({ x: 1, z: 2 })
  expect(outward(tent, hut, at(10, 7))).toEqual({ x: 1, z: 0 })
})

it('what stands in the middle, or reaches from wall to wall, stays', () => {
  expect(outward(tent, hut, at(7, 7))).toEqual({ x: 0, z: 0 })
  expect(outward(tent, hut, at(5, 7, 11, 8))).toEqual({ x: 0, z: 0 })
})

it('a wing that only gets longer takes along what stands by its far wall alone', () => {
  const short = plan(12, 4, 6, 8)
  const long = plan(12, 4, 9, 8)
  expect(outward(short, long, at(16, 5))).toEqual({ x: 3, z: 0 })
  expect(outward(short, long, at(13, 5))).toEqual({ x: 0, z: 0 })
})
