/** Snow comes off a bush someone walks through (no three.js; tested in tests/plugins/meadow/bush-snow.test.ts). */
import { STRIDE } from './scatter'

/**
 * The next bush from `from` on that stands within `reach` blocks of (x, z), or -1. `bushes`: the meadow's list of
 * them (x, y, z, … every STRIDE numbers), `count` of them.
 */
export function bushNear(bushes: ArrayLike<number>, count: number, x: number, z: number, reach: number, from = 0): number {
  const r2 = reach * reach
  for (let i = from; i < count; i++) {
    const dx = bushes[i * STRIDE]! - x
    const dz = bushes[i * STRIDE + 2]! - z
    if (dx * dx + dz * dz < r2) return i
  }
  return -1
}
