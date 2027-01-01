import { describe, expect, it } from 'vitest'
import { createCharacterMaterial } from '../../../src/engine/render/characterMaterial'
import { GI_FRAGMENT } from '../../../src/engine/render/gi/giShader'
import { GROUND_NORMALS } from '../../../src/engine/render/ground/lights'
import { GROUND_BLEND, GROUND_BORDER, GROUND_LITTER } from '../../../src/engine/render/ground/blend'
import { GROUND_CLIFF } from '../../../src/engine/render/ground/cliff'
import { GROUND_SNOW, GROUND_SNOW_LIE, RIM, TIGHT } from '../../../src/engine/render/ground/snow'
import { GROUND_FROST, GROUND_PUDDLES, GROUND_SHORE } from '../../../src/engine/render/ground/wet'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { withWeather } from '../../../src/engine/render/surfaceWeather'
import { MeshLambertMaterial, ShaderLib } from 'three'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { createTerrainMaterial, createWaterMaterial } from '../../../src/engine/render/terrainMaterial'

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
    expect(GROUND_SNOW).toContain('snowWavesGrad(')
    expect(GROUND_NORMALS).toContain('if (abs(dh.x) + abs(dh.y) > 1e-5)')
  })

  it('the ground under whole snow is not worked out: no material, no trail, leaf, puddle or rime', () => {
    expect(GROUND_SNOW_LIE).toContain('whole = uCrustSlot > -0.5 && (deep || uSnow > ')
    const shader = { uniforms: {}, vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader }
    createTerrainMaterial(createSceneUniforms()).onBeforeCompile(shader as never, null as never)
    // one branch round the materials, the banks and the leaves, and it ends where they do
    const [, inside] = shader.fragmentShader.split(GROUND_BORDER)
    const hidden = `${GROUND_BLEND}${GROUND_CLIFF}${GROUND_LITTER}`
    expect(inside!.trimStart().startsWith(`if (!covered) {${hidden}`)).toBe(true)
    expect(inside!.slice(inside!.indexOf(hidden) + hidden.length).trimStart()).toMatch(/^\} else diffuseColor\.rgb \*= vColor\.rgb;/)
    for (const part of [GROUND_BORDER, GROUND_BLEND, GROUND_CLIFF, GROUND_LITTER])
      expect([...part].filter((c) => c === '{').length).toBe([...part].filter((c) => c === '}').length)
    for (const part of [GROUND_SHORE, GROUND_PUDDLES, GROUND_FROST])
      for (const [asked] of part.matchAll(/^ {6}if \(.*$/gm)) expect(asked).toContain('if (!covered && ')
    // a print does not go through the snow's full lip where it counts as whole (see `TIGHT`)
    const { terrain } = EngineConfigSchema.parse({}).render
    expect(terrain.snowLipHigh * Math.min(1, Number(TIGHT) * 1.8)).toBeGreaterThan(terrain.prints.depth + 0.006)
  })

  it('the thin rim of the snow counts as whole only past all that could still show the ground', () => {
    // (the blades that stand out of it: half the height of their material, either way)
    const blades = Number(/\(0\.45 - groundRelief\) \* ([\d.]+) \* snowClumps/.exec(GROUND_SNOW)?.[1]) * 0.55
    expect(blades).toBeGreaterThan(0)
    expect(RIM).toBeGreaterThan(blades)
  })

  it('a thing works out the edge of its snow only where that edge may reach, however it is torn', () => {
    const m = withWeather(createSceneUniforms(), new MeshLambertMaterial())
    const shader = { uniforms: {}, vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader }
    m.onBeforeCompile(shader as never, null as never)
    const code = shader.fragmentShader
    const number = (at: RegExp) => Number(at.exec(code)?.[1])
    // (the noise is half a unit either way)
    const most =
      0.5 * (number(/vGIWorld\.y \* 1\.7\) \* vec3\(([\d.]+)/) + number(/vGIWorld\.y \* 5\.0\) \* vec3\(([\d.]+)/)) * number(/ragged \* ([\d.]+) - from/)
    expect(number(/#define TORN_MOST ([\d.]+)/)).toBeGreaterThanOrEqual(most - 1e-9)
    // (nothing is drawn of it further out than its shade, its own soft edge least of all)
    const edges = [...code.matchAll(/\bedge = ([\d.]+)/g)].map((e) => Number(e[1]))
    expect(edges.length).toBeGreaterThan(1)
    expect(Math.max(...edges)).toBeLessThanOrEqual(0.22)
    expect(code).toContain('snowUp + TORN_MOST * tear - from - 0.04 > -0.22')
    expect(code).toContain('smoothstep(-0.22, -0.06, within)')
  })

  it('snow is lit by its own slope: differences between pixels draw a dashed line along a crest', () => {
    expect(GROUND_SNOW).not.toMatch(/dFd[xy]/)
    expect(GROUND_SNOW).not.toContain('drawnRelief')
    expect(GROUND_NORMALS).toContain('uDetailBump * (1.0 - snowFactor)')
  })
})
