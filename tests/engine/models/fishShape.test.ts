import { describe, expect, it } from 'vitest'
import { painter, MarkSchema } from '../../../src/engine/models/fishPaint'
import { FishSkin, SkinSchema } from '../../../src/engine/models/fishSkin'

const carp = SkinSchema.parse({
  key: 'b',
  long: 40,
  back: [
    [0, 3],
    [0.6, 9],
    [0.94, 5],
    [1, 3],
  ],
  belly: [
    [0, 3],
    [0.6, 7],
    [0.94, 5],
    [1, 3],
  ],
  wide: [
    [0, 2],
    [0.6, 5],
    [1, 2],
  ],
  nose: 2.4,
})

describe('the ends of a fish', () => {
  it('runs out into its tail as a wedge, as high as its root, not as a stump', () => {
    const skin = new FishSkin(carp, true)
    const [top, side] = [skin.point(-0.995, 0), skin.point(-0.995, 90)]
    expect(top[1]).toBeCloseTo(3, 1)
    expect(Math.abs(side[2])).toBeLessThan(0.05)
    // what has no tail is rounded off
    expect(new FishSkin(carp, false).point(-0.995, 0)[1]).toBeLessThan(0.1)
  })

  it('has no step where the snout begins to round off', () => {
    const skin = new FishSkin(carp, true)
    const slope = (a: number, b: number) => {
      const [p, q] = [skin.point(a, 0), skin.point(b, 0)]
      return (q[1] - p[1]) / (q[0] - p[0])
    }
    // (it only gets steeper towards the tip)
    expect(slope(1.001, 1.03)).toBeLessThan(slope(0.97, 0.999) + 0.12)
    expect(skin.point(1.995, 0)[1]).toBeLessThan(0.3)
  })

  it('ends its stripes round, and paints the very root of the tail', () => {
    const at = (s: number, v: number) => ({ s, v, x: s * 40, y: v * 5, round: 0, side: 1 })
    const stripe = painter(
      [
        MarkSchema.parse({
          is: 'stripe',
          key: 's',
          line: [
            [0.2, 0],
            [0.8, 0],
          ],
          half: [[0, 0.2]],
        }),
      ],
      40,
    )
    expect(stripe(at(0.5, 0.19))).toBe('s')
    expect(stripe(at(0.202, 0.19))).toBeNull()
    expect(stripe(at(0.202, 0.02))).toBe('s')
    const band = painter([MarkSchema.parse({ is: 'band', key: 'k', at: 0, half: 2 })], 40)
    expect(band(at(-0.03, 0))).toBe('k')
  })
})
