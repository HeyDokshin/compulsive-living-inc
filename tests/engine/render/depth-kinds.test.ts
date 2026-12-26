import { readFileSync } from 'node:fs'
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
  it('of the land casts its cliffs from inside the hill: no lit strip along the foot when the sun is behind', () => {
    const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial())
    castAs(mesh, 'land')
    const shader = { vertexShader: '#include <begin_vertex>' }
    mesh.customDepthMaterial!.onBeforeCompile(shader as never, null as never)
    const inside = Number(/normal \* ([\d.]+)/.exec(shader.vertexShader)?.[1])
    const lighting = readFileSync('src/engine/render/SceneLighting.ts', 'utf8')
    const bias = Number(/sun\.shadow\.bias = -([\d.]+)/.exec(lighting)?.[1]) * Number(/s\.far = (\d+)/.exec(lighting)?.[1])
    expect(bias).toBeGreaterThan(0)
    expect(inside).toBeGreaterThan(bias)
    expect(inside, 'the edge of the shadow does not move so far that one sees it').toBeLessThan(0.3)
  })
  it('leave what its picture cuts out to three: its shadow has the holes too', () => {
    const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial({ alphaTest: 0.5 }))
    castAs(mesh, 'instanced')
    expect(mesh.customDepthMaterial).toBeUndefined()
  })
})
