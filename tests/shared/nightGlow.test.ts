import { expect, it } from 'vitest'
import { nightGlow } from '../../src/shared/nightGlow'

it('is out by day, comes up over the evening and goes down over the morning', () => {
  for (const hour of [7, 9, 12.5, 15, 18]) expect(nightGlow(hour), `${hour}`).toBe(0)
  for (const hour of [0, 3, 5.5, 19.5, 23.9]) expect(nightGlow(hour), `${hour}`).toBe(1)
  expect(nightGlow(18.75)).toBeCloseTo(0.5)
  expect(nightGlow(6.25)).toBeCloseTo(0.5)
})
