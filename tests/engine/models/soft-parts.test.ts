/** Ears, tails, bags and hems: which of the body goes with them, and how they trail behind it. */
import { Bone, BufferAttribute, BufferGeometry, Group, Matrix4, MeshBasicMaterial, Quaternion, Skeleton, SkinnedMesh, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { addSoftBones, softShare, type SoftPart } from '../../../src/engine/models/softParts'
import { SoftMotion } from '../../../src/engine/models/softMotion'

const ear: SoftPart = { bone: 'head', from: [0, 1, 0], to: [0, 2, 0], size: [0.2, 0.2, 0.1], mirror: false, ramp: 0.5, edge: 0.3, freq: 3, damp: 0.3, most: 25 }

describe('what goes with a soft part', () => {
  it('is nothing behind its root, all of it past the ramp, nothing beside it', () => {
    expect(softShare(ear, 0, 0.9, 0)).toBe(0)
    expect(softShare(ear, 0, 1, 0)).toBe(0)
    expect(softShare(ear, 0, 1.25, 0)).toBeCloseTo(0.5)
    expect(softShare(ear, 0, 1.6, 0)).toBe(1)
    expect(softShare(ear, 0.19, 1.6, 0)).toBe(1)
    expect(softShare(ear, 0.4, 1.6, 0)).toBe(0)
    // thinner from front to back
    expect(softShare(ear, 0, 1.6, 0.19)).toBe(0)
  })
})

/** A head at 1 with vertices up a pole through it, each held by the head and the neck. */
function figure() {
  const scene = new Group()
  const neck = new Bone()
  neck.name = 'neck'
  neck.position.y = 0.5
  const head = new Bone()
  head.name = 'head'
  head.position.y = 0.4
  // the file's bones are turned any way they like
  head.rotation.x = 0.7
  neck.add(head)
  scene.add(neck)
  scene.updateMatrixWorld(true)
  const heights = [0.5, 1, 1.25, 1.9]
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(heights.flatMap((y) => [0, y, 0])), 3))
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(heights.flatMap(() => [1, 0, 0, 0])), 4))
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array(heights.flatMap(() => [0.75, 0.25, 0, 0])), 4))
  const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial())
  mesh.bind(new Skeleton([neck, head]), new Matrix4())
  scene.add(mesh)
  scene.updateMatrixWorld(true)
  return { scene, head, mesh }
}
const at = (mesh: SkinnedMesh, i: number) => mesh.getVertexPosition(i, new Vector3())

describe('a bone for a soft part', () => {
  it('leaves the body as it was, takes its own share and bends it', () => {
    const { scene, mesh } = figure()
    const before = [0, 1, 2, 3].map((i) => at(mesh, i))
    const [bone] = addSoftBones(scene, [ear])
    scene.updateMatrixWorld(true)
    before.forEach((p, i) => expect(at(mesh, i).distanceTo(p)).toBeLessThan(1e-5))
    const { skinWeight } = mesh.geometry.attributes
    for (let i = 0; i < 4; i++) {
      const sum = [0, 1, 2, 3].reduce((s, c) => s + skinWeight!.getComponent(i, c), 0)
      expect(sum).toBeCloseTo(1)
    }
    // turned a quarter to the side: the tip goes over, the root stays
    const over = new Vector3(1, 0, 0).cross(bone!.tip).normalize()
    bone!.object.quaternion.premultiply(new Quaternion().setFromAxisAngle(over, Math.PI / 2))
    scene.updateMatrixWorld(true)
    expect(at(mesh, 0).distanceTo(before[0]!)).toBeLessThan(1e-5)
    expect(at(mesh, 1).distanceTo(before[1]!)).toBeLessThan(1e-5)
    expect(at(mesh, 3).y).toBeCloseTo(1)
  })

  it('comes in a pair when mirrored', () => {
    const { scene } = figure()
    const pair = addSoftBones(scene, [{ ...ear, from: [0.3, 1, 0], to: [0.5, 2, 0], mirror: true }])
    const x = pair.map((p) => scene.worldToLocal(p.object.getWorldPosition(new Vector3())).x)
    expect(x[0]).toBeCloseTo(0.3)
    expect(x[1]).toBeCloseTo(-0.3)
    expect(pair[1]!.tip.x).toBeCloseTo(-pair[0]!.tip.x)
  })

  it('is not made on a bone the body has not got', () => {
    expect(addSoftBones(figure().scene, [{ ...ear, bone: 'tail' }])).toHaveLength(0)
  })
})

describe('how it moves', () => {
  /** An ear on a body that goes where the test puts it. */
  function worn(strength = 1) {
    const { scene } = figure()
    const parts = addSoftBones(scene, [ear])
    const motion = new SoftMotion(scene, parts)
    const rest = parts[0]!.object.quaternion.clone()
    const bend = () => (parts[0]!.object.quaternion.angleTo(rest) * 180) / Math.PI
    const step = (dt: number, x = 0) => {
      scene.position.x += x
      motion.update(dt, strength)
      return bend()
    }
    return { scene, step, bend }
  }

  it('stands still on someone standing', () => {
    const { step } = worn()
    for (let i = 0; i < 30; i++) expect(step(1 / 60)).toBeLessThan(1e-3)
  })

  it('stays behind when one sets off, swings on when one stops, and comes to rest', () => {
    const { step, scene } = worn()
    step(1 / 60)
    let most = 0
    for (let i = 0; i < 12; i++) most = Math.max(most, step(1 / 60, 3 / 60))
    expect(most).toBeGreaterThan(5)
    expect(most).toBeLessThanOrEqual(ear.most)
    for (let i = 0; i < 60; i++) step(1 / 60, 3 / 60)
    let after = 0
    for (let i = 0; i < 12; i++) after = Math.max(after, step(1 / 60))
    expect(after).toBeGreaterThan(5)
    for (let i = 0; i < 180; i++) step(1 / 60)
    expect(step(1 / 60)).toBeLessThan(0.1)
    expect(scene.position.x).toBeGreaterThan(3)
  })

  it('forgets everything when one is put somewhere else', () => {
    const { step } = worn()
    step(1 / 60)
    for (let i = 0; i < 8; i++) step(1 / 60, 3 / 60)
    expect(step(1 / 60, 20)).toBeLessThan(1e-3)
    expect(step(1 / 60)).toBeLessThan(1e-3)
  })

  it('goes much the same at 30 and at 120 frames a second, and through a long pause', () => {
    const run = (fps: number) => {
      const { step } = worn()
      step(1 / fps)
      let bend = 0
      for (let i = 0; i < fps * 0.2; i++) bend = step(1 / fps, 3 / fps)
      return bend
    }
    expect(Math.abs(run(30) - run(120))).toBeLessThan(3)
    const { step } = worn()
    step(1 / 60)
    for (const dt of [5, 0, 0.3]) expect(step(dt, 0.4)).toBeLessThanOrEqual(ear.most)
  })

  it('does nothing when turned off', () => {
    const { step } = worn(0)
    step(1 / 60)
    for (let i = 0; i < 5; i++) expect(step(1 / 60, 3 / 60)).toBe(0)
  })
})
