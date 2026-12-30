import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AtlasDetail } from '../../../src/engine/render/AtlasDetail'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const S = { bias: 1, max: 128, fade: 0.1 }

describe('close-up detail of blocks after the atlas was rebuilt', () => {
  beforeEach(() => {
    const g = { drawImage: () => {}, putImageData: () => {} }
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => g }) })
    vi.stubGlobal(
      'ImageData',
      vi.fn(function () {}),
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  it('comes back at the same zoom', async () => {
    const u = createSceneUniforms()
    const atlas = { plan: { size: 64, cols: 2, tiles: ['a'] }, canvas: {} }
    const materials = { render: async (_: string, n: number) => new Uint8Array(n * n * 4) }
    const d = new AtlasDetail(u, atlas as never, materials as never, () => ({ material: 'm', materialFrom: 32 }) as never)
    const frames = async () => {
      for (let i = 0; i < 20; i++) {
        d.update(64, S, 0.05)
        await new Promise((r) => setTimeout(r))
      }
    }
    d.invalidate()
    await frames()
    expect(u.detail.uDetail.value).not.toBeNull() // (control: it is there at first)
    d.invalidate() // the atlas was rebuilt, the camera has not moved
    await frames()
    expect(u.detail.uDetail.value).not.toBeNull()
  })
})
