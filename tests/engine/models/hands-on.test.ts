/** Hands that take hold of something in the world (a pot on the wheel, a loom), whatever the body does meanwhile. */
import { Quaternion, Vector3, type Object3D } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HandSpot } from '../../../src/engine/models/skinnedTypes'
import { cast, type Actor } from '../../helpers/cast'

afterEach(() => void vi.unstubAllGlobals())

const FRAME = 1 / 60
const SIDES = ['L', 'R'] as const
type Side = (typeof SIDES)[number]
const at = (o: Object3D) => o.getWorldPosition(new Vector3())

const tosha = async (): Promise<Actor> => {
  const [a] = await cast(['shop:tosha'])
  a!.anim.gait(0)
  a!.play(0.6)
  return a!
}
const armOf = (a: Actor, side: Side) =>
  at(a.bone(`upper_arm${side}`)).distanceTo(at(a.bone(`forearm${side}`))) + at(a.bone(`forearm${side}`)).distanceTo(at(a.bone(`hand${side}`)))
/** A spot so many arm's lengths from the shoulder, ahead of the body and towards its middle. */
function spotFor(a: Actor, side: Side, share: number, [x, y, z] = [-0.2, -0.45, 0.85]): HandSpot {
  const p = new Vector3(side === 'L' ? x : -x!, y, z)
    .normalize()
    .multiplyScalar(armOf(a, side) * share)
    .add(at(a.bone(`upper_arm${side}`)))
  return { x: p.x, y: p.y, z: p.z, dx: 0, dy: 1, dz: 0 }
}
/** Plays on frame by frame; returns the longest way either hand went in one of them (blocks). */
function longestStep(a: Actor, seconds: number, each: () => void = () => {}): number {
  const was = SIDES.map((s) => at(a.bone(`hand${s}`)))
  let most = 0
  for (let i = 0; i < Math.round(seconds / FRAME); i++) {
    a.play(FRAME)
    SIDES.forEach((s, k) => {
      const now = at(a.bone(`hand${s}`))
      most = Math.max(most, now.distanceTo(was[k]!))
      was[k]!.copy(now)
    })
    each()
  }
  return most
}
/** How far the elbow is bent (degrees; 0: straight), and how far to its own side and up of the line from shoulder to wrist it is. */
function elbowOf(a: Actor, side: Side) {
  const [s, e, w] = [`upper_arm${side}`, `forearm${side}`, `hand${side}`].map((n) => at(a.bone(n))) as [Vector3, Vector3, Vector3]
  const line = w.clone().sub(s).normalize()
  const off = e.clone().sub(s)
  off.addScaledVector(line, -off.dot(line))
  return { bent: (e.clone().sub(s).angleTo(w.clone().sub(e)) * 180) / Math.PI, out: side === 'L' ? off.x : -off.x, up: off.y }
}

describe('hands on something in the world', () => {
  it('come to it within a second, the palms on it and turned along it', async () => {
    const a = await tosha()
    expect(a.anim.handGap).toEqual([Infinity, Infinity])
    const [left, right] = [spotFor(a, 'L', 0.8), spotFor(a, 'R', 0.7)]
    a.anim.hands(left, right)
    a.play(1)
    for (const [i, s] of [left, right].entries()) {
      expect(a.anim.handGap[i], SIDES[i]).toBeLessThan(0.03)
      const hand = a.bone(`hand${SIDES[i]}`)
      // (the skin itself, not only what is said of it)
      const skin = a.points((b) => new RegExp(`^(hand|fingers|tips|thumb)${SIDES[i]}$`).test(b))
      expect(Math.min(...skin.map((p) => p.distanceTo(new Vector3(s.x, s.y, s.z))))).toBeLessThan(0.05)
      const thumb = new Vector3(0, 0, 1).applyQuaternion(hand.getWorldQuaternion(new Quaternion()))
      expect(thumb.y, 'the handle runs to the thumb').toBeGreaterThan(0.98)
    }
  })

  it('come to it wherever the body stands, near or far, whichever way the handle runs', async () => {
    const a = await tosha()
    a.view.position.set(12, 1.5, -7)
    a.view.rotation.y = 2.2
    a.play(0.5)
    const turn = a.view.quaternion
    for (const share of [0.55, 0.75, 0.9])
      for (const way of [new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, 1)]) {
        const spots = SIDES.map((side) => {
          const x = side === 'L' ? 1 : -1
          const to = new Vector3(-0.2 * x, -0.45, 0.85).normalize().multiplyScalar(armOf(a, side) * share)
          const p = to.applyQuaternion(turn).add(at(a.bone(`upper_arm${side}`)))
          const d = new Vector3(way.x * x, way.y, way.z).applyQuaternion(turn)
          return { x: p.x, y: p.y, z: p.z, dx: d.x, dy: d.y, dz: d.z }
        })
        a.anim.hands(spots[0]!, spots[1]!)
        a.play(1)
        expect(Math.max(...a.anim.handGap), `${share} of an arm, along ${way.toArray().join()}`).toBeLessThan(0.03)
        a.anim.hands(null, null)
        a.play(0.6)
      }
  })

  it('follow it as it moves, and it is read anew every frame', async () => {
    const a = await tosha()
    const [left, right] = [spotFor(a, 'L', 0.75), spotFor(a, 'R', 0.75)]
    a.anim.hands(left, right)
    a.play(1)
    let gap = 0
    let t = 0
    const y = left.y
    const step = longestStep(a, 2, () => {
      gap = Math.max(gap, ...a.anim.handGap)
      t += FRAME
      left.y = right.y = y + Math.sin(t * 4) * 0.05
    })
    expect(gap).toBeLessThan(0.03)
    expect(step).toBeLessThan(0.06)
  })

  it('come and go without a jerk, and leave the body as it would have stood', async () => {
    const seconds = 0.6
    const bones = ['spine001', 'spine002', 'upper_armL', 'forearmL', 'handL', 'fingersL', 'upper_armR', 'forearmR', 'handR', 'fingersR']
    const pose = (a: Actor) => bones.map((b) => a.bone(b).quaternion.clone())
    const a = await tosha()
    a.anim.hands(spotFor(a, 'L', 0.8), spotFor(a, 'R', 0.8))
    expect(longestStep(a, 1), 'on the way there').toBeLessThan(0.06)
    a.anim.hands(null, null)
    expect(longestStep(a, seconds), 'on the way back').toBeLessThan(0.06)
    expect(a.anim.handGap).toEqual([Infinity, Infinity])
    const was = pose(a)
    // (the same moments of the same character who never took hold of anything)
    const b = await tosha()
    b.play(1)
    b.play(seconds)
    pose(b).forEach((q, i) => expect((q.angleTo(was[i]!) * 180) / Math.PI, bones[i]).toBeLessThan(1))
  })

  it('may be one: the other arm goes on hanging', async () => {
    const a = await tosha()
    const hung = at(a.bone('handL'))
    a.anim.hands(null, spotFor(a, 'R', 0.8))
    a.play(1)
    expect(a.anim.handGap[1]).toBeLessThan(0.03)
    expect(a.anim.handGap[0]).toBe(Infinity)
    expect(at(a.bone('handL')).distanceTo(hung)).toBeLessThan(0.12)
  })

  it.each(['nod', 'peer', 'roll', 'rock'])('stay on it through a small move: %s', async (move) => {
    const a = await tosha()
    a.anim.hands(spotFor(a, 'L', 0.75), spotFor(a, 'R', 0.75))
    a.play(1)
    expect(a.anim.once(move)).toBe(true)
    let gap = 0
    const step = longestStep(a, a.anim.seconds(move)! + 0.3, () => void (gap = Math.max(gap, ...a.anim.handGap)))
    expect(gap).toBeLessThan(0.03)
    expect(step).toBeLessThan(0.06)
  })

  it('let go for a move that needs them, and come back after it', async () => {
    const a = await tosha()
    a.anim.hands(spotFor(a, 'L', 0.75), spotFor(a, 'R', 0.75))
    a.play(1)
    expect(a.anim.once('cheer')).toBe(true)
    const most = [0, 0]
    const step = longestStep(a, a.anim.seconds('cheer')!, () => a.anim.handGap.forEach((g, i) => void (most[i] = Math.max(most[i]!, g))))
    // (the cheer throws the arms up by itself: from a hold it goes hardly faster)
    const free = await tosha()
    free.play(1)
    free.anim.once('cheer')
    expect(step).toBeLessThan(longestStep(free, free.anim.seconds('cheer')!) * 1.5)
    expect(Math.min(...most)).toBeGreaterThan(0.2)
    a.play(0.6)
    expect(Math.max(...a.anim.handGap)).toBeLessThan(0.03)
  })

  it.each([
    ['ahead', [-0.2, -0.45, 0.85], 0.06],
    ['up', [0.1, 0.9, 0.4], 0.07],
    ['across', [-0.9, -0.1, 0.4], 0.06],
  ] as const)('are held out to what is too far, the elbow the right way round: %s', async (_where, way, most) => {
    const a = await tosha()
    a.anim.hands(spotFor(a, 'L', 1.8, [...way]), spotFor(a, 'R', 1.8, [...way]))
    expect(longestStep(a, 1)).toBeLessThan(most)
    for (const side of SIDES) {
      const { bent, out, up } = elbowOf(a, side)
      expect(bent, `${side} is all but straight`).toBeLessThan(25)
      expect(bent, `${side} does not snap`).toBeGreaterThan(2)
      expect(out - up, `${side} bends out or down`).toBeGreaterThan(0)
    }
    expect(Math.min(...a.anim.handGap)).toBeGreaterThan(0.1)
  })
})
