import { BufferGeometry, DataTexture, DirectionalLight, Mesh, Sphere, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { ChunkRenderer } from '../../../src/engine/render/ChunkRenderer'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { BlockPalette } from '../../../src/engine/world/BlockPalette'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'

describe('the chunks of an island and of a room', () => {
  it('a room draws with the island’s materials and does not free them when it is left', () => {
    const atlas = { texture: new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1) } as never
    const pool = { cancel: () => {}, request: () => {}, clear: () => {}, dispose: () => {} } as never
    const uniforms = createSceneUniforms()
    const island = new ChunkRenderer(uniforms, new VoxelWorld(), atlas, pool)
    const room = new ChunkRenderer(uniforms, new VoxelWorld(), atlas, pool, island)

    expect(room.opaqueMaterial).toBe(island.opaqueMaterial)
    expect(room.transparentMaterial).toBe(island.transparentMaterial)
    expect(room.roundMaterial).toBe(island.roundMaterial)
    expect(room.roundWaterMaterial).toBe(island.roundWaterMaterial)

    const sOpaque = vi.spyOn(island.opaqueMaterial, 'dispose')
    const sRound = vi.spyOn(island.roundMaterial, 'dispose')
    const sWater = vi.spyOn(island.roundWaterMaterial, 'dispose')

    room.dispose()
    expect(sOpaque).not.toHaveBeenCalled()
    expect(sRound).not.toHaveBeenCalled()
    expect(sWater).not.toHaveBeenCalled()

    island.dispose()
    expect(sOpaque).toHaveBeenCalledTimes(1)
    expect(sRound).toHaveBeenCalledTimes(1)
    expect(sWater).toHaveBeenCalledTimes(1)
    ;(atlas as { texture: { dispose: () => void } }).texture.dispose()
  })

  it('chunks outside what the sun’s shadow map covers cast no shadow', () => {
    const world = new VoxelWorld(new BlockPalette())
    world.reset(4, 4, 16)
    const stubAtlas = { texture: null, table: {}, tableVersion: 1 } as never
    const stubPool = { capacity: 1, stats: () => ({ workers: 0 }), mesh: () => Promise.resolve({}) } as never
    const cr = new ChunkRenderer(createSceneUniforms(), world, stubAtlas, stubPool)
    const chunk = (x: number) => {
      const mesh = new Mesh(new BufferGeometry(), cr.roundMaterial)
      mesh.geometry.boundingSphere = new Sphere(new Vector3(8, 8, 8), Math.hypot(8, 8, 8))
      mesh.position.set(x, 0, x)
      return mesh
    }
    const nearMesh = chunk(0)
    const farMesh = chunk(48)
    nearMesh.visible = true
    farMesh.visible = true
    nearMesh.castShadow = true
    farMesh.castShadow = true
    const meshesMap = (cr as unknown as { meshes: Map<number, { opaque?: InstanceType<typeof Mesh> }> }).meshes
    meshesMap.set(0, { opaque: nearMesh }) // chunk (0,0) center (8, 8, 8)
    meshesMap.set(15, { opaque: farMesh }) // chunk (3,3) center (56, 8, 56)

    const sun = new DirectionalLight()
    sun.castShadow = true
    sun.shadow.camera.left = sun.shadow.camera.bottom = -14
    sun.shadow.camera.right = sun.shadow.camera.top = 14
    sun.shadow.camera.near = 1
    sun.shadow.camera.far = 200
    sun.shadow.camera.updateProjectionMatrix()
    sun.target.position.set(8, 8, 8)
    sun.position.set(28, 48, 28)
    cr.cullShadows(sun)

    expect(nearMesh.castShadow).toBe(true)
    expect(farMesh.castShadow).toBe(false)
    cr.dispose()
  })
})
