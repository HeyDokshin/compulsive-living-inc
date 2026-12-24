import { describe, expect, it } from 'vitest'
import { BENT_GLSL, bentNormal } from '../../../src/engine/render/gi/bent'
import { GI_FRAGMENT, createGiUniforms } from '../../../src/engine/render/gi/giShader'
import { createCloudUniforms } from '../../../src/engine/render/cloudField'

describe('a normal bent towards the open sky', () => {
  const out: [number, number, number] = [0, 0, 0]

  it('stays as it is where the sky is seen evenly, or when the bend is off', () => {
    bentNormal([0, 1, 0], [0, 0, 0], 1.5, out)
    expect(out).toEqual([0, 1, 0])
    bentNormal([0, 1, 0], [0.4, 0, 0], 0, out)
    expect(out).toEqual([0, 1, 0])
  })

  it('leans to where more sky is seen: ground under a crown looks out sideways', () => {
    // more sky to the east (+x) than to the west
    bentNormal([0, 1, 0], [0.5, 0, 0], 1, out)
    expect(out[0]).toBeGreaterThan(0.4)
    expect(out[1]).toBeGreaterThan(0)
    expect(Math.hypot(...out)).toBeCloseTo(1, 9)
  })

  it('does not turn inside out when the sky lies straight behind the surface', () => {
    bentNormal([0, 1, 0], [0, -1, 0], 1, out)
    // nothing to lean to: the normal stays, it is not flipped
    expect(out).toEqual([0, 1, 0])
    // nearly straight behind: still out of the surface's side, not through it
    bentNormal([0, 1, 0], [0.3, -0.9, 0], 1, out)
    expect(out[1]).toBeGreaterThan(0)
    expect(Math.hypot(...out)).toBeCloseTo(1, 9)
  })

  it('the shader bends the same way, only when asked, and only the sky fill light', () => {
    expect(BENT_GLSL).toContain('giN + giGrad * uGIBent')
    expect(GI_FRAGMENT).toContain(BENT_GLSL)
    expect(GI_FRAGMENT).toMatch(/if \(uGIBent > 0\.0\) \{/)
    // the fill light is taken again along the bent normal, in place of the one along the surface's own
    expect(BENT_GLSL).toContain(
      'getHemisphereLightIrradiance(hemisphereLights[i], giBentView) - getHemisphereLightIrradiance(hemisphereLights[i], geometryNormal)',
    )
    const u = createGiUniforms(createCloudUniforms())
    expect(u.uGIBent.value).toBe(0)
    expect(u.uGIBentStep.value).toBeGreaterThan(0)
  })
})
