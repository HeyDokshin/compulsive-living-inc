import { BoxGeometry, DataTexture, HalfFloatType, Mesh, MeshBasicMaterial, Scene, ShaderMaterial, WebGLRenderTarget } from 'three'
import { describe, expect, it } from 'vitest'
import { sceneMemory, targetInfo } from '../../../src/engine/render/renderStats'

describe('what the frame is drawn into', () => {
  it('names a target by its format, samples and depth, and estimates its size', () => {
    const hdr = new WebGLRenderTarget(1280, 720, { type: HalfFloatType, samples: 4, depthBuffer: true })
    hdr.texture.name = 'hdr'
    const info = targetInfo(hdr)
    expect(info).toMatchObject({ name: 'hdr', width: 1280, height: 720, format: 'RGBA16F+D', samples: 4 })
    // 8 bytes a pixel: four samples and the resolved picture, and four samples of 4-byte depth
    expect(info.mb).toBeCloseTo((1280 * 720 * (8 * 5 + 4 * 4)) / 1048576, 1)
    const plain = targetInfo(new WebGLRenderTarget(256, 256, { depthBuffer: false }))
    expect(plain).toMatchObject({ name: 'target', format: 'RGBA8', samples: 0, mb: 0.25 })
    const two = targetInfo(new WebGLRenderTarget(256, 256, { depthBuffer: false, count: 2 }))
    expect(two).toMatchObject({ format: 'RGBA8×2', mb: 0.5 })
  })
})

describe("the scene's memory (an estimate)", () => {
  it('counts each picture and each geometry once, wherever they are used', () => {
    const scene = new Scene()
    const map = new DataTexture(new Uint8Array(64 * 64 * 4), 64, 64)
    const lut = new DataTexture(new Uint8Array(16 * 16 * 4), 16, 16)
    const box = new BoxGeometry(1, 1, 1)
    const target = new WebGLRenderTarget(512, 512)
    scene.add(new Mesh(box, new MeshBasicMaterial({ map })))
    scene.add(new Mesh(box, new MeshBasicMaterial({ map })))
    scene.add(new Mesh(box, [new MeshBasicMaterial({ map: target.texture }), new ShaderMaterial({ uniforms: { uLut: { value: lut }, uMap: { value: map } } })]))
    const m = sceneMemory(scene)
    // the target's picture is counted with the buffers, not here
    expect(m.textures).toBe(2)
    expect(m.textureBytes).toBe(64 * 64 * 4 + 16 * 16 * 4)
    expect(m.geometries).toBe(1)
    // 24 vertices: position and normal (3 floats each), uv (2 floats), and 36 indices of 2 bytes
    expect(m.geometryBytes).toBe(24 * 8 * 4 + 36 * 2)
    // a second walk gives the same (nothing is remembered between walks)
    expect(sceneMemory(scene)).toEqual(m)
  })
})
