import { expect, it } from 'vitest'
import { Color, MeshStandardMaterial } from 'three'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { applyWaterLook } from '../../../src/engine/render/look'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

it('gives the water what the config says of its sparks, its end in the sky and the rain on it', () => {
  const uniforms = createSceneUniforms()
  const { water } = EngineConfigSchema.parse({ render: { water: { glints: 7, sheen: 0.4, horizonMix: 0.3, horizonSoft: 0.2, rainRings: 0.6 } } }).render
  applyWaterLook(uniforms, water, new MeshStandardMaterial(), new Color())
  expect(uniforms.water.uGlints.value).toBe(7)
  expect(uniforms.water.uSheen.value).toBe(0.4)
  expect(uniforms.water.uSeaEnd.value.toArray()).toEqual([0.3, 0.2])
  expect(uniforms.water.uRainRings.value).toBe(0.6)
})
