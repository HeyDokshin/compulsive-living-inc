import { MeshStandardMaterial, PCFShadowMap, Quaternion, Scene, ShaderChunk, Vector3, type WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { SceneLighting } from '../../../src/engine/render/SceneLighting'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { shIrradiance } from '../../../src/engine/render/skyLight'

/** The lights of a scene at noon with one lamp allowed, and a frame of them. */
function setup() {
  const cfg = EngineConfigSchema.parse({})
  cfg.light.dayCycle = true
  cfg.light.time = 12
  cfg.fx.pipeline = 'hdr'
  cfg.fx.sky.enabled = true
  cfg.render.water.reflections = false
  cfg.render.lamps.lights = 1
  cfg.render.lamps.shadows = 1
  const renderer = {
    shadowMap: { enabled: false, type: PCFShadowMap },
    toneMapping: 0,
    toneMappingExposure: 1,
    capabilities: { isWebGL2: false },
    extensions: { has: () => false },
  } as unknown as WebGLRenderer
  const lighting = new SceneLighting(createSceneUniforms(), new Scene(), renderer, cfg)
  lighting.applyConfig()
  const waterMaterial = new MeshStandardMaterial()
  const target = new Vector3(0, 0, 0)
  const cameraQuat = new Quaternion()
  const cull = { x: 0, y: 0, z: 0, fx: 0, fz: -1, halfW: 10, halfH: 10, pitch: 0.7, curvature: 0, margin: 4 }
  const frame = () => lighting.update({ dt: 0, cull, target, cameraQuat, pipeline: 'hdr', hdr: null, waterMaterial })
  return { cfg, lighting, frame, waterMaterial }
}

describe('the lighting of a scene', () => {
  // SceneLighting writes soft shadows into three's own shader chunk, which every file of the worker shares
  let shadowChunk = ''
  beforeEach(() => {
    shadowChunk = ShaderChunk.shadowmap_pars_fragment
  })
  afterEach(() => {
    ShaderChunk.shadowmap_pars_fragment = shadowChunk
  })

  it('lights the open air from the sky, and works the sky out again only when it has changed', () => {
    const { cfg, lighting, frame, waterMaterial } = setup()
    frame()
    expect(lighting.probe.intensity).toBe(1)
    const fromAbove = shIrradiance(new Float32Array(lighting.probe.sh.coefficients.flatMap((v) => [v.x, v.y, v.z])), 0, 1, 0)
    expect(fromAbove[1]).toBeGreaterThan(0)

    // The same sky again: the probe is not worked out anew (what was written into it stays)…
    const first = lighting.probe.sh.coefficients[0]!
    const was = first.x
    first.x = 99
    frame()
    expect(first.x).toBe(99)
    // …and another hour's sky is
    cfg.light.time = 18.5
    frame()
    expect(first.x).not.toBe(99)
    expect(first.x).not.toBe(was)

    lighting.dispose()
    waterMaterial.dispose()
  })

  it('gives a room its bulb, and frees the bulb’s shadow map when the camera is back in the open', () => {
    const { lighting, frame, waterMaterial } = setup()
    frame()
    lighting.outdoors = false
    lighting.lamps.add(1, 2, 3, 1, 0.8, 0.5, 2, 6)
    frame()
    expect(lighting.bulbs).toHaveLength(1)
    let shadowDisposed = 0
    ;(lighting.bulbs[0]!.shadow as unknown as { map: { dispose: () => void } | null }).map = { dispose: () => shadowDisposed++ }

    lighting.outdoors = true
    frame()
    expect(shadowDisposed).toBe(1)
    expect(lighting.bulbs[0]!.visible).toBe(false)

    lighting.dispose()
    waterMaterial.dispose()
    expect(lighting.bulbs).toHaveLength(0)
  })
})
