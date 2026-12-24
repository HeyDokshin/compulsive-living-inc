import { MeshPhysicalMaterial, ShaderLib, type Mesh, type WebGLRenderer } from 'three'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { Registry } from '../../../src/engine/registry/Registry'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

describe('optical finishes', () => {
  const models = new Registry('models', ModelDefSchema)
  let lib: ModelLibrary
  const parts = (kind: string) => lib.createVoxel('test:' + kind, { weather: true }).children[0] as Mesh
  /** The fragment shader of a finish as its material patches it. */
  const fragment = (material: MeshPhysicalMaterial) => {
    const shader = { ...ShaderLib.physical, uniforms: {} } as Parameters<typeof material.onBeforeCompile>[0]
    material.onBeforeCompile(shader, {} as WebGLRenderer)
    return shader.fragmentShader
  }
  const at = [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 2 },
  ]

  beforeAll(async () => {
    for (const kind of ['metal', 'glass', 'glaze']) {
      models.register(
        ModelDefSchema.parse({ id: 'test:' + kind, style: 'blocks', layers: [['a']], scale: 1, palette: { a: '#899d9f' }, opticalFinish: { kind } }),
        'test',
      )
    }
    lib = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
    await lib.preload(models.all().map((d) => d.id))
  })
  afterAll(() => lib.dispose())

  it('draws glass see-through, without a shadow, sorted by depth, and no other finish so', () => {
    const glass = parts('glass')
    expect(glass.material).toMatchObject({ transparent: true, depthWrite: false, depthTest: true })
    expect(glass.castShadow).toBe(false)
    expect(lib.needsDepthSort('test:glass')).toBe(true)
    expect(lib.needsDepthSort('test:metal')).toBe(false)
  })

  it('keeps many glass props in individual draws', () => {
    const grouped = lib.createInstanced('test:glass', at)
    try {
      expect(grouped.children.map((o) => [o.type, o.position.z])).toEqual([
        ['Mesh', 0],
        ['Mesh', 2],
      ])
    } finally {
      grouped.userData.dispose()
    }
  })

  it('keeps still glass props in individual draws too', async () => {
    const still = lib.createStill(at.map((p) => ({ ...p, model: 'test:glass' })))
    try {
      await expect.poll(() => still.children.length).toBe(2)
      expect(still.children.map((o) => o.position.z)).toEqual([0, 2])
    } finally {
      still.userData.dispose()
    }
  })

  it('shows in full what the glass mirrors, however clear the glass: it is not thinned with it', () => {
    const shader = fragment(parts('glass').material as MeshPhysicalMaterial)
    expect(shader).toContain('outgoingLight - totalSpecular')
    expect(shader).toContain('float mirrored')
  })

  it('lights metal as a finish of its own, scratched and wet in the rain', () => {
    const metal = parts('metal')
    expect(metal.geometry.hasAttribute('scratchPosition')).toBe(true)
    expect(metal.material).toBeInstanceOf(MeshPhysicalMaterial)
    const shader = fragment(metal.material as MeshPhysicalMaterial)
    expect(shader).toContain('fwidth(phase)')
    expect(shader).toContain('float thingWet')
  })

  it('gives a glaze its clear coat', () => {
    expect(parts('glaze').material).toMatchObject({ clearcoat: 0.95, clearcoatRoughness: 0.105, roughness: 0.48 })
  })
})
