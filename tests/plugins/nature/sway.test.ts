import { Matrix4, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { Config } from '../../../src/plugins/nature/config'
import { fellPose, hinged, stumpWidth, swayPose, treeLean, type FellPose } from '../../../src/plugins/nature/sway'

const { wobble, fell } = Config.parse({})
const STEP = 1 / 60

describe('a shaken tree', () => {
  const lean = (age: number, x = 1, z = 0) => {
    const out = { x: 9, z: 9 }
    return { moving: swayPose(age, x, z, wobble, out), ...out }
  }

  it('starts from rest, goes the way it was pushed, and comes to rest', () => {
    expect(Math.hypot(lean(0).x, lean(0).z)).toBeCloseTo(0, 6)
    expect(lean(0.05).x).toBeGreaterThan(0)
    expect(lean(0.05, 0, -1).z).toBeLessThan(0)
    const last = lean(wobble.seconds - STEP)
    expect(Math.hypot(last.x, last.z)).toBeLessThan(1e-4)
    expect(lean(wobble.seconds)).toEqual({ moving: false, x: 0, z: 0 })
  })
  it('never leans farther than it may, and never jumps', () => {
    let was = lean(0)
    for (let age = 0; age < wobble.seconds; age += STEP) {
      const now = lean(age)
      expect(Math.hypot(now.x, now.z)).toBeLessThanOrEqual(wobble.lean * 1.2)
      expect(Math.hypot(now.x - was.x, now.z - was.z)).toBeLessThan(wobble.lean * 0.35)
      was = now
    }
  })
  it('its top goes round, not to and fro on a hinge', () => {
    let aside = 0
    for (let age = 0; age < wobble.seconds; age += STEP) aside = Math.max(aside, Math.abs(lean(age).z))
    expect(aside).toBeGreaterThan(wobble.lean * 0.1)
  })
})

describe('a felled tree', () => {
  const at = (age: number) => {
    const out: FellPose = { lean: 9, size: 9, down: false }
    return { on: fellPose(age, fell.fall, out), ...out }
  }
  it('gathers speed, springs a little on the ground, then goes away', () => {
    expect(at(0)).toEqual({ on: true, lean: 0, size: 1, down: false })
    const half = fell.fall.seconds / 2
    expect(at(half).lean).toBeLessThan(fell.fall.over * 0.3)
    expect(at(fell.fall.seconds)).toMatchObject({ on: true, down: true })
    expect(at(fell.fall.seconds).lean).toBeCloseTo(fell.fall.over, 5)
    expect(at(10)).toMatchObject({ on: false, size: 0 })
  })
  it('never jumps, and never goes through the ground', () => {
    let was = at(0)
    for (let age = 0; was.on; age += STEP) {
      const now = at(age)
      expect(Math.abs(now.lean - was.lean)).toBeLessThan(0.08)
      expect(Math.abs(now.size - was.size)).toBeLessThan(0.1)
      expect(now.lean).toBeLessThanOrEqual(fell.fall.over + 1e-9)
      was = now
    }
  })
})

describe('a tree going over the edge of its stump', () => {
  it('turns round that edge: the edge stays where it is, however the tree was turned and however little is left of it', () => {
    const edge = { x: 0.2, y: 0.5, z: -0.15 }
    for (const turn of [0, 0.7, 4])
      for (const [lean, size] of [
        [0, 1],
        [0.6, 1],
        [1.3, 0.3],
      ] as const) {
        const tilt = treeLean(edge.x * 4 * lean, edge.z * 4 * lean, turn, { x: 0, z: 0 })
        const foot = { x: 9, y: 9, z: 9 }
        hinged(edge.x, edge.y, edge.z, turn, tilt, size, foot)
        if (!lean) expect([foot.x, foot.y, foot.z].map((v) => Math.abs(v) < 1e-9)).toEqual([true, true, true])
        // the point of the tree that is on the edge, as the batches would draw it: turned, tilted round x after z, moved to the foot
        const at = new Vector3(edge.x, edge.y, edge.z).applyAxisAngle(new Vector3(0, 1, 0), -turn)
        at.applyMatrix4(new Matrix4().makeRotationZ(tilt.z)).applyMatrix4(new Matrix4().makeRotationX(tilt.x))
        at.multiplyScalar(size)
          .applyAxisAngle(new Vector3(0, 1, 0), turn)
          .add(new Vector3(foot.x, foot.y, foot.z))
        expect(at.x).toBeCloseTo(edge.x, 6)
        expect(at.y).toBeCloseTo(edge.y, 6)
        expect(at.z).toBeCloseTo(edge.z, 6)
      }
  })
  it('the stump under it is as wide as the trunk at first, and spreads without a jump', () => {
    expect(stumpWidth(0, fell.stump)).toBe(fell.stump.from)
    expect(stumpWidth(fell.stump.seconds, fell.stump)).toBe(1)
    let was = stumpWidth(0, fell.stump)
    for (let age = 0; age < 1; age += STEP) {
      const now = stumpWidth(age, fell.stump)
      expect(now - was).toBeGreaterThanOrEqual(0)
      expect(now - was).toBeLessThan(0.03)
      was = now
    }
  })
})

describe('the lean of a turned tree', () => {
  it('is the same way in the world however it is turned (as the batches lean it)', () => {
    for (const turn of [0, 0.7, Math.PI / 2, 4]) {
      const t = treeLean(0.1, -0.05, turn, { x: 0, z: 0 })
      // the top of a post leaned round x and z of its own frame (Batches.ts), turned with it
      const x = -Math.sin(t.z)
      const z = Math.sin(t.x) * Math.cos(t.z)
      expect(x * Math.cos(turn) + z * Math.sin(turn)).toBeCloseTo(0.1, 2)
      expect(z * Math.cos(turn) - x * Math.sin(turn)).toBeCloseTo(-0.05, 2)
    }
  })
})
