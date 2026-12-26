import { expect, it } from 'vitest'
import { feetOfFalls, FOOT } from '../../../src/plugins/puffs/falls'

/** A stream that falls two blocks between x = 4 and x = 5, three cells wide, and steps down a little further on. */
const surface = (x: number, z: number) => (z < 2 || z > 4 ? null : x < 5 ? 10 : x < 9 ? 8 : 7.6)

it('finds the cells at the foot of a fall, how high it is and which way it runs', () => {
  const out = new Float32Array(8 * FOOT)
  expect(feetOfFalls(surface, 5, 3, 6, 0.9, out)).toBe(3)
  expect([...out.subarray(0, FOOT)].map((v) => v + 0)).toEqual([5, 2, 8, 10, 1, 0])
  expect(feetOfFalls(surface, 30, 3, 6, 0.9, out)).toBe(0)
})
it('no more than there is room for', () => {
  expect(feetOfFalls(surface, 5, 3, 6, 0.9, new Float32Array(2 * FOOT))).toBe(2)
})
