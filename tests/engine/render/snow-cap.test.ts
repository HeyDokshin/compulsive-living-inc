import { describe, expect, it } from 'vitest'
import { MeshLambertMaterial, ShaderLib, type WebGLRenderer } from 'three'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { stylize } from '../../../src/engine/render/style'
import { withWeather } from '../../../src/engine/render/surfaceWeather'

describe('snow lying on things', () => {
  const uniforms = createSceneUniforms()
  const mat = withWeather(uniforms, stylize(uniforms, new MeshLambertMaterial()))
  const shader = { ...ShaderLib.lambert, uniforms: {} } as Parameters<typeof mat.onBeforeCompile>[0]
  mat.onBeforeCompile(shader, {} as WebGLRenderer)
  const src = shader.fragmentShader

  it('has a wide rim: a thing of many small faces is dusted, not whitened face by face', () => {
    expect(src).toContain('smoothstep(from - 0.14, from + 0.24, snowUp + ragged * 1.5)')
  })

  it('lies as a cap on the top of a thing that says how high up a point of it is', () => {
    expect(src).toContain('#ifdef SNOW_CAP_HEIGHT')
    expect(src.indexOf('float snowUp = thingUp.y')).toBeLessThan(src.indexOf('#ifdef SNOW_CAP_HEIGHT'))
    expect(src.indexOf('#ifdef SNOW_CAP_HEIGHT')).toBeLessThan(src.indexOf('float cap ='))
  })
})
