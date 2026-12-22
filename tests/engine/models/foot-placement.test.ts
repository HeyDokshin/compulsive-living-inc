import { Bone, Group, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { FootPlacement } from '../../../src/engine/models/footPlacement'
import { FootSurfaces } from '../../../src/engine/render/FootGround'

function biped(scale: number) {
  const actor = new Group()
  const body = new Group()
  body.scale.setScalar(scale)
  actor.add(body)
  const hips = new Bone()
  hips.position.y = 0.94
  body.add(hips)
  const legs = ['L', 'R'].map((side, i) => {
    const upper = new Bone()
    upper.position.x = i ? 0.16 : -0.16
    hips.add(upper)
    const knee = new Bone()
    knee.position.set(0, -0.4, 0.09)
    upper.add(knee)
    const foot = new Bone()
    foot.name = 'foot' + side
    foot.position.set(0, -0.39, -0.09)
    knee.add(foot)
    return { upper, knee, foot }
  })
  return { actor, hips, legs, ik: FootPlacement.bind(body, hips, 0)! }
}

describe('skinned foot placement', () => {
  it.each([0.85, 1, 1.16])('keeps a foot in the world through motion and a turn at scale %s', (scale) => {
    const { actor, hips, legs, ik } = biped(scale)
    const flat = () => 0
    ik.update(0.1, flat, 1, 0)
    const left = legs[0]!
    const planted = left.foot.getWorldPosition(new Vector3())
    ik.restore()
    actor.position.z += 0.06
    actor.rotation.y = 0.22
    ik.update(1 / 60, flat, 1, actor.rotation.y)
    const foot = left.foot.getWorldPosition(new Vector3())
    const knee = left.knee.getWorldPosition(new Vector3())
    const hip = left.upper.getWorldPosition(new Vector3())
    expect(foot.distanceTo(planted)).toBeLessThan(0.001)
    expect(knee.distanceTo(foot)).toBeCloseTo(left.foot.position.length() * scale)
    expect(knee.distanceTo(hip)).toBeCloseTo(left.knee.position.length() * scale)
    ik.restore()
    expect(hips.position.y).toBe(0.94)
    expect(left.upper.quaternion.w).toBe(1)
    expect(left.knee.quaternion.w).toBe(1)
    expect(left.foot.quaternion.w).toBe(1)
  })

  it('supports separate heights and clears anchors when warped or when entering a non-ground pose', () => {
    const { actor, legs, ik } = biped(1)
    const step = (x: number) => (x < 0 ? 0.2 : 0)
    ik.update(0.1, step, 1, 0)
    expect(legs[0]!.foot.getWorldPosition(new Vector3()).y).toBeCloseTo(0.35)
    expect(legs[1]!.foot.getWorldPosition(new Vector3()).y).toBeCloseTo(0.15)
    ik.restore()
    actor.position.x = 20
    ik.update(0.1, step, 1, 0)
    expect(legs[0]!.foot.getWorldPosition(new Vector3()).x).toBeCloseTo(19.84)
    ik.restore()
    const loosePose = legs[0]!.foot.getWorldPosition(new Vector3())
    ik.update(0.1, () => 0.2, 0, 0)
    expect(legs[0]!.foot.getWorldPosition(new Vector3()).distanceTo(loosePose)).toBeCloseTo(0)
  })

  it.each([Math.PI / 2, -Math.PI / 2, Math.PI])('lets a planted foot go when the body turns by %s where it stands', (yaw) => {
    const { actor, legs, ik } = biped(1)
    const flat = () => 0
    const facing = new Quaternion()
    const heading = new Quaternion()
    const step = () => {
      ik.restore()
      ik.update(1 / 60, flat, 1, actor.rotation.y)
    }
    for (let i = 0; i < 30; i++) step()
    actor.rotation.y = yaw
    for (let i = 0; i < 60; i++) step()
    actor.getWorldQuaternion(heading)
    for (const leg of legs) expect(leg.foot.getWorldQuaternion(facing).angleTo(heading)).toBeLessThan(0.05)
  })

  it('follows the grade for the body lean and lets an animated foot swing', () => {
    const { hips, legs, ik } = biped(1)
    const slope = (_x: number, z: number) => z * 0.24
    ik.update(0.1, slope, 1, 0)
    expect(ik.slope).toBeGreaterThan(0.14)
    ik.restore()
    hips.position.y += 0.25
    ik.update(0.12, slope, 1, 0)
    expect(legs[0]!.foot.getWorldPosition(new Vector3()).y).toBeCloseTo(0.4)
  })

  it('uses the drawn tread over its proxy block, and removes it with the room', () => {
    const ground = new FootSurfaces()
    ground.floor = () => 1
    const drop = ground.add([
      { x0: 0, x1: 0.35, z0: 0, z1: 1, y: 0.25 },
      { x0: 0.3, x1: 0.68, z0: 0, z1: 1, y: 0.5 },
    ])
    expect(ground.height(0.17, 0.5, 0.2, 0.3)).toBe(0.25)
    expect(ground.height(0.33, 0.5, 0.35, 0.3)).toBe(0.5)
    expect(ground.height(0.33, 0.5, 2, 0.3)).toBeUndefined()
    drop()
    expect(ground.height(0.33, 0.5, 0.35, 0.3)).toBe(1)
  })
})
