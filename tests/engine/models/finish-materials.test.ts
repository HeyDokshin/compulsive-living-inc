/** A finish (a colour, a pattern, a sheen) on clothes and things: what a save may hold, how a pattern is shown, and the materials made for it. */
import { expect, it } from 'vitest'
import { MeshLambertMaterial, ShaderLib } from 'three'
import { FinishSchema, UI_PATTERNS, finishBackground, type Finish } from '../../../src/sdk'
import { ModelSchema } from '../../../src/engine/types'
import { FinishMaterials } from '../../../src/engine/models/finishMaterial'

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
  const weathered = (fragment: string) => {
    base.onBeforeCompile = (s) => void (s.fragmentShader = fragment)
    const dyed = materials.get(base, { quality: 'normal', color: '#ff0000' })
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' }
    dyed.onBeforeCompile(shader as never, {} as never)
    return { dyed, text: shader.fragmentShader }
  }
  const { dyed, text } = weathered('float thingSnow = 0.0;\n#include <opaque_fragment>')
  expect(dyed.defines).toEqual({ SNOW_STAYS: '0.5' })
  expect(dyed.defines).not.toBe(base.defines)
  expect(text).toContain('1.-thingSnow')
  // what stands indoors knows no snow
  expect(weathered('#include <opaque_fragment>').text).not.toContain('thingSnow')
})
