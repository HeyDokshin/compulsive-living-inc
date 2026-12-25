import { Bone, BufferAttribute, BufferGeometry, Group, MeshBasicMaterial, Skeleton, SkinnedMesh } from 'three'
import { describe, expect, it } from 'vitest'
import { furAt, furGeometry, furShare, SkinFur } from '../../../src/engine/models/skinFur'

/** Two triangles: fur on the first, skin on the second. */
function skin() {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(18), 3))
  g.setAttribute('kindA', new BufferAttribute(Uint8Array.from([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, ...Array(12).fill(0)].map((v) => v * 255)), 4, true))
  g.setIndex([0, 1, 2, 3, 4, 5])
  return g
}

describe('fur of skinned characters', () => {
  it('grows only where the skin is fur, on its own vertices', () => {
    const g = skin()
    const fur = furGeometry(g)!
    expect([...fur.getIndex()!.array]).toEqual([0, 1, 2])
    expect(fur.getAttribute('position')).toBe(g.getAttribute('position'))
  })

  it('someone without any gets no layers', () => {
    const g = skin()
    ;(g.getAttribute('kindA').array as Uint8Array).fill(0)
    expect(furGeometry(g)).toBeNull()
  })

  it('grows out as the camera comes closer, and there is none afar or where it is turned off', () => {
    const now = { layers: 0, grown: 0 }
    furAt(now, 5, 5, 12, 18)
    expect(now).toEqual({ layers: 0, grown: 0 })
    furAt(now, 15, 5, 12, 18)
    expect(now.layers).toBe(5)
    expect(now.grown).toBeCloseTo(0.5)
    furAt(now, 30, 5, 12, 18)
    expect(now.grown).toBe(1)
    furAt(now, 30, 0, 12, 18)
    expect(now.layers).toBe(0)
  })

  it('is short already where it goes away with the distance', () => {
    expect(furShare(2)).toBe(1)
    expect(furShare(7.9)).toBeLessThan(0.01)
    expect(furShare(20)).toBe(0)
  })

  it('is drawn over its body only while it shows, and casts no shadow of its own', () => {
    const g = skin()
    const body = new SkinnedMesh(g, new MeshBasicMaterial())
    const bone = new Bone()
    new Group().add(bone, body)
    body.bind(new Skeleton([bone]))
    const now = { layers: 5, grown: 1 }
    const fur = new SkinFur(now)
    fur.add(body, furGeometry(g)!, new MeshBasicMaterial(), { uLayers: { value: 1 }, uGrown: { value: 0 } })
    const layer = body.children[0] as SkinnedMesh
    expect(layer.visible).toBe(true)
    expect(layer.castShadow).toBe(false)
    expect(layer.skeleton).toBe(body.skeleton)
    fur.at(9)
    expect(layer.visible).toBe(false)
  })
})
