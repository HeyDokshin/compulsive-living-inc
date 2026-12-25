/** The light round lamps and glowing bugs (src/shared/halo.ts). */
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createSceneUniforms } from '../../src/engine/render/SceneUniforms'
import { stylize } from '../../src/engine/render/style'
import { haloSize, makeHalo } from '../../src/shared/halo'

describe('a halo', () => {
  const uniforms = createSceneUniforms()
  const stylized = (m: THREE.Material, opts?: object) => stylize(uniforms, m, opts)
  const halo = makeHalo({ three: THREE, stylize: stylized } as never, '#ffd0a0', { core: 1, point: 0.2, soft: 0.3, fall: 2.6 }, 0.5)
  const shader = { ...THREE.ShaderLib.sprite, uniforms: {} } as unknown as Parameters<typeof halo.material.onBeforeCompile>[0]
  halo.material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)

  it('finds its places in the shader three has for sprites', () => {
    expect(shader.fragmentShader).toContain('uniform vec4 uHalo;')
    expect(shader.fragmentShader).toContain('diffuseColor.a *= shine;')
    expect(halo.material.defines).toHaveProperty('USE_UV')
  })
  it('goes round the rolled world with its lamp', () => {
    expect(shader.vertexShader).toContain('mvPosition = viewMatrix * cw;')
    expect(shader.vertexShader).toContain('normalize(mvPosition.xyz) * 0.500')
    // (its owner asks whether it is in the picture: three would ask about the flat world)
    expect(halo.frustumCulled).toBe(false)
  })
  it('is dark until told otherwise', () => expect(halo.material.opacity).toBe(0))
  it('is never more than its share of the picture', () => {
    expect(haloSize(0.8, 0.1, 10)).toBe(0.8)
    expect(haloSize(0.8, 0.1, 2)).toBeCloseTo(0.4)
  })
})
