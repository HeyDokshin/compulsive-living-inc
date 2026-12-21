import { BufferAttribute, BufferGeometry, InstancedMesh, MeshBasicMaterial } from 'three'
import { describe, expect, it } from 'vitest'
import { castByCopy, joinCopy } from '../../../src/engine/render/shadowCopy'

/** `triangles` triangles in a row, `at` blocks up. */
function strip(triangles: number, at: number, uv = true): BufferGeometry {
  const g = new BufferGeometry()
  const p = new Float32Array(triangles * 9).fill(at)
  g.setAttribute('position', new BufferAttribute(p, 3))
  if (uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(triangles * 6), 2))
  g.setIndex([...Array(triangles * 3).keys()])
  return g
}

describe('a shadow cast by the light copy', () => {
  it('keeps both in one geometry: the rich one is drawn', () => {
    const g = joinCopy(strip(10, 1), strip(2, 5))!
    expect(g.drawRange).toEqual({ start: 0, count: 30 })
    expect(g.index!.count).toBe(36)
    // the copy's triangles point at the copy's corners
    expect(g.attributes.position!.getY(g.index!.getX(30))).toBe(5)
    expect(g.attributes.position!.getY(g.index!.getX(29))).toBe(1)
  })

  it('takes the copy for the shadow pass alone', () => {
    const g = joinCopy(strip(10, 1), strip(2, 5))!
    const mesh = new InstancedMesh(g, new MeshBasicMaterial(), 1)
    castByCopy(mesh)
    const args = [null, null, null, null, null, null, null] as unknown as Parameters<typeof mesh.onBeforeShadow>
    mesh.onBeforeShadow(...args)
    expect(g.drawRange).toEqual({ start: 30, count: 6 })
    mesh.onAfterShadow(...args)
    expect(g.drawRange).toEqual({ start: 0, count: 30 })
  })

  it('leaves alone what does not match', () => {
    expect(joinCopy(strip(10, 1), strip(2, 5, false))).toBeNull()
  })
})
