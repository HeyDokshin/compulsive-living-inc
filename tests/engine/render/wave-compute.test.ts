import { describe, expect, it } from 'vitest'
import { WAVE_STEP_WGSL, waveDevice } from '../../../src/engine/render/webgpu/WaterWavesGpu'
import { WAVE_STEP_GLSL } from '../../../src/engine/render/LocalWaterWaves'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'

describe('the experimental WebGPU step of the ripples', () => {
  it('is off unless asked for', () => {
    expect(EngineConfigSchema.parse({}).render.water.waveCompute).toBe('webgl')
  })

  it('where the browser has no WebGPU there is no device, and nothing is thrown', async () => {
    expect('gpu' in globalThis.navigator).toBe(false)
    await expect(waveDevice()).resolves.toBeNull()
  })

  it('a browser that refuses a device gives none either', async () => {
    const navigator = globalThis.navigator as { gpu?: unknown }
    try {
      navigator.gpu = { requestAdapter: () => Promise.resolve(null) }
      await expect(waveDevice()).resolves.toBeNull()
      navigator.gpu = { requestAdapter: () => Promise.reject(new Error('blocked')) }
      await expect(waveDevice()).resolves.toBeNull()
      navigator.gpu = { requestAdapter: () => Promise.resolve({ requestDevice: () => Promise.reject(new Error('no')) }) }
      await expect(waveDevice()).resolves.toBeNull()
    } finally {
      delete navigator.gpu
    }
  })

  it('its shader carries the same numbers as the WebGL step', () => {
    // every constant of the sum, as each language writes it
    for (const n of ['.52', '-32.', '.046', '.965', '.55', '.24', '.13', '.22', '.99', '.7', '-6.', '.35', '.65', '1.65', '10.']) {
      expect(WAVE_STEP_GLSL, n).toContain(n)
      expect(WAVE_STEP_WGSL, n).toContain(n)
    }
  })
})
