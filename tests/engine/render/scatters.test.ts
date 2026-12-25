import { BoxGeometry, type InstancedMesh, Matrix4, MeshBasicMaterial, Scene, SphereGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import type { CastSight } from '../../../src/engine/render/CastSight'
import { Scatters, type ScatterOptions } from '../../../src/engine/render/Scatters'
import { Shown } from '../../../src/engine/render/shownIn'
import type { Sight } from '../../../src/engine/render/Sight'

/** The picture: x under 20. A block looks as large as the distance to x = 0 lets it. */
const sight = (version = 1) =>
  ({
    version,
    seen: (x: number, _y: number, _z: number, r: number) => x - r < 20,
    seenAt: (b: Float32Array, i: number) => b[i]! - b[i + 3]! < 20,
    spanAt: (b: Float32Array, i: number) => Math.max(1, b[i]!),
  }) as unknown as Sight
/** Shadows of what is under x = 30. */
const cast = (version = 1) => ({ version, casts: (x: number, _y: number, _z: number, r: number) => x - r < 30 }) as unknown as CastSight

function things(xs: number[], more: Partial<ScatterOptions> = {}) {
  const scene = new Scene()
  const scatters = new Scatters(scene)
  const matrices = new Float32Array(xs.length * 16)
  const tints = new Float32Array(xs.length * 3)
  xs.forEach((x, i) => {
    new Matrix4().makeTranslation(x, 0, 4).toArray(matrices, i * 16)
    tints[i * 3] = i
  })
  const field = scatters.add({ geometry: new BoxGeometry(), material: new MeshBasicMaterial(), ...more })
  const part = field.put(0, matrices, tints)
  const meshes = () => scene.children as InstancedMesh[]
  /** Which are drawn by the meshes with this geometry (their numbers, from the tint). */
  const drawn = (mesh: InstancedMesh | undefined) =>
    mesh?.visible ? Array.from({ length: mesh.count }, (_, i) => mesh.instanceColor!.getX(i)).sort((a, b) => a - b) : []
  return { scene, scatters, field, part, meshes, drawn }
}

describe('things by the thousand', () => {
  it('draws those in the picture, one draw for all, wherever they stand', () => {
    const t = things([4, 100, 18, 12, 60])
    t.scatters.update(sight(), cast(), 100)
    expect(t.meshes()).toHaveLength(1)
    expect(t.drawn(t.meshes()[0])).toEqual([0, 2, 3])
    expect(t.field.drawn).toBe(3)
    const at = t.meshes()[0]!.instanceMatrix.array
    expect([at[12], at[28], at[44]].sort((a, b) => a! - b!)).toEqual([4, 12, 18])
  })
  it('writes them again only when the view or what is hidden changed', () => {
    const t = things([4, 5, 6])
    t.scatters.update(sight(), cast(), 100)
    const mesh = t.meshes()[0]!
    const was = mesh.instanceMatrix.version
    t.scatters.update(sight(), cast(), 100)
    expect(mesh.instanceMatrix.version).toBe(was)
    t.part.hidden[1] = 1
    t.scatters.update(sight(), cast(), 100)
    expect(t.drawn(mesh)).toEqual([0, 1, 2])
    t.field.changed()
    t.scatters.update(sight(), cast(), 100)
    expect(t.drawn(mesh)).toEqual([0, 2])
    expect(mesh.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 32 }])
  })
  it('asks for the same upload every time the view moves, making nothing new for it', () => {
    const t = things([4, 5, 25])
    t.scatters.update(sight(1), cast(), 100)
    const { instanceMatrix: places, instanceColor: tints } = t.meshes()[0]!
    const first = [places.updateRanges[0], tints!.updateRanges[0]]
    // (three empties the list when it has sent them)
    places.clearUpdateRanges()
    tints!.clearUpdateRanges()
    t.part.hidden[0] = 1
    t.scatters.update(sight(2), cast(), 100)
    expect(places.updateRanges).toEqual([{ start: 0, count: 16 }])
    expect(tints!.updateRanges).toEqual([{ start: 0, count: 3 }])
    expect(places.updateRanges[0]).toBe(first[0])
    expect(tints!.updateRanges[0]).toBe(first[1])
  })
  it('draws each by its light copy where it looks small, and lets it be near the line', () => {
    const far = new SphereGeometry()
    const t = things([2, 10], { far, full: 20 })
    t.scatters.update(sight(), cast(), 100)
    const [near, light] = t.meshes()
    expect([t.drawn(near), t.drawn(light)]).toEqual([[0], [1]])
    // 100 rows at 10 blocks: 10 pixels a block. At 204: 20.4 — over the line, but not by enough
    t.scatters.update(sight(), cast(), 204)
    expect(t.drawn(light)).toEqual([1])
    t.scatters.update(sight(), cast(), 230)
    expect([t.drawn(near), t.drawn(light)]).toEqual([[0, 1], []])
  })
  it('casts shadows by the light copy, also of what is just out of the picture, and in the shadow maps alone', () => {
    const far = new SphereGeometry()
    const t = things([4, 25, 40], { far, full: 1, casts: true })
    t.scatters.update(sight(), cast(), 100)
    const shade = t.meshes().find((m) => m.castShadow)!
    expect(shade.geometry).toBe(far)
    expect(shade.layers.mask).toBe(Shown.Shadow)
    expect(t.drawn(shade)).toEqual([0, 1])
    expect(t.field.drawn).toBe(1)
  })
  it('makes room as more come into the picture', () => {
    const t = things(Array.from({ length: 300 }, (_, i) => i / 20))
    t.scatters.update(sight(), cast(), 100)
    expect(t.field.drawn).toBe(300)
    expect(t.meshes()).toHaveLength(1)
    expect(t.drawn(t.meshes()[0])).toEqual(Array.from({ length: 300 }, (_, i) => i))
  })
  it('goes out of sight and out of the scene', () => {
    const t = things([4])
    t.scatters.update(sight(), cast(), 100)
    t.field.visible = false
    t.scatters.update(sight(), cast(), 100)
    expect([t.meshes()[0]!.visible, t.field.drawn]).toEqual([false, 0])
    t.field.visible = true
    t.scatters.update(sight(), cast(), 100)
    expect(t.meshes()[0]!.visible).toBe(true)
    t.field.dispose()
    expect(t.meshes()).toHaveLength(0)
  })
  it('lays one part anew and leaves the others, what is hidden of them too', () => {
    const t = things([4, 6])
    const place = (x: number, tint: number) => [new Float32Array(new Matrix4().makeTranslation(x, 0, 4).elements), new Float32Array([tint, 0, 0])] as const
    t.field.put(7, ...place(9, 2))
    t.part.hidden[0] = 1
    t.scatters.update(sight(), cast(), 100)
    const mesh = t.meshes()[0]
    expect([t.drawn(mesh), t.field.count]).toEqual([[1, 2], 3])
    t.field.put(7, ...place(11, 3))
    t.scatters.update(sight(), cast(), 100)
    expect(t.meshes()).toEqual([mesh])
    expect([t.drawn(mesh), t.field.count]).toEqual([[1, 3], 3])
    t.field.put(7, new Float32Array(0), new Float32Array(0))
    t.scatters.update(sight(), cast(), 100)
    expect([t.drawn(mesh), t.field.count]).toEqual([[1], 2])
  })
})
