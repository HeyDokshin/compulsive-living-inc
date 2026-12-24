/** How full the moon is on a date. */
import { describe, expect, it } from 'vitest'
import { moonFull } from '../../../src/engine/time/calendar'

describe('how full the moon is', () => {
  it('full about half a month after the new moon of 6 January 2000', () => {
    expect(moonFull(Date.UTC(2000, 0, 6, 18))).toBeLessThan(0.02)
    expect(moonFull(Date.UTC(2000, 0, 21, 5))).toBeGreaterThan(0.98)
  })
})
