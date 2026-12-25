import { expect, it } from 'vitest'
import { lean, TimberConfig } from '../../../src/plugins/nature/felling'

it('a cut tree leans over from rest, faster and faster, gives once on the ground and lies', () => {
  const cfg = TimberConfig.parse({})
  expect(lean(0, cfg)).toBe(0)
  const v = (t: number) => lean(t + 0.01, cfg) - lean(t, cfg)
  expect(v(0.2)).toBeLessThan(v(0.5))
  expect(v(0.5)).toBeLessThan(v(0.9))
  let last = 0
  for (let t = 0; t < 3; t += 1 / 120) {
    const now = lean(t, cfg)
    expect(now).toBeLessThanOrEqual(cfg.angle)
    expect(Math.abs(now - last)).toBeLessThan(2.5)
    last = now
  }
  expect(last).toBeCloseTo(cfg.angle, 1)
})
