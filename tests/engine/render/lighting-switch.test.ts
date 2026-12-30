import { MeshStandardMaterial, PCFShadowMap, Quaternion, Scene, ShaderChunk, Texture, Vector3, type WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { landParams } from '../../../src/engine/render/look'
import { SceneLighting } from '../../../src/engine/render/SceneLighting'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { QUALITY_PRESETS } from '../../../src/engine/session/settings'

function setup() {
  const cfg = EngineConfigSchema.parse({})
  cfg.light.dayCycle = true
  cfg.light.time = 12
  const scene = new Scene()
  const renderer = {
    shadowMap: { enabled: false, type: PCFShadowMap },
    toneMapping: 0,
    toneMappingExposure: 1,
    capabilities: { isWebGL2: true },
    extensions: { has: () => false },
  } as unknown as WebGLRenderer
  const lighting = new SceneLighting(createSceneUniforms(), scene, renderer, cfg)
  return { cfg, scene, renderer, lighting }
}

describe('settings changed while playing', () => {
  let chunk = ''
  beforeEach(() => void (chunk = ShaderChunk.shadowmap_pars_fragment))
  afterEach(() => void (ShaderChunk.shadowmap_pars_fragment = chunk))

  it('Low draws the same water as High, so what is left on it shows', () => {
    const cfg = EngineConfigSchema.parse({})
    expect(Object.keys(QUALITY_PRESETS.low)).not.toContain('render.terrain.style')
    expect(landParams(cfg.render.terrain)).not.toBeNull()
  })

  it('the water stops mirroring the sky once the quality goes to Low', () => {
    const { cfg, lighting } = setup()
    const water = new MeshStandardMaterial()
    water.envMap = new Texture() // the sky High drew at noon (`skyReflection`)
    cfg.render.water.reflections = false
    cfg.style.postfx = false
    cfg.fx.pipeline = 'classic'
    cfg.light.time = 23
    lighting.applyConfig()
    lighting.resetReflections()
    const cull = { x: 0, y: 0, z: 0, fx: 0, fz: -1, halfW: 10, halfH: 10, pitch: 0.7, curvature: 0, margin: 4 }
    for (let i = 0; i < 3; i++)
      lighting.update({ dt: 1, cull, target: new Vector3(), cameraQuat: new Quaternion(), pipeline: 'none', hdr: null, waterMaterial: water })
    expect(water.envMap).toBeNull()
  })
})
