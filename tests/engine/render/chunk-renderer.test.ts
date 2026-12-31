import {
  type BufferAttribute,
  BufferGeometry,
  DataTexture,
  DirectionalLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  Sphere,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three'
import { describe, expect, it, vi } from 'vitest'
import { ChunkRenderer } from '../../../src/engine/render/ChunkRenderer'
import { WaterOptics } from '../../../src/engine/render/WaterOptics'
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

  it('the ground keeps no copy of what the graphics card has, the water only what tells whether it is in view (Ultra)', () => {
    const world = new VoxelWorld(new BlockPalette())
    world.reset(1, 1, 16)
    const uniforms = createSceneUniforms()
    const cr = new ChunkRenderer(uniforms, world, { texture: null, table: {}, tableVersion: 1 } as never, {} as never)
    const floats = (size: number) => new Float32Array(3 * size)
    const buffers = {
      position: new Float32Array([0, 0, 0, 0, 0, 8, 8, 0, 0]),
      normal: floats(3),
      uv: floats(2),
      tile: floats(4),
      color: floats(3),
      wetness: floats(2),
      index: new Uint32Array([0, 1, 2]),
    }
    type Replace = (old: undefined, buf: typeof buffers, mat: unknown, cx: number, cz: number) => Mesh
    const make = (mat: unknown) => (cr as unknown as { replace: Replace }).replace(undefined, buffers, mat, 0, 0)
    const land = make(cr.ground).geometry
    const water = make(cr.water).geometry
    /** What still has its numbers once all of it is on the graphics card. */
    const kept = (geo: BufferGeometry) => {
      const all = { ...geo.attributes, index: geo.index! } as Record<string, BufferAttribute>
      for (const a of Object.values(all)) a.onUploadCallback()
      return Object.keys(all).filter((name) => all[name]!.array)
    }
    expect(kept(land)).toEqual([])
    expect(kept(water).sort()).toEqual(['index', 'position'])

    // the level is raised to Ultra after the island was drawn: the water is looked for only now
    const scene = new Scene().add(cr.group)
    const camera = new PerspectiveCamera(30, 1, 0.4, 200)
    camera.position.set(4, 20, 4.01)
    camera.lookAt(4, 0, 4)
    let target: WebGLRenderTarget | null = null
    const renderer = { getRenderTarget: () => target, setRenderTarget: (t: typeof target) => (target = t), clear() {}, render() {} }
    const optics = new WaterOptics(uniforms.waterOptics, scene, camera, cr.water, uniforms.style)
    expect(optics.capture(renderer as unknown as WebGLRenderer, 64, 64)).toBe(true)
  })
})
