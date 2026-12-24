import { describe, expect, it } from 'vitest'
import { MeshLambertMaterial } from 'three'
import { clothShare, fuzz, glazeShare, highlight, SHEEN_GLSL, formShade } from '../../../src/engine/render/sheen'
import { withFormShade } from '../../../src/engine/render/characterMaterial'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const CLOTH = 0
const WOOD = 0.4
const GLAZE = 0.9
/** The sun square on, the eye a little off the mirror direction: n·h. */
const ON = 0.997
const NEAR = 0.975
const OFF = 0.9

describe('how a thing answers the light', () => {
  it('glaze: a bright highlight with a clean edge', () => {
    expect(highlight(GLAZE, ON, 1)).toBeGreaterThan(0.8)
    expect(highlight(GLAZE, NEAR, 1)).toBeLessThan(0.25 * highlight(GLAZE, ON, 1))
  })

  it('wood: a soft one, wide and weak', () => {
    const peak = highlight(WOOD, ON, 1)
    expect(peak).toBeGreaterThan(0.05)
    expect(peak).toBeLessThan(0.5)
    expect(highlight(WOOD, NEAR, 1)).toBeGreaterThan(0.4 * peak)
    expect(highlight(WOOD, OFF, 1)).toBeLessThan(peak)
  })

  it('cloth: none at all, but a wide nap towards the edges', () => {
    expect(highlight(CLOTH, ON, 1)).toBe(0)
    expect(fuzz(CLOTH, 0.2, 1)).toBeGreaterThan(2 * fuzz(WOOD, 0.2, 1))
    // (it faces the eye: no nap)
    expect(fuzz(CLOTH, 1, 1)).toBe(0)
  })

  it('nothing shines on the side turned from the sun', () => {
    for (const g of [CLOTH, WOOD, GLAZE]) expect(highlight(g, ON, -0.3)).toBe(0)
  })

  it('what was neither marked cloth nor glaze stays as it was', () => {
    // the defaults of unmarked parts (0.08, 0.12) and leather, wood, rubber
    for (const g of [0.08, 0.12, 0.36, 0.55]) {
      expect(clothShare(g)).toBe(0)
      expect(glazeShare(g)).toBe(0)
    }
  })

  it('shades the side turned from the sun, and what the figure shadows on itself, by the same amount', () => {
    const DAY = 1
    // facing the sun, in its light: untouched
    expect(formShade(1, 1, DAY, 0.3)).toBe(1)
    // turned away: darker by the whole strength
    expect(formShade(-0.6, 1, DAY, 0.3)).toBeCloseTo(0.7)
    // facing the sun under the shadow of its own head: as dark as the far side
    expect(formShade(1, 0, DAY, 0.3)).toBeCloseTo(0.7)
    // across the terminator it goes over smoothly
    const mid = formShade(0.15, 1, DAY, 0.3)
    expect(mid).toBeGreaterThan(0.7)
    expect(mid).toBeLessThan(1)
  })

  it('shades less under a weak sun and not at all without one', () => {
    expect(formShade(-0.6, 1, 0, 0.3)).toBe(1)
    expect(formShade(-0.6, 1, 0.4, 0.3)).toBeCloseTo(1 - 0.3 * 0.4)
    // (a sun brighter than full shades no deeper)
    expect(formShade(-0.6, 1, 2.5, 0.3)).toBeCloseTo(0.7)
  })

  it('the shader has the same numbers', () => {
    expect(SHEEN_GLSL).toContain('float sheenHighlight(float gloss, float ndh, float ndl)')
    expect(SHEEN_GLSL).toContain('float sheenForm(float ndl, float shadow, float sun, float strength)')
    expect(SHEEN_GLSL).not.toMatch(/[^.\d]\d+[,)]/) // no bare ints where floats are meant
  })
})

describe('form shade on a plain material (skinned characters)', () => {
  const compile = (mat: MeshLambertMaterial) => {
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>',
      fragmentShader: '#include <common>\n#include <lights_fragment_begin>\n#include <lights_fragment_end>\n#include <opaque_fragment>',
    }
    mat.onBeforeCompile(shader as never, {} as never)
    return shader
  }

  it('shades the lit colour by the sun and its shadow, with the depth every figure shares', () => {
    const uniforms = createSceneUniforms()
    const mat = withFormShade(uniforms, new MeshLambertMaterial())
    const shader = compile(mat)
    expect(shader.uniforms.uShade).toBe(uniforms.plush.uShade)
    expect(shader.fragmentShader).toContain('float sheenFormOf(')
    // after the lights (the sun with its shadow is known), before the colour is written out
    const at = (s: string) => shader.fragmentShader.indexOf(s)
    expect(at('outgoingLight *= sheenFormOf(')).toBeGreaterThan(at('#include <lights_fragment_end>'))
    expect(at('outgoingLight *= sheenFormOf(')).toBeLessThan(at('#include <opaque_fragment>'))
    mat.dispose()
  })

  it('is its own program: not shared with the same material left plain', () => {
    const uniforms = createSceneUniforms()
    const mat = withFormShade(uniforms, new MeshLambertMaterial())
    expect(mat.customProgramCacheKey()).not.toBe(new MeshLambertMaterial().customProgramCacheKey())
    mat.dispose()
  })
})
