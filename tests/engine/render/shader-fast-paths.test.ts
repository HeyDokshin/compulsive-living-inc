import { describe, expect, it } from 'vitest'
import { createCharacterMaterial } from '../../../src/engine/render/characterMaterial'
import { GI_FRAGMENT } from '../../../src/engine/render/gi/giShader'
import { GROUND_NORMALS } from '../../../src/engine/render/ground/lights'
import { GROUND_SNOW } from '../../../src/engine/render/ground/snow'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { createWaterMaterial } from '../../../src/engine/render/terrainMaterial'

describe('shaders skip the work that would show nothing', () => {
  it('the water reads its noise and slopes from one texture, and foams only by a shore', () => {
    const uniforms = createSceneUniforms()
    const waterMat = createWaterMaterial(uniforms)
    const waterShader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>',
      fragmentShader:
        '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>\n#include <lights_fragment_maps>\n#include <fog_fragment>',
    }
    waterMat.onBeforeCompile(waterShader as never, {} as never)
    expect(waterShader.uniforms.uNoise).toBe(uniforms.noise.uNoise)
    expect(waterShader.fragmentShader).toContain('tNoise(')
    expect(waterShader.fragmentShader).toContain('tNoiseGrad(')
    expect(waterShader.fragmentShader).toContain('waveGrad(')
    expect(waterShader.fragmentShader).not.toContain('wNoise(')
    expect(waterShader.fragmentShader).not.toContain('waveH(')
    expect(waterShader.fragmentShader).toContain('if (uFoam > 0.0 && top > 0.5 && vShore < 0.64)')
    waterMat.dispose()
  })

  it('a character skips fabric detail that has faded out or has no weight', () => {
    const charMat = createCharacterMaterial(createSceneUniforms(), undefined, {
      uMat0: { value: null as never },
      uMat1: { value: null as never },
      uMat2: { value: null as never },
      uMatScale: { value: 1 },
      uMatStrength: { value: 0.6 },
      uMatAlways: { value: 0 },
      uClothSlots: { value: [1, 0, 0] },
      uClothGrain: { value: [0, 1, 0] },
      uClothFolds: { value: 0.5 },
    })
    const charShader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>',
      fragmentShader:
        '#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_begin>\n#include <lights_fragment_end>\n#include <fog_fragment>',
    }
    charMat.onBeforeCompile(charShader as never, {} as never)
    expect(charShader.fragmentShader).toContain('if (matFade > 0.001)')
    expect(charShader.fragmentShader).toContain('if (fSum > 0.001)')
    expect(charShader.fragmentShader).toContain('textureGrad(')
    expect(charShader.uniforms.uClothFolds?.value).toBe(0.5)
    expect(charShader.fragmentShader).toContain('if (fabricWeight.x > 0.001)')
    expect(charShader.fragmentShader).toContain('if (fabricWeight.y > 0.001)')
    expect(charShader.fragmentShader).toContain('if (fabricWeight.z > 0.001)')
    charMat.dispose()
  })

  it('the bounce is not blended while it rests on one bake, and flat snow gets no normal', () => {
    expect(GI_FRAGMENT).toContain('uGIMix <= 0.001')
    expect(GI_FRAGMENT).toContain('uGIMix >= 0.999')
    expect(GROUND_NORMALS).toContain('snowWavesGrad(')
    expect(GROUND_NORMALS).toContain('if (abs(dh.x) + abs(dh.y) > 1e-5)')
  })

  it('snow is lit by its own slope: differences between pixels draw a dashed line along a crest', () => {
    expect(GROUND_SNOW).not.toMatch(/dFd[xy]/)
    expect(GROUND_SNOW).not.toContain('drawnRelief')
    expect(GROUND_NORMALS).toContain('uDetailBump * (1.0 - snowFactor)')
  })
})
