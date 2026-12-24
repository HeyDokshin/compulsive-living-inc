import { describe, expect, it } from 'vitest'
import { bushNear } from '../../../src/plugins/meadow/bushSnow'
import { STRIDE } from '../../../src/plugins/meadow/scatter'

const bushes = (...at: Array<[number, number]>) => {
  const a = new Float32Array(at.length * STRIDE)
  at.forEach(([x, z], i) => ((a[i * STRIDE] = x), (a[i * STRIDE + 2] = z)))
  return a
}

describe('bushNear', () => {
  it('finds the bushes a walker brushes, one after another', () => {
    const list = bushes([0, 0], [5, 5], [5.3, 5.2], [9, 9])
    expect(bushNear(list, 4, 5.1, 5.1, 0.6)).toBe(1)
    expect(bushNear(list, 4, 5.1, 5.1, 0.6, 2)).toBe(2)
    expect(bushNear(list, 4, 5.1, 5.1, 0.6, 3)).toBe(-1)
  })

  it('finds none away from them, nor past the count', () => {
    const list = bushes([0, 0], [5, 5])
    expect(bushNear(list, 2, 2.5, 2.5, 0.6)).toBe(-1)
    expect(bushNear(list, 1, 5, 5, 0.6)).toBe(-1)
  })
})
