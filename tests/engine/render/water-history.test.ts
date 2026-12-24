import { describe, expect, it } from 'vitest'
import { DepthTexture, NearestFilter, PerspectiveCamera, WebGLRenderTarget, type WebGLRenderer } from 'three'
import { WaterHistory, reflections } from '../../../src/engine/render/WaterHistory'

describe('what the water reflected a frame ago', () => {
  it('invalidates reflection history on a resize, room change or disposal', () => {
    const pass = new WaterHistory(new PerspectiveCamera())
    const input = new WebGLRenderTarget(64, 32)
    const renderer = { setRenderTarget: () => {}, render: () => {} } as unknown as WebGLRenderer
    pass.setDepthTexture(new DepthTexture(64, 32))
    pass.setSize(64, 32)
    pass.render(renderer, input)
    expect(reflections.uSceneReflection.value).toBe(1)
    expect((reflections.uPreviousScene.value?.image as { width: number } | undefined)?.width).toBe(32)
    expect(reflections.uPreviousScene.value?.minFilter).toBe(NearestFilter)
    expect(reflections.uPreviousScene.value?.magFilter).toBe(NearestFilter)
    pass.setSize(100, 100)
    expect(reflections.uPreviousScene.value).toBeNull()
    pass.render(renderer, input)
    pass.resetHistory()
    expect(reflections.uSceneReflection.value).toBe(0)
    pass.render(renderer, input)
    pass.dispose()
    expect(reflections.uPreviousScene.value).toBeNull()
    input.dispose()
  })
})
