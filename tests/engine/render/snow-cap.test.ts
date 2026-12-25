import { describe, expect, it } from 'vitest'
import { MeshLambertMaterial, ShaderLib, type WebGLRenderer } from 'three'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { stylize } from '../../../src/engine/render/style'
import { withHardSurface } from '../../../src/engine/render/hardSurface'
import { withWeather } from '../../../src/engine/render/surfaceWeather'

describe('snow lying on things', () => {
  const uniforms = createSceneUniforms()
  const mat = withWeather(uniforms, stylize(uniforms, new MeshLambertMaterial()))
  const shader = { ...ShaderLib.lambert, uniforms: {} } as Parameters<typeof mat.onBeforeCompile>[0]
  mat.onBeforeCompile(shader, {} as WebGLRenderer)
  const src = shader.fragmentShader

  const cover = src.slice(src.indexOf('float snowUp'), src.indexOf('// bluer where it is thin'))

  it('has a soft edge: a thing of many small faces is dusted, not whitened face by face', () => {
    expect(cover).toContain('smoothstep(-edge, edge, within)')
  })

  it('lies as a cap on the top of a thing that says how high up a point of it is', () => {
    expect(cover.indexOf('#ifdef SNOW_CAP_HEIGHT')).toBeGreaterThan(0)
    expect(cover.indexOf('#ifdef SNOW_CAP_HEIGHT')).toBeLessThan(cover.indexOf('float cap ='))
  })

  it('lies on the shape of the thing, not on the threads and joints drawn on it', () => {
    expect(src).toContain('vec3 lies = inverseTransformDirection(SNOW_LIES_ON, viewMatrix)')
    // (the relief is laid into the normal: whatever asked that would tear the snow to dots)
    expect(cover.slice(0, cover.indexOf('normal = '))).not.toContain('thingUp')
    const hard = withWeather(uniforms, stylize(uniforms, withHardSurface(uniforms, new MeshLambertMaterial(), 'soft')))
    const made = { ...ShaderLib.lambert, uniforms: {} } as typeof shader
    hard.onBeforeCompile(made, {} as WebGLRenderer)
    const bare = made.fragmentShader.indexOf('surfaceBare = normal;')
    expect(made.fragmentShader.indexOf('#define SNOW_LIES_ON surfaceBare')).toBeGreaterThan(0)
    expect(bare).toBeGreaterThan(made.fragmentShader.indexOf('#include <normal_fragment_maps>'))
    expect(bare).toBeLessThan(made.fragmentShader.indexOf('float hx = hardSurfaceDetail'))
    // the plain default comes after it, or it would take its place
    expect(made.fragmentShader.indexOf('#ifndef SNOW_LIES_ON')).toBeGreaterThan(bare)
  })

  it('takes no slope from the neighbouring pixels of its edge: those come in squares of four, a rim of dots', () => {
    for (const name of ['cap', 'within', 'rim', 'ragged']) expect(cover).not.toMatch(new RegExp(`dFd[xy]\\(${name}\\)|fwidth\\(${name}\\)`))
  })
})
