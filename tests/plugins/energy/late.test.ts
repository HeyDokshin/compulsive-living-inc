import { expect, it } from 'vitest'
import { isLate } from '../../../src/plugins/energy/meter'

it('the late hours go over midnight', () => {
  const night = { from: 23, to: 5 }
  expect([22.9, 23, 0, 4.9, 5, 12].map((h) => isLate(h, night))).toEqual([false, true, true, true, false, false])
  expect(isLate(3, { from: 1, to: 4 })).toBe(true)
  expect(isLate(23, { from: 1, to: 4 })).toBe(false)
})
