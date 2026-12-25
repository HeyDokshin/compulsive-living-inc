/** Small things on the ground go out from under the feet, and only as far as they must. */
import { expect, it } from 'vitest'
import { stepAside } from '../../../src/plugins/items/aside'

const out = { x: 0, z: 0 }

it('goes straight away from whoever stands there, to lie clear of them', () => {
  stepAside(0.1, 0, 0.36, 0, out)
  expect(out.x).toBeCloseTo(0.26)
  expect(out.z).toBeCloseTo(0)
  stepAside(-0.12, 0.16, 0.36, 0, out)
  expect(Math.hypot(-0.12 + out.x, 0.16 + out.z)).toBeCloseTo(0.36)
})

it('stays where it lies when they are clear of it', () => {
  stepAside(0.3, 0.3, 0.36, 1, out)
  expect(Math.hypot(out.x, out.z)).toBe(0)
})

it('goes one certain way from right under them', () => {
  stepAside(0, 0, 0.36, Math.PI / 2, out)
  expect(out.x).toBeCloseTo(0.36)
  expect(out.z).toBeCloseTo(0)
})
