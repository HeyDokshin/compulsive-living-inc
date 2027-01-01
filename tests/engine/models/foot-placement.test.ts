import { Bone, Group, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { FootPlacement, type FootGround } from '../../../src/engine/models/footPlacement'

const DT = 1 / 60
const flat: FootGround = () => 0

/** Two legs under hips, both feet on the ground; `frame` is one drawn frame: the clips' pose (`pose` changes it), then the feet. */
function biped(scale = 1) {
  const actor = new Group()
  const body = new Group()
  body.scale.setScalar(scale)
  actor.add(body)
  const hips = new Bone()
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
  hips.position.y = 0.94
  const ik = FootPlacement.bind(body, hips, 0)!
  const frame = (ground: FootGround = flat, { dt = DT, influence = 1, left = 1, right = 1, standing = false, pose = () => {} } = {}) => {
    hips.position.set(0, 0.94, 0)
    for (const { upper, knee, foot } of legs) for (const b of [upper, knee, foot]) b.quaternion.identity()
    pose()
    ik.update(dt, ground, influence, actor.rotation.y, left, right, standing)
  }
  const run = (n: number, ...rest: Parameters<typeof frame>) => {
    for (let i = 0; i < n; i++) frame(...rest)
  }
  const at = (i: number) => legs[i]!.foot.getWorldPosition(new Vector3())
  return { actor, hips, legs, ik, frame, run, at }
}

describe('skinned foot placement', () => {
  it.each([0.85, 1, 1.16])('keeps a foot in the world through motion and a turn at scale %s', (scale) => {
    const { actor, legs, frame, at } = biped(scale)
    frame()
    const planted = at(0)
    actor.position.z += 0.06
    actor.rotation.y = 0.22
    frame()
    const knee = legs[0]!.knee.getWorldPosition(new Vector3())
    const hip = legs[0]!.upper.getWorldPosition(new Vector3())
    expect(at(0).distanceTo(planted)).toBeLessThan(0.001)
    expect(knee.distanceTo(at(0))).toBeCloseTo(legs[0]!.foot.position.length() * scale)
    expect(knee.distanceTo(hip)).toBeCloseTo(legs[0]!.knee.position.length() * scale)
  })

  it('supports each foot at the height of the ground under it', () => {
    const { run, at } = biped()
    const step: FootGround = (x) => (x < 0 ? 0.2 : 0)
    run(30, step)
    expect(at(0).y).toBeCloseTo(0.35, 2)
    expect(at(1).y).toBeCloseTo(0.15, 2)
  })

  it('starts anew when the body is put somewhere else', () => {
    const { actor, frame, at } = biped()
    frame()
    actor.position.x = 20
    frame()
    expect(at(0).x).toBeCloseTo(19.84)
  })

  it('leaves the feet alone in a pose that is not on the ground', () => {
    const { frame, legs } = biped()
    frame(() => 0.2)
    frame(() => 0.2, { influence: 0 })
    expect(legs[0]!.knee.quaternion.w).toBe(1)
  })

  it.each([Math.PI / 2, -Math.PI / 2, Math.PI])('steps round when the body turns by %s where it stands', (yaw) => {
    const { actor, legs, run } = biped()
    run(10, flat, { standing: true })
    actor.rotation.y = yaw
    run(60, flat, { standing: true })
    const heading = actor.getWorldQuaternion(new Quaternion())
    for (const leg of legs) expect(leg.foot.getWorldQuaternion(new Quaternion()).angleTo(heading)).toBeLessThan(0.05)
  })

  it('steps back under the body one foot at a time when it stops astride', () => {
    const { actor, run, frame, at } = biped()
    run(10)
    actor.position.z += 0.2
    let both = 0
    for (let i = 0; i < 60; i++) {
      frame(flat, { standing: true })
      if (at(0).y > 0.16 && at(1).y > 0.16) both++
    }
    expect(both).toBe(0)
    expect(at(0).z).toBeCloseTo(0.2, 1)
    expect(at(1).z).toBeCloseTo(0.2, 1)
  })

  it('lands and lifts a walking foot without a jump, whatever the frame rate', () => {
    for (const rate of [30, 60, 144]) {
      const { actor, legs, frame, at } = biped()
      const dt = 1 / rate
      const speed = 1.2
      let was = at(0)
      let most = 0
      for (let i = 0; i < rate * 3; i++) {
        const phase = (i * dt * 1.6) % 1
        actor.position.z += speed * dt
        // half the loop on the ground going back under the body, half in the air
        const swing = phase < 0.5 ? 0.4 - phase * 1.6 : -0.4 + (phase - 0.5) * 1.6
        const pose = () => {
          legs[0]!.upper.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), -swing)
          legs[0]!.knee.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), phase < 0.5 ? 0 : Math.sin((phase - 0.5) * 2 * Math.PI) * 0.6)
        }
        frame(flat, { dt, left: phase < 0.5 ? 1 : 0, pose })
        const now = at(0)
        if (i > 2) most = Math.max(most, now.distanceTo(was) / dt)
        was = now
      }
      expect(most, `at ${rate} frames a second`).toBeLessThan(speed * 5)
    }
  })

  it('tells of each step once: where the foot came down, which way it points, which one it is', () => {
    const { actor, ik, frame } = biped()
    const steps: number[][] = []
    ik.landed = (...step) => void steps.push(step)
    frame()
    expect(steps.map((s) => s[4])).toEqual([-1, 1])
    actor.position.z += 0.3
    actor.rotation.y = 0.2
    for (let i = 0; i < 20; i++) frame(flat, { left: 0 })
    expect(steps.length).toBe(2)
    for (let i = 0; i < 20; i++) frame()
    expect(steps.length).toBe(3)
    const [x, z, yaw, , side] = steps[2]!
    expect(side).toBe(-1)
    expect(yaw).toBeCloseTo(0.2, 1)
    expect(x).toBeLessThan(0)
    expect(z).toBeCloseTo(0.3, 0)
  })

  it('never turns a knee inside out, however far the foot is left behind or ahead', () => {
    const { actor, legs, frame, run } = biped()
    for (const way of [1, -1]) {
      run(20)
      for (let i = 0; i < 20; i++) {
        actor.position.z += way * 0.03
        frame()
        const [hip, knee, ankle] = [legs[0]!.upper, legs[0]!.knee, legs[0]!.foot].map((o) => o.getWorldPosition(new Vector3()))
        const line = ankle!.sub(hip!)
        const off = knee!.sub(hip!)
        off.addScaledVector(line, -off.dot(line) / line.lengthSq())
        expect(off.z).toBeGreaterThan(0)
      }
    }
  })

  it('presses on nothing where no ground is found, however the clip stands', () => {
    const { ik, frame, run } = biped()
    run(30)
    expect(ik.spots!.map((s) => s.press)).toEqual([1, 1])
    frame(() => undefined)
    expect(ik.spots!.map((s) => s.press)).toEqual([0, 0])
    run(30, (x) => (x < 0 ? 0 : undefined))
    expect(ik.spots!.map((s) => s.press)).toEqual([1, 0])
  })

  it('gives at the knees when the body lands, and comes up again', () => {
    const { actor, hips, frame, run } = biped()
    const ground: FootGround = (_x, _z, base, reach) => (base <= reach ? 0 : undefined)
    actor.position.y = 1
    run(5, ground)
    for (let i = 0; i < 6; i++) ((actor.position.y -= 1 / 6), frame(ground))
    let low = Infinity
    for (let i = 0; i < 12; i++) (frame(ground), (low = Math.min(low, hips.position.y)))
    expect(low).toBeLessThan(0.86)
    run(60, ground)
    expect(hips.position.y).toBeGreaterThan(0.89)
  })

  it('follows the grade for the body lean and tilts the feet to it', () => {
    const { ik, legs, run } = biped()
    const slope: FootGround = (_x, z) => z * 0.24
    run(60, slope)
    expect(ik.slope).toBeCloseTo(0.24, 1)
    const up = new Vector3(0, 1, 0).applyQuaternion(legs[0]!.foot.getWorldQuaternion(new Quaternion()))
    expect(Math.atan2(-up.z, up.y)).toBeCloseTo(Math.atan(0.24), 2)
  })

  it('tells where the soles are on the ground and how much of the body is on each', () => {
    const { ik, legs, frame, run } = biped()
    expect(ik.spots).toBeNull()
    run(10)
    const [left, right] = ik.spots!
    expect([left.press, right.press]).toEqual([1, 1])
    expect(left.x).toBeCloseTo(-0.16, 2)
    expect(right.x).toBeCloseTo(0.16, 2)
    expect(left.length).toBeGreaterThan(0)
    // one lifted for a step bears nothing and is off the ground
    const pose = () => void legs[0]!.knee.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), 0.9)
    run(12, flat, { left: 0, pose })
    expect(left.press).toBeLessThan(0.2)
    expect(left.height).toBeGreaterThan(0.05)
    expect(left.y).toBeCloseTo(0)
    expect(right.press).toBe(1)
    // off the ground altogether there are none
    frame(flat, { influence: 0 })
    expect(ik.spots).toBeNull()
  })

  it('puts them on the ground under each foot, tilted with it and facing with the body', () => {
    const stairs = biped()
    stairs.run(30, (x) => (x < 0 ? 0.5 : 0))
    const [high, low] = stairs.ik.spots!
    expect(high.y).toBeCloseTo(0.5)
    expect(low.y).toBeCloseTo(0)
    const hill = biped()
    hill.actor.rotation.y = 0.4
    hill.run(60, (x, z) => (x * Math.sin(0.4) + z * Math.cos(0.4)) * 0.24)
    for (const s of hill.ik.spots!) {
      expect(s.pitch).toBeCloseTo(Math.atan(0.24), 2)
      expect(s.yaw).toBeCloseTo(0.4, 2)
      expect(s.y).toBeCloseTo((s.x * Math.sin(0.4) + s.z * Math.cos(0.4)) * 0.24, 2)
    }
  })

  it('writes them into the same objects for a thousand frames', () => {
    const { actor, ik, frame } = biped()
    frame()
    const spots = ik.spots!
    const [left, right] = spots
    for (let i = 0; i < 1000; i++) {
      actor.position.z += 0.02
      frame(flat, { left: i % 40 < 20 ? 1 : 0, right: i % 40 < 20 ? 0 : 1 })
      if (ik.spots !== spots || spots[0] !== left || spots[1] !== right) throw new Error(`new ones in frame ${i}`)
    }
    expect(left.z).toBeGreaterThan(15)
  })
})
