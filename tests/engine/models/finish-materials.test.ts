/** A finish (a colour, a pattern, a sheen) on clothes and things: what a save may hold, how a pattern is shown, and the materials made for it. */
import { expect, it } from 'vitest'
import { MeshLambertMaterial, ShaderLib } from 'three'
import { FinishSchema, UI_PATTERNS, finishBackground, type Finish } from '../../../src/sdk'
import { ModelSchema } from '../../../src/engine/types'
import { FinishMaterials } from '../../../src/engine/models/finishMaterial'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { withWeather } from '../../../src/engine/render/surfaceWeather'

const finish: Finish = { quality: 'patterned', pattern: 'stars', color: '#6789ab' }

it('validates garment saves and draws an overlay for every pattern', () => {
  for (const pattern of UI_PATTERNS) {
    const f = { ...finish, pattern }
    expect(finishBackground(f)).toContain('data:image/svg')
    expect(ModelSchema.parse({ clothing: { hat: f, top: f } }).clothing?.hat).toEqual(f)
  }
  expect(FinishSchema.safeParse({ quality: 'patterned', color: '#111111' }).success).toBe(false)
})
it('keeps one material of its own for each finish of a material', () => {
  const cache = new FinishMaterials(),
    base = new MeshLambertMaterial()
  expect(cache.get(base)).toBe(base)
  for (const quality of ['normal', 'mythical', 'whimsical'] as const) {
    const f = { quality, color: '#ff0000' }
    const m = cache.get(base, f)
    expect(m).not.toBe(base)
    expect(m).toBe(cache.get(base, f))
    const s = { ...ShaderLib.lambert, uniforms: {} }
    m.onBeforeCompile(s as never, {} as never)
    expect(s.fragmentShader).toContain('uniform vec3 uDye')
    expect(s.vertexShader).toContain('vDyePos=position')
  }
  cache.clear()
})

it('a dyed thing takes the snow as the plain one does, and the snow on it is not dyed', () => {
  const materials = new FinishMaterials()
  const base = new MeshLambertMaterial()
  base.defines = { SNOW_STAYS: '0.5' }
  const dyed = materials.get(base, { quality: 'whimsical', color: '#ff0000' })
  expect(dyed.defines).toEqual({ SNOW_STAYS: '0.5' })
  expect(dyed.defines).not.toBe(base.defines)
  // weather may be put on before the dye or after it: the snow is known by a name the shader defines above
  const shader = { ...ShaderLib.lambert, uniforms: {} }
  dyed.onBeforeCompile(shader as never, {} as never)
  expect(shader.fragmentShader).toContain('#ifndef THING_SNOW')
  expect(shader.fragmentShader).toContain('float takes=(1.-THING_SNOW);')
  expect(shader.fragmentShader.match(/\*takes/g)).toHaveLength(2)
  const outdoors = withWeather(createSceneUniforms(), new MeshLambertMaterial())
  const weathered = { ...ShaderLib.lambert, uniforms: {} }
  outdoors.onBeforeCompile(weathered as never, {} as never)
  expect(weathered.fragmentShader.indexOf('#define THING_SNOW')).toBeGreaterThan(0)
  expect(weathered.fragmentShader.indexOf('#define THING_SNOW')).toBeLessThan(weathered.fragmentShader.indexOf('#include <opaque_fragment>'))
})
