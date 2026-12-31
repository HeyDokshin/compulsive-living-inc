/** How a skinned character goes from one thing to another: no jerk of the pose, whatever comes when. */
import { AnimationClip, Bone, Group, Quaternion, QuaternionKeyframeTrack, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { Anim } from '../../../src/engine/models/skinnedAnim'
import { LAYS, type Blending, type Template } from '../../../src/engine/models/skinnedTypes'

const X = new Vector3(1, 0, 0)
const Z = new Vector3(0, 0, 1)
const q = (angle: number, axis = X) => new Quaternion().setFromAxisAngle(axis, angle)
const turns = (bone: string, ...angles: number[]) =>
  new QuaternionKeyframeTrack(
    `${bone}.quaternion`,
    angles.map((_, i) => i / Math.max(1, angles.length - 1)),
    angles.flatMap((a) => q(a).toArray()),
  )
const blending: Blending = {
  blend: 0.26,
  gait: 0.16,
  idleRate: 1,
  breath: 0,
  breathEvery: 4,
  lean: 20,
  glance: 0,
  sway: 0,
  manner: 1,
  soft: 1,
  lively: 1,
  windX: 0,
  windZ: 0,
  windTime: 0,
  windWave: [0, 0, 0, 0],
}

/** Hips and an arm, a walk swinging the arm, a seat and a blow that starts high up; `before`: what is done while the file is on its way. */
function figure(before?: (anim: Anim) => void) {
  const view = new Group()
  const body = new Group()
  const hips = new Bone()
  hips.name = 'spine'
  const arm = new Bone()
  arm.name = 'arm'
  hips.add(arm)
  body.add(hips)
  view.add(body)
  const clip = (name: string, ...angles: number[]) => new AnimationClip(name, 1, [turns('arm', ...angles), turns('spine', 0, 0)])
  const clips = [clip('idle', 0, 0), clip('walk', 0, 0.4, 0, -0.4, 0), clip('run', 0, 0.6, 0, -0.6, 0), clip('seated', 0.8, 0.8), clip('chop', 0, 2, 1, 0)]
  const lean = [{ bone: 'spine', turn: q(Math.PI / 18, Z) }]
  const steps = { contact: [new Float32Array([1]), new Float32Array([1])] as const, rise: 0 }
  const lays = { ...(Object.fromEntries(LAYS.map((name) => [name, []])) as unknown as Template['lays']), lean }
  const t: Template = {
    ...{
      scene: body,
      pictures: null as never,
      clips: new Map(clips.map((c) => [c.name, c])),
      scale: 1,
      sole: 0,
      eyeLevel: 1.4,
      roles: {},
      walkPace: 1,
      runPace: 1.8,
    },
    ...{ soles: undefined, idleRise: 0, walkSteps: { stride: 1, ...steps }, runSteps: { stride: 2, ...steps } },
    ...{ hits: {}, lays, soft: [], grip: new Quaternion() },
  }
  const anim = new Anim({ ...blending })
  before?.(anim)
  anim.bind(body, t)
  /** Plays on for `seconds`; the furthest a bone turned in one frame (radians). */
  const play = (seconds: number, each?: () => void) => {
    let most = 0
    const was = [hips.quaternion.clone(), arm.quaternion.clone()]
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      each?.()
      anim.update(1 / 60)
      most = Math.max(most, hips.quaternion.angleTo(was[0]!), arm.quaternion.angleTo(was[1]!))
      was[0]!.copy(hips.quaternion)
      was[1]!.copy(arm.quaternion)
    }
    return most
  }
  return { view, anim, hips, arm, play }
}

describe('from one movement to another', () => {
  it('sits down out of a turn without the lean snapping off', () => {
    const { view, anim, hips, play } = figure()
    anim.gait(1, 1)
    play(1, () => void (view.rotation.y += 0.08))
    expect(hips.quaternion.angleTo(new Quaternion())).toBeGreaterThan(0.15)
    anim.loop('seated')
    // (the arm on its way to the seat turns 0.05 a frame)
    expect(play(0.05)).toBeLessThan(0.08)
    play(1)
    expect(hips.quaternion.angleTo(new Quaternion())).toBeLessThan(0.01)
  })

  it('strikes again in the middle of a blow from where the arm is', () => {
    const { anim, arm, play } = figure()
    anim.gait(0)
    play(0.5)
    anim.once('chop')
    play(0.35)
    expect(arm.quaternion.angleTo(new Quaternion())).toBeGreaterThan(1.5)
    anim.once('chop')
    // (the blow itself turns the arm 0.1 a frame)
    expect(play(0.05)).toBeLessThan(0.2)
    // and then it is the same blow as ever
    play(0.28)
    const again = arm.quaternion.clone()
    const fresh = figure()
    fresh.anim.gait(0)
    fresh.play(0.5)
    fresh.anim.once('chop')
    fresh.play(0.33)
    expect(again.angleTo(fresh.arm.quaternion)).toBeLessThan(0.02)
  })

  it('plays once a clip that is looped, too, over itself', () => {
    const { anim, arm, play } = figure()
    anim.loop('chop', 0)
    play(1)
    const held = arm.quaternion.clone()
    anim.once('chop')
    play(0.4)
    expect(arm.quaternion.angleTo(held)).toBeGreaterThan(1)
    // it can be called off by its name, and the loop is there again
    anim.rest('chop')
    play(0.6)
    expect(arm.quaternion.angleTo(held)).toBeLessThan(0.02)
  })

  it('turns right round in a walk without a jerk', () => {
    const { view, anim, play } = figure()
    anim.gait(1, 1)
    const calm = play(1)
    let left = Math.PI
    const most = play(0.6, () => {
      const by = left * (1 - Math.exp(-1 / 60 / 0.1))
      left -= by
      view.rotation.y += by
    })
    expect(most).toBeLessThan(calm + 0.08)
  })
})

describe('a move asked for while the file is on its way', () => {
  const late = (name: string, seconds: number, then?: (anim: Anim) => void) =>
    figure((anim) => {
      expect(anim.once(name)).toBe(false)
      for (let i = 0; i < seconds * 60; i++) anim.update(1 / 60)
      then?.(anim)
    })

  it('is made once the body is there, and is over like any other', () => {
    const { arm, play } = late('chop', 0.5)
    let most = 0
    play(1.2, () => (most = Math.max(most, arm.quaternion.angleTo(new Quaternion()))))
    expect(most).toBeGreaterThan(1)
    play(0.5)
    expect(arm.quaternion.angleTo(new Quaternion())).toBeLessThan(0.05)
  })

  it.each<[string, string, number, ((anim: Anim) => void)?]>([
    ['too late', 'chop', 5],
    ['if it was called off', 'chop', 0.5, (anim) => anim.rest('chop')],
    ['if the body has no such move', 'handstand', 0.5],
  ])('is not made %s', (_, name, seconds, then) => {
    const { arm, play } = late(name, seconds, then)
    let most = 0
    play(1.2, () => (most = Math.max(most, arm.quaternion.angleTo(new Quaternion()))))
    expect(most).toBeLessThan(0.05)
  })
})
