import { BoxGeometry, InstancedMesh, Mesh, MeshBasicMaterial } from 'three'
import { describe, expect, it } from 'vitest'
import { castAs } from '../../../src/engine/render/depthKinds'

describe('the depth materials of shadow casters', () => {
  it('are one a kind of mesh, shared, and never the same for two kinds (the program would be made anew at every change)', () => {
    const cast = (kind: Parameters<typeof castAs>[1]) => {
      const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 1)
      castAs(mesh, kind)
      return mesh.customDepthMaterial!
    }
    expect(cast('instanced')).toBe(cast('instanced'))
    expect(new Set([cast('instanced'), cast('tinted'), cast('skinned')]).size).toBe(3)
    expect(cast('skinned').userData.shared).toBe(true) // whoever is released does not free it for the others
  })
  it('leave what its picture cuts out to three: its shadow has the holes too', () => {
    const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial({ alphaTest: 0.5 }))
    castAs(mesh, 'instanced')
    expect(mesh.customDepthMaterial).toBeUndefined()
  })
})
