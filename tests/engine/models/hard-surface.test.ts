import { ShaderLib, type BufferGeometry, type Material, type Mesh, type WebGLRenderer } from 'three'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { mergeStill } from '../../../src/engine/models/still'
import { Registry } from '../../../src/engine/registry/Registry'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

describe('surfaces mapped by palette through the model library', () => {
  let lib: ModelLibrary
  const model = () => lib.createVoxel('test:material_sample', { palette: { w: '#9a5151' } }).children[0] as Mesh<BufferGeometry, Material>
  /** The same model without surface detail, and with it. */
  let plain: ReturnType<typeof model>
  let detail: ReturnType<typeof model>

  beforeAll(async () => {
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
    lib = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
    await lib.preload(['test:material_sample'])
    plain = model()
    lib.surfaceDetail = true
    detail = model()
  })
  afterAll(() => lib.dispose())

  it('tags each surface, without changing shape or recoloring', () => {
    expect(new Set(detail.geometry.getAttribute('hardSurface').array)).toEqual(new Set([0, 1, 2, 4]))
    expect(plain.geometry.hasAttribute('hardSurface')).toBe(false)
    for (const name of ['position', 'normal', 'color', 'glow']) {
      expect(detail.geometry.getAttribute(name).array).toEqual(plain.geometry.getAttribute(name).array)
    }
    expect(detail.geometry.index?.array).toEqual(plain.geometry.index?.array)
  })

  it('draws the detail with a program of its own', () => {
    expect(detail.material.customProgramCacheKey()).not.toBe(plain.material.customProgramCacheKey())
    const shader = { ...ShaderLib.lambert, uniforms: {} } as Parameters<Material['onBeforeCompile']>[0]
    detail.material.onBeforeCompile(shader, {} as WebGLRenderer)
    expect(shader.vertexShader).toContain('vRimDistance=rimDistance')
    // (defined and asked in one place: every call more would be the whole of all the surfaces again)
    expect(shader.fragmentShader.split('hardSurfaceDetail(')).toHaveLength(3)
    expect(shader.fragmentShader).toContain('surfaceLit * (surfaceSlope')
    // (the light's way costs one look more, not two)
    expect(shader.fragmentShader).toContain('surfaceLooks = 2')
    expect(shader.fragmentShader).not.toContain('surfaceLooks = 3')
    // a face of one point (some of a boulder's) has no pixel size: divided by it is not a number, and the glow of the
    // picture spreads that one point over all of it
    expect(shader.fragmentShader).not.toMatch(/\/\s*surfacePx/)
    expect(shader.fragmentShader).toContain('vGlow')
  })

  it('keeps where the surface was in the model when things are merged into one', () => {
    const merged = mergeStill([{ geo: detail.geometry, at: { x: 10, y: 0, z: 1, rotY: Math.PI / 2 }, scale: 0.125 }])
    try {
      expect(merged.getAttribute('position').array).not.toEqual(detail.geometry.getAttribute('position').array)
      // (in sixteenths of a block: two to this model's voxel)
      expect([...merged.getAttribute('surfacePosition').array]).toEqual([...detail.geometry.getAttribute('position').array].map((v) => v * 2))
      expect(merged.getAttribute('surfaceNormal').array).toEqual(detail.geometry.getAttribute('normal').array)
    } finally {
      merged.dispose()
    }
  })

  it('goes back to the plain material when the detail is turned off', () => {
    lib.surfaceDetail = false
    try {
      expect(model().material).toBe(plain.material)
    } finally {
      lib.surfaceDetail = true
    }
  })
})
