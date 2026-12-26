import { Registry } from '../../../src/engine/registry/Registry'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { Scene, InstancedMesh, BufferGeometry, type Mesh, MeshLambertMaterial } from 'three'
import { setFurBudget } from '../../../src/engine/render/furLod'
import { describe, expect, it, vi } from 'vitest'
import { isFarCharacter, LOD_MIN_TRIANGLES, TINY_NO_SHADOW_PARTS, TREE_LOD_DISTANCE, lodFurShells, lodReach, useLodMesh } from '../../../src/engine/render/lod'
import { ghostOpacity } from '../../../src/engine/render/ghost'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

describe('less of a thing is drawn the farther it stands', () => {
  it('keeps full fur shells up close, thins at medium distance, and drops them far away', () => {
    expect(lodFurShells(6, 0)).toBe(6)
    expect(lodFurShells(6, 8)).toBe(6)
    expect(lodFurShells(6, 10)).toBe(4)
    expect(lodFurShells(6, 12)).toBe(2)
    expect(lodFurShells(6, 16.5)).toBe(1)
    expect(lodFurShells(6, 18)).toBe(0)
    expect(lodFurShells(6, 40)).toBe(0)
  })

  it('rich things stay rich nearer by as the view draws back, and none do in a view of the whole wood', () => {
    expect(lodReach(18, 260, 85, 170)).toBe(18)
    expect(lodReach(18, 127.5, 85, 170)).toBe(9)
    expect(lodReach(18, 80, 85, 170)).toBe(0)
    // light copies only, where the quality level says so
    expect(lodReach(0, 260, 85, 170)).toBe(0)
  })

  it('thins monotonically without a hard step through either transition', () => {
    for (const n of [2, 8, 14, 32]) {
      let prev = n
      for (let i = 0; i <= 1900; i++) {
        const next = lodFurShells(n, i / 100)
        expect(next).toBeLessThanOrEqual(prev)
        expect(prev - next).toBeLessThan(0.12)
        prev = next
      }
      expect(prev).toBe(0)
    }
  })
  it('keeps layer coverage local to each rig, with no repeat upload at rest', () => {
    const geo = new BufferGeometry(),
      mat = new MeshLambertMaterial()
    const a = new InstancedMesh(geo, mat, 14),
      b = new InstancedMesh(geo, mat, 14)
    setFurBudget(a, 14)
    setFurBudget(b, 2.25)
    expect(a.count).toBe(14)
    expect(b.count).toBe(3)
    expect(b.instanceColor!.getX(2)).toBe(0.25)
    expect(b.instanceColor!.getY(2)).toBe(1)
    expect(a.instanceColor!.getY(0)).toBeCloseTo(1 / 14)
    const v = b.instanceColor!.version
    b.count = 14
    setFurBudget(b, 2.25)
    expect(b.count).toBe(3)
    expect(b.instanceColor!.version).toBe(v)
    setFurBudget(b, 2.00001)
    const h = b.instanceColor!.getY(1)
    setFurBudget(b, 2)
    expect(b.instanceColor!.getY(1)).toBeCloseTo(h, 4)
    setFurBudget(b, 0)
    expect(b.visible).toBe(false)
    setFurBudget(b, 32)
    expect(b.count).toBe(14)
    expect(b.visible).toBe(true)
    a.dispose()
    b.dispose()
    mat.dispose()
    geo.dispose()
  })
  it('keeps a tree in one batch while the focus oscillates at the boundary', () => {
    let far = false
    for (const d of [18.05, 17.8, 18.3, 17.9]) far = useLodMesh(d, 18, far)
    expect(far).toBe(false)
    far = useLodMesh(19, 18, far)
    expect(far).toBe(true)
    expect(useLodMesh(17.9, 18, far)).toBe(true)
    expect(useLodMesh(17, 18, far)).toBe(false)
    expect(useLodMesh(0.01, 0, false)).toBe(true)
  })

  it('finds a late fur part and retains its distance limit across a cache cleanup', async () => {
    const uniforms = createSceneUniforms()
    const models = new Registry('models', ModelDefSchema)
    const rigs = new Registry('rigs', RigDefSchema)
    models.register(
      ModelDefSchema.parse({
        id: 'test:coat',
        layers: [
          ['aa', 'aa'],
          ['aa', 'aa'],
        ],
        palette: { a: '#ffc088' },
        fur: { keys: { a: 1 } },
      }),
      'test',
    )
    rigs.register(RigDefSchema.parse({ id: 'test:pet', round: {}, parts: [{ name: 'body', model: 'test:coat', pivot: [0, 0, 0], at: [0, 0, 0] }] }), 'test')
    const lib = new ModelLibrary(uniforms, models, rigs)
    try {
      const root = lib.createRig('test:pet')
      new Scene().add(root)
      root.userData.furShells = []
      // the part is loaded a moment later, and with it the list cached too early is forgotten
      await vi.waitFor(() => expect(root.userData.furShells).toBeUndefined())
      const m = root.getObjectByName('body')!.children.find((o) => o.userData.fur) as InstancedMesh
      // (what drops the body out of the picture drops its fur as well)
      const body = root.getObjectByName('body')!.children.find((o) => !o.userData.fur) as Mesh
      expect(m.boundingSphere).toBe(body.geometry.boundingSphere)
      expect(m.boundingSphere!.radius).toBeGreaterThan(0)
      expect(m.frustumCulled).toBe(body.frustumCulled)
      lib.updateFur(10)
      setFurBudget(m, 2)
      for (let i = 1; i < 60; i++) lib.updateFur(10)
      expect(m.count).toBe(2)
      lib.look.maxShells = 2
      lib.updateFur(10)
      expect(lib.currentFurShells).toBe(2)
    } finally {
      lib.dispose()
    }
  })

  it('respects low maxShells and zero shells', () => {
    expect(lodFurShells(0, 2)).toBe(0)
    expect(lodFurShells(1, 14)).toBe(1)
  })

  it('switches instanced meshes to coarse LOD past the threshold', () => {
    expect(useLodMesh(0)).toBe(false)
    expect(useLodMesh(TREE_LOD_DISTANCE)).toBe(false)
    expect(useLodMesh(TREE_LOD_DISTANCE + 0.1)).toBe(true)
    expect(LOD_MIN_TRIANGLES).toBeGreaterThan(500)
  })

  it('skips directional shadows only on tiny accessory slots', () => {
    expect(TINY_NO_SHADOW_PARTS.has('glasses')).toBe(true)
    expect(TINY_NO_SHADOW_PARTS.has('neck')).toBe(true)
    expect(TINY_NO_SHADOW_PARTS.has('head')).toBe(false)
    expect(TINY_NO_SHADOW_PARTS.has('body')).toBe(false)
    expect(TINY_NO_SHADOW_PARTS.has('outer')).toBe(false)
  })
})

describe('the silhouette of who is hidden', () => {
  it('covers as much of the picture whichever space it is blended in', () => {
    expect(ghostOpacity(0.5, false)).toBe(0.5)
    // white over a dark lawn (sRGB 0.3): the same step in display values when blended in linear light
    const lin = (v: number) => v ** 2.2
    const shown = (1 - ghostOpacity(0.5, true)) * lin(0.3) + ghostOpacity(0.5, true) * 1
    expect(shown ** (1 / 2.2)).toBeLessThan(0.65)
    expect(shown ** (1 / 2.2)).toBeGreaterThan(0.5)
  })

  it('is nothing at 0 and full at 1', () => {
    expect(ghostOpacity(0, true)).toBe(0)
    expect(ghostOpacity(1, true)).toBe(1)
  })
})

describe('characters from afar', () => {
  it('are close up near the camera even where quick graphics draw everything as light copies', () => {
    expect(isFarCharacter(3, 0)).toBe(false)
    expect(isFarCharacter(13, 0)).toBe(true)
    // further off where light copies begin further off
    expect(isFarCharacter(13, 18)).toBe(false)
    expect(isFarCharacter(19, 18)).toBe(true)
  })
})
