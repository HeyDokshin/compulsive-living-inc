import { expect, it } from 'vitest'
import { BlendFunction, BlendMode } from 'postprocessing'
import { hdrBloom } from '../../../src/engine/render/bloom'

/** What a blend's shader makes of a channel of the picture and of the glow. */
const channel = (code: string) => {
  const sum = /vec3 c=([^;]+);/.exec(code)![1]!
  return new Function('x', 'y', `return ${sum.replaceAll('dst.rgb', 'x').replaceAll('src.rgb', 'y').replaceAll('min(', 'Math.min(')}`) as (
    x: number,
    y: number,
  ) => number
}

it('the glow never makes a brighter thing darker, and up to 1 is the library’s own', () => {
  const ours = channel(hdrBloom(0.9, 0.5).blendMode.getShaderCode())
  const screen = channel(new BlendMode(BlendFunction.SCREEN).getShaderCode())
  for (const glow of [0, 0.2, 0.5, 0.9, 1.5]) {
    let last = 0
    for (let x = 0; x < 4; x += 0.05) {
      const now = ours(x, glow)
      if (glow <= 1) expect(now, `${x} with ${glow}`).toBeGreaterThanOrEqual(last)
      expect(now).toBeGreaterThanOrEqual(x)
      if (x <= 1 && x * glow <= 1) expect(now).toBeCloseTo(screen(x, glow))
      last = now
    }
  }
  expect(screen(1.6, 0.6), 'why it is not the library’s').toBeLessThan(1.6 + 0.6 - 0.9)
})
