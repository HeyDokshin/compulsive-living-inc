import { ShaderLib, type BufferGeometry, type Material, type Mesh, type WebGLRenderer } from 'three'
import { expect, it } from 'vitest'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { mergeStill } from '../../../src/engine/models/still'
import { Registry } from '../../../src/engine/registry/Registry'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

it('maps surfaces by palette through the model library without changing shape or recoloring', async () => {
  const models = new Registry('models', ModelDefSchema)
  models.register(
    {
      id: 'test:material_sample',
      style: 'blocks',
      scale: 0.125,
      palette: { w: '#cba881', h: '#8f6d4a', s: '#b8b4ac', g: '#ffe9a8' },
      surface: { w: 'wood-x', h: 'wood-y', s: 'stone' },
      glow: { g: 1 },
      layers: [['whsg']],
    },
    'test',
  )
  const lib = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
  try {
    await lib.preload(['test:material_sample'])
    const model = () => lib.createVoxel('test:material_sample', { palette: { w: '#9a5151' } }).children[0] as Mesh<BufferGeometry, Material>
    const plain = model()
    lib.surfaceDetail = true
    const detail = model()
    expect(new Set(detail.geometry.getAttribute('hardSurface').array)).toEqual(new Set([0, 1, 2, 4]))
    expect(plain.geometry.hasAttribute('hardSurface')).toBe(false)
    for (const name of ['position', 'normal', 'color', 'glow']) {
      expect(detail.geometry.getAttribute(name).array).toEqual(plain.geometry.getAttribute(name).array)
    }
    expect(detail.geometry.index?.array).toEqual(plain.geometry.index?.array)
    expect(detail.material.customProgramCacheKey()).not.toBe(plain.material.customProgramCacheKey())
    const shader = { ...ShaderLib.lambert, uniforms: {} } as Parameters<Material['onBeforeCompile']>[0]
    detail.material.onBeforeCompile(shader, {} as WebGLRenderer)
    expect(shader.vertexShader).toContain('vRimDistance=rimDistance')
    expect(shader.fragmentShader).toContain('hardSurfaceDetail(vSurfacePos')
    expect(shader.fragmentShader).toContain('dFdx(surfaceDetail.y)')
    expect(shader.fragmentShader).toContain('vGlow')
    const merged = mergeStill([{ geo: detail.geometry, at: { x: 10, y: 0, z: 1, rotY: Math.PI / 2 }, scale: 0.125 }])
    expect(merged.getAttribute('position').array).not.toEqual(detail.geometry.getAttribute('position').array)
    expect(merged.getAttribute('surfacePosition').array).toEqual(detail.geometry.getAttribute('position').array)
    expect(merged.getAttribute('surfaceNormal').array).toEqual(detail.geometry.getAttribute('normal').array)
    merged.dispose()
    lib.surfaceDetail = false
    expect(model().material).toBe(plain.material)
  } finally {
    lib.dispose()
  }
})
