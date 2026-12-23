import { MeshPhysicalMaterial, ShaderLib, type Mesh, type WebGLRenderer } from 'three'
import { expect, it } from 'vitest'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { Registry } from '../../../src/engine/registry/Registry'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

it('keeps glass props in individual depth-sorted draws and lights opaque finishes separately', async () => {
  const models = new Registry('models', ModelDefSchema)
  for (const kind of ['metal', 'glass', 'glaze']) {
    models.register(
      ModelDefSchema.parse({ id: 'test:' + kind, style: 'blocks', layers: [['a']], scale: 1, palette: { a: '#899d9f' }, opticalFinish: { kind } }),
      'test',
    )
  }
  const lib = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
  try {
    await lib.preload(models.all().map((d) => d.id))
    const parts = (kind: string) => lib.createVoxel('test:' + kind, { weather: true }).children[0] as Mesh
    const glass = parts('glass')
    expect(glass.material).toMatchObject({ transparent: true, depthWrite: false, depthTest: true })
    expect(glass.castShadow).toBe(false)
    expect(lib.needsDepthSort('test:glass')).toBe(true)
    expect(lib.needsDepthSort('test:metal')).toBe(false)
    const at = [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 2 },
    ]
    const grouped = lib.createInstanced('test:glass', at)
    expect(grouped.children.map((o) => [o.type, o.position.z])).toEqual([
      ['Mesh', 0],
      ['Mesh', 2],
    ])
    const still = lib.createStill(at.map((p) => ({ ...p, model: 'test:glass' })))
    await expect.poll(() => still.children.length).toBe(2)
    expect(still.children.map((o) => o.position.z)).toEqual([0, 2])
    still.userData.dispose()
    grouped.userData.dispose()
    // what the glass mirrors is seen in full, however clear the glass: it is not thinned with it
    const clear = glass.material as MeshPhysicalMaterial
    const glassShader = { ...ShaderLib.physical, uniforms: {} } as Parameters<typeof clear.onBeforeCompile>[0]
    clear.onBeforeCompile(glassShader, {} as WebGLRenderer)
    expect(glassShader.fragmentShader).toContain('outgoingLight - totalSpecular')
    expect(glassShader.fragmentShader).toContain('float mirrored')
    const metal = parts('metal')
    expect(metal.geometry.hasAttribute('scratchPosition')).toBe(true)
    expect(metal.material).toBeInstanceOf(MeshPhysicalMaterial)
    const mat = metal.material as MeshPhysicalMaterial
    const shader = { ...ShaderLib.physical, uniforms: {} } as Parameters<typeof mat.onBeforeCompile>[0]
    mat.onBeforeCompile(shader, {} as WebGLRenderer)
    expect(shader.fragmentShader).toContain('fwidth(phase)')
    expect(shader.fragmentShader).toContain('float thingWet')
    expect(parts('glaze').material).toMatchObject({ clearcoat: 0.95, clearcoatRoughness: 0.105, roughness: 0.48 })
  } finally {
    lib.dispose()
  }
})
