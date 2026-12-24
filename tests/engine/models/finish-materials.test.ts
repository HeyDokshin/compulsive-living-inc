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
