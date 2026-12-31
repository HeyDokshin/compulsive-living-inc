/** A kind's own gait: it leans to the foot it stands on, goes over it and bobs, in time with its steps, and only walking. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Vector3 } from 'three'
import { gaitAt, type GaitShift } from '../../../src/engine/models/gaitLayer'
import { contactsOf } from '../../../src/engine/models/rootMotion'
import { cast, type Actor } from '../../helpers/cast'

const N = 48
/** Left foot down over the first half of the loop, the right one over the second. */
const path = (from: number) => ({
  y: Array.from({ length: N }, (_, i) => Math.max(0, -Math.sin(((i / N - from) % 1) * Math.PI * 2))),
  z: Array.from({ length: N }, (_, i) => Math.cos(((i / N - from) % 1) * Math.PI * 2)),
})
const steps = contactsOf(path(0), path(0.5), true)
const WADDLE = { roll: 7, shift: 0.05, bounce: 0.03 }
const out = (): GaitShift => ({ roll: 0, side: 0, up: 0 })

describe('the layer', () => {
  it('leans to the foot that bears the weight, goes over it and is highest there', () => {
    const o = out()
    gaitAt(0.25, steps, WADDLE, o)
    expect(o.roll).toBeCloseTo(7, 0)
    expect(o.side).toBeCloseTo(0.05, 2)
    expect(o.up).toBeCloseTo(0.03, 2)
    gaitAt(0.75, steps, WADDLE, o)
    expect(o.roll).toBeCloseTo(-7, 0)
    expect(o.side).toBeCloseTo(-0.05, 2)
    expect(o.up).toBeCloseTo(0.03, 2)
    // (from one foot to the other: upright and low)
    gaitAt(0.5, steps, WADDLE, o)
    expect(Math.abs(o.roll)).toBeLessThan(1)
    expect(o.up).toBeCloseTo(-0.03, 2)
  })

  it('takes one loop of the walk, without a jump anywhere, the seam least of all', () => {
    const [a, b] = [out(), out()]
    gaitAt(0, steps, WADDLE, a)
    gaitAt(1, steps, WADDLE, b)
    for (const k of ['roll', 'side', 'up'] as const) expect(b[k]).toBeCloseTo(a[k], 9)
    for (let i = 0; i < 2000; i++) {
      gaitAt(i / 2000, steps, { roll: 1, shift: 1, bounce: 1 }, a)
      gaitAt(((i + 1) / 2000) % 1, steps, { roll: 1, shift: 1, bounce: 1 }, b)
      for (const k of ['roll', 'side', 'up'] as const) expect(Math.abs(b[k] - a[k])).toBeLessThan(0.01)
    }
  })

  it('is nothing without numbers, and nothing where both feet stand all the time', () => {
    const o = { roll: 1, side: 1, up: 1 }
    gaitAt(0.3, steps, { roll: 0, shift: 0, bounce: 0 }, o)
    for (const k of ['roll', 'side', 'up'] as const) expect(Math.abs(o[k])).toBe(0)
    const both = [new Float32Array(1).fill(1), new Float32Array(1).fill(1)] as const
    gaitAt(0.3, both, WADDLE, o)
    for (const k of ['roll', 'side', 'up'] as const) expect(Math.abs(o[k])).toBe(0)
  })
})

describe('on a character', () => {
  afterEach(() => void vi.unstubAllGlobals())
  const DT = 1 / 60
  /** The same one with its gait and without (the first on stage only warms up: loading takes chances from the rest). */
  const pair = async (id: string) => (await cast([id])) && ([(await cast([id]))[0]!, (await cast([id], false, 1, { manner: 0 }))[0]!] as const)
  const go = (a: Actor, speed: number, frames: number, each?: () => void) => {
    for (let i = 0; i < frames; i++) {
      a.view.position.z += speed * DT
      a.anim.gait(speed / 3.1, speed)
      a.anim.update(DT, () => 0)
      a.view.updateMatrixWorld(true)
      each?.()
    }
  }
  /** How far the hips and the chest swing to the sides, and the hips up and down (blocks). */
  const swings = (a: Actor) => {
    const [hips, chest] = [a.bone('spine'), a.bone('spine003')]
    const at = new Vector3()
    const seen: number[][] = [[], [], []]
    go(a, 1.7, 90)
    go(a, 1.7, 180, () => {
      hips.getWorldPosition(at)
      seen[0]!.push(at.x)
      seen[1]!.push(at.y)
      seen[2]!.push(chest.getWorldPosition(at).x)
    })
    return seen.map((s) => Math.max(...s) - Math.min(...s))
  }

  it('Pip waddles: her hips and her chest go further to the sides', async () => {
    const [own, plain] = (await pair('events:pip')).map(swings)
    expect(own![0]! - plain![0]!).toBeGreaterThan(0.03)
    expect(own![2]! - plain![2]!).toBeGreaterThan(0.06)
  }, 60_000)

  it('…and over the foot that stands, not the one in the air', async () => {
    const [pip] = await pair('events:pip')
    const hips = pip.bone('spine')
    const feet = ['toeL', 'toeR'].map((n) => ({ bone: pip.bone(n), z: 0, moved: 0 }))
    const at = new Vector3()
    go(pip, 1.7, 90)
    let [right, wrong] = [0, 0]
    go(pip, 1.7, 180, () => {
      for (const f of feet) {
        const { z } = f.bone.getWorldPosition(at)
        f.moved = Math.abs(z - f.z)
        f.z = z
      }
      const { x } = hips.getWorldPosition(at)
      if (Math.abs(x) > 0.008) feet[x > 0 ? 0 : 1]!.moved < feet[x > 0 ? 1 : 0]!.moved ? right++ : wrong++
    })
    expect(right).toBeGreaterThan(60)
    expect(wrong / right).toBeLessThan(0.1)
  }, 60_000)

  it('Myata bobs, and does not waddle', async () => {
    const [own, plain] = (await pair('events:myata')).map(swings)
    expect(own![1]! - plain![1]!).toBeGreaterThan(0.012)
    expect(Math.abs(own![0]! - plain![0]!)).toBeLessThan(0.005)
  }, 60_000)

  it('at work with the whole body there is none of it, and a wave leaves it to the legs', async () => {
    const [own, plain] = await pair('events:pip')
    const hips = [own, plain].map((a) => a.bone('spine'))
    const off = () => hips[0]!.quaternion.angleTo(hips[1]!.quaternion)
    /** The most the hips are off the plain ones over the middle of a move as they go. */
    const during = (move: string) => {
      for (const a of [own, plain]) {
        go(a, 1.7, 90)
        a.anim.once(move)
      }
      const frames = Math.round(own.anim.seconds(move)! / DT)
      let most = 0
      for (let i = 0; i < frames * 0.6; i++) {
        for (const a of [own, plain]) go(a, 1.7, 1)
        if (i > frames * 0.4) most = Math.max(most, off())
      }
      for (const a of [own, plain]) go(a, 1.7, frames)
      return most
    }
    expect(during('chop')).toBeLessThan(1e-3)
    expect(during('wave')).toBeGreaterThan(0.05)
  }, 60_000)

  it('a run has none of it', async () => {
    const [own, plain] = await pair('events:pip')
    const at = (a: Actor) => a.bones.flatMap((b) => [...b.quaternion.toArray(), ...b.position.toArray()])
    // (at 5.6 blocks/s there is nothing of the walk left in it)
    for (const a of [own, plain]) go(a, 6, 120)
    let most = 0
    for (let i = 0; i < 90; i++) {
      for (const a of [own, plain]) go(a, 6, 1)
      const without = at(plain)
      most = Math.max(most, ...at(own).map((v, k) => Math.abs(v - without[k]!)))
    }
    expect(most).toBeLessThan(1e-6)
  }, 60_000)

  it('standing there is none of it, and it comes and goes without a jerk', async () => {
    const [own, plain] = await pair('events:pip')
    const off = (name: string) => {
      const [a, b] = [own.bone(name).quaternion.toArray(), plain.bone(name).quaternion.toArray()]
      return Math.hypot(...a.map((v, i) => v - b[i]!)) * 2
    }
    const apart = () => Math.max(...own.bones.map((b) => off(b.name)))
    /** Goes on at this speed; the most the back's lean of its own changed in a frame (radians). */
    const both = (speed: number, frames: number) => {
      let most = 0
      for (let i = 0; i < frames; i++) {
        const was = off('spine')
        go(own, speed, 1)
        go(plain, speed, 1)
        most = Math.max(most, Math.abs(off('spine') - was))
      }
      return most
    }
    both(0, 60)
    expect(apart()).toBeLessThan(1e-6)
    // (going, the wave itself is up to half a degree a frame)
    let lean = 0
    let most = 0
    for (let i = 0; i < 90; i++) {
      most = Math.max(most, both(1.7, 1))
      lean = Math.max(lean, off('spine'))
    }
    expect(lean).toBeGreaterThan(0.05)
    expect(Math.max(most, both(0, 120))).toBeLessThan(0.025)
    expect(off('spine')).toBeLessThan(1e-4)
  }, 60_000)
})
