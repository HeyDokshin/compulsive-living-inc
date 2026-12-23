import { describe, expect, it } from 'vitest'
import { bandHalf, cascadePlan, mapTexel, pixelFootprint, type ShadowView } from '../../../src/engine/render/shadowBudget'

const rad = (deg: number) => (deg * Math.PI) / 180
/** A wide view: 22° lens, looking down at 44°, a 16:9 picture 1080 pixels high showing 12 blocks up and down of the focus. */
const view: ShadowView = { halfH: 12, aspect: 16 / 9, pitch: rad(44), fov: rad(22), rows: 1080 }
/** The game's usual view (measured on the island): 2.6 blocks up and down, and 10 blocks kept around it for what casts shadows in. */
const usual: ShadowView = { halfH: 2.6, aspect: 4.4 / 2.6, pitch: rad(44), fov: rad(22), rows: 1080 }
const MARGIN = 10

describe('the ground a pixel covers', () => {
  it('at the middle of the picture: the picture across, stretched along the view by the slope', () => {
    const p = pixelFootprint(view, 0)
    expect(p.across).toBeCloseTo((2 * 12) / 1080, 6)
    expect(p.along).toBeCloseTo((2 * 12) / 1080 / Math.sin(rad(44)), 4)
  })

  it('grows from the bottom of the picture (near) to its top (far)', () => {
    const near = pixelFootprint(view, -1)
    const far = pixelFootprint(view, 1)
    expect(far.across).toBeGreaterThan(near.across)
    expect(far.along).toBeGreaterThan(near.along)
    // a narrow lens: the far edge is not even twice the near one across
    expect(far.across / near.across).toBeGreaterThan(1.2)
    expect(far.across / near.across).toBeLessThan(2)
  })
})

describe('the square of ground a shadow map must cover', () => {
  it('for the whole picture is wider than for its lower half, and both hold their strip', () => {
    const whole = bandHalf(view, -1, 1, 0)
    const lower = bandHalf(view, -1, 0, 0)
    expect(lower).toBeLessThan(whole)
    // the picture is wide: half of its height is still nearly all of its width
    expect(lower).toBeGreaterThan(12 * (16 / 9) * 0.8)
  })

  it('a margin is added on every side', () => {
    expect(bandHalf(view, -1, 1, 10)).toBeCloseTo(bandHalf(view, -1, 1, 0) + 10, 9)
  })
})

describe('cascades with the texels of one map', () => {
  it('share the budget: n maps of side size / sqrt(n)', () => {
    const plan = cascadePlan(view, 2048, [0], 10)
    expect(plan).toHaveLength(2)
    expect(plan[0]!.side).toBe(1448)
    expect(plan[0]!.side ** 2 * 2).toBeLessThanOrEqual(2048 ** 2)
    expect(plan[0]!.texel).toBeCloseTo(mapTexel(plan[0]!.half, 1448), 9)
  })

  it('gain is how much finer a cascade is than the one map over its strip of the picture', () => {
    const one = mapTexel(bandHalf(view, -1, 1, 10), 2048)
    const plan = cascadePlan(view, 2048, [0], 10)
    expect(plan[0]!.gain).toBeCloseTo(one / plan[0]!.texel, 9)
    // the far cascade covers as much ground as the one map did, with fewer texels: always coarser
    expect(plan[1]!.gain).toBeLessThan(1)
  })

  it('for this camera two cascades do not sharpen even the near half: the picture is too wide for its depth', () => {
    const plan = cascadePlan(view, 2048, [0], 10)
    expect(plan[0]!.gain).toBeLessThan(1)
  })

  it('in the usual view the margin for casters is most of the map, so cascades only lose: both come out coarser', () => {
    // the engine's own fit: 16 blocks each way, of which the picture itself needs under 7
    expect(bandHalf(usual, -1, 1, 0)).toBeLessThan(7)
    expect(bandHalf(usual, -1, 1, MARGIN)).toBeGreaterThan(15)
    expect(bandHalf(usual, -1, 1, MARGIN)).toBeLessThan(17)
    for (const splits of [[0], [-0.5], [-0.4, 0.3]]) for (const c of cascadePlan(usual, 2048, splits, MARGIN)) expect(c.gain).toBeLessThan(0.85)
    // and a texel of the one map is already finer than the softness the shadows are blurred to (0.03 blocks)
    expect(mapTexel(bandHalf(usual, -1, 1, MARGIN), 2048)).toBeLessThan(0.03)
  })

  it('a split low in the picture does sharpen a thin near strip, at the cost of the rest', () => {
    const plan = cascadePlan({ ...view, aspect: 1 }, 2048, [-0.6], 2)
    expect(plan[0]!.gain).toBeGreaterThan(1)
    expect(plan[1]!.gain).toBeLessThan(0.8)
  })
})
