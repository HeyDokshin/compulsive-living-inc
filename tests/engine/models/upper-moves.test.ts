/** A gesture on the move: the upper body makes it, the legs go on walking; and nothing jerks when one sets off or stops in the middle of it. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AnimationClip, Bone, Group, MathUtils, Quaternion, QuaternionKeyframeTrack, Vector3 } from 'three'
import type { Template } from '../../../src/engine/models/skinnedTypes'
import { UpperShot } from '../../../src/engine/models/upperMoves'
import { cast, type Actor } from '../../helpers/cast'

const DT = 1 / 60
const PACE = 1.7
/** No bone turns further in one frame (degrees), unless it does so in the walk or in the gesture by itself. */
const MOST = 12
/** The moves of a talk: made by the upper body alone. */
const UPPERS = ['nod', 'wave', 'cheer', 'clap', 'point', 'sad']
const deg = (a: Quaternion, b: Quaternion) => MathUtils.radToDeg(a.angleTo(b))

vi.setConfig({ testTimeout: 60_000 })
afterEach(() => void vi.unstubAllGlobals())

describe('the upper body alone', () => {
  it('takes the bones from the waist up to the clip, as far as asked, and leaves the legs', () => {
    const body = new Group()
    const [hips, thigh, back, arm] = ['spine', 'thighL', 'spine001', 'upper_armR'].map((name) => Object.assign(new Bone(), { name })) as [
      Bone,
      Bone,
      Bone,
      Bone,
    ]
    body.add(hips.add(thigh, back.add(arm)))
    const to = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 1)
    const track = (name: string) => new QuaternionKeyframeTrack(`${name}.quaternion`, [0, 1], [0, 0, 0, 1, ...to.toArray()])
    const shot = new UpperShot(body, new AnimationClip('bow', 1, ['spine', 'thighL', 'spine001', 'upper_armR'].map(track)))
    shot.lay(1, 0.5)
    for (const b of [back, arm]) expect(deg(b.quaternion, new Quaternion())).toBeCloseTo(MathUtils.radToDeg(0.5), 3)
    shot.lay(0.5, 1)
    for (const b of [back, arm]) expect(deg(b.quaternion, new Quaternion())).toBeCloseTo(MathUtils.radToDeg(0.5), 3)
    for (const b of [hips, thigh]) expect(b.quaternion.w).toBe(1)
  })
})

describe('a neighbour on the move', () => {
  const bublik = async () => (await cast(['villagers:bublik']))[0]!
  /** The same one as it would be without such moves. */
  const whole = async () => {
    const a = await bublik()
    ;(a.anim as unknown as { t: Template }).t.uppers = undefined
    return a
  }
  /** So many frames at this speed (blocks/s). */
  const go = (a: Actor, speed: number, frames: number, each?: (frame: number) => void, ground = true) => {
    for (let i = 0; i < frames; i++) {
      a.view.position.z += speed * DT
      a.anim.gait(speed / 3.1, speed)
      a.anim.update(DT, ground ? () => 0 : undefined)
      a.view.updateMatrixWorld(true)
      each?.(i)
    }
  }
  const framesOf = (a: Actor, move: string) => Math.round(a.anim.seconds(move)! / DT)
  const pose = (a: Actor) => a.bones.map((b) => b.quaternion.clone().normalize())
  /** How high the right hand is over its shoulder (blocks). */
  const raised = (a: Actor) => a.bone('handR').getWorldPosition(new Vector3()).y - a.bone('upper_armR').getWorldPosition(new Vector3()).y
  /** How far a bone swings (degrees between the two poses furthest apart). */
  const swing = (seen: readonly Quaternion[]) => Math.max(...seen.map((p) => Math.max(...seen.map((q) => deg(p, q)))))

  it('waves without stopping the legs, and so it does every move of a talk', async () => {
    const [one, other] = [await bublik(), await bublik()]
    for (const move of UPPERS) {
      const both = [one, other].map((a) => {
        const thighs: Quaternion[][] = [[], []]
        let low = Infinity
        go(a, PACE, 60)
        if (a === one) a.anim.once(move)
        const frames = framesOf(a, move)
        go(a, PACE, frames, (i) => {
          if (i < frames * 0.25 || i > frames * 0.75) return
          low = Math.min(low, raised(a))
          for (const [k, side] of ['L', 'R'].entries()) thighs[k]!.push(a.bone(`thigh${side}`).quaternion.clone())
        })
        go(a, PACE, 60)
        return { swings: thighs.map(swing), low }
      })
      const [own, plain] = both as [(typeof both)[0], (typeof both)[0]]
      for (const k of [0, 1]) {
        expect(plain.swings[k]).toBeGreaterThan(20)
        expect(own.swings[k]! / plain.swings[k]!, move).toBeGreaterThan(0.9)
      }
      expect(plain.low).toBeLessThan(0)
      if (move === 'wave') expect(own.low).toBeGreaterThan(0)
    }
  })

  /** The most each bone turns in one frame (degrees), added to what was `seen` before. */
  const watch = (a: Actor, seen: Map<string, number>) => {
    let was = pose(a)
    return () => {
      const now = pose(a)
      a.bones.forEach((b, i) => void seen.set(b.name, Math.max(seen.get(b.name) ?? 0, deg(now[i]!, was[i]!))))
      was = now
    }
  }
  /** What `move` does as one stops or sets off at different moments of it (null: without a move, for as long). */
  const halfway = (a: Actor, move: string | null, lasts: string, ground: boolean) => {
    const seen = new Map<string, number>()
    for (const [before, after] of [
      [0, PACE],
      [PACE, 0],
    ] as const)
      for (const at of [0.1, 0.35, 0.6, 0.9]) {
        go(a, before, 60, undefined, ground)
        const [frames, turn] = [framesOf(a, lasts), Math.round(framesOf(a, lasts) * at)]
        const each = watch(a, seen)
        if (move) a.anim.once(move)
        go(a, before, turn, each, ground)
        go(a, after, frames - turn + 30, each, ground)
      }
    return seen
  }

  it('goes on waving when it stops or sets off halfway', async () => {
    for (const ground of [false, true])
      for (const move of UPPERS) {
        const a = await bublik()
        const [own, alone, standing] = [halfway(a, move, move, ground), halfway(await bublik(), null, move, ground), new Map<string, number>()]
        go(a, 0, 60, undefined, ground)
        const each = watch(a, standing)
        a.anim.once(move)
        go(a, 0, framesOf(a, move) + 20, each, ground)
        // (the feet looking for the ground turn a knee as far as they have to: no further than in the walk's worst frame)
        const knees = Math.max(...['shinL', 'shinR', 'footL', 'footR'].map((n) => alone.get(n)!))
        for (const [bone, by] of own) {
          const leg = ground && /^(thigh|shin|foot)[LR]$/.test(bone)
          expect(by, `${move}: ${bone}`).toBeLessThan(leg ? knees * 1.1 : Math.max(MOST, alone.get(bone)! + 1, standing.get(bone)! + 1))
        }
      }
  })

  it('…the hand stays up and the legs are on their way at once', async () => {
    const a = await bublik()
    go(a, 0, 60, undefined, false)
    a.anim.once('wave')
    go(a, 0, 26, undefined, false)
    let low = raised(a)
    const seen: Quaternion[] = []
    // (by the clips alone: feet that keep to the ground pull at the legs of one who stands, too)
    const each = () => {
      low = Math.min(low, raised(a))
      seen.push(a.bone('thighL').quaternion.clone())
    }
    go(a, PACE, 24, each, false)
    expect(low).toBeGreaterThan(0)
    expect(swing(seen)).toBeGreaterThan(15)
  })

  it('waves once more from where the hand is, and leaves the wave for another gesture', async () => {
    const a = await bublik()
    const seen = new Map<string, number>()
    for (const next of ['wave', 'sad']) {
      go(a, PACE, 90)
      a.anim.once('wave')
      go(a, PACE, 30)
      expect(raised(a)).toBeGreaterThan(0)
      const each = watch(a, seen)
      a.anim.once(next)
      go(a, PACE, 60, each)
    }
    // (the wave by itself: 12.9)
    for (const bone of ['spine001', 'spine005', 'upper_armR', 'forearmR', 'upper_armL', 'handR']) expect(seen.get(bone), bone).toBeLessThan(MOST + 2)
  })

  it('stands and waves as before', async () => {
    const [now, before] = [await bublik(), await whole()]
    for (const move of UPPERS) {
      for (const a of [now, before]) {
        go(a, 0, 60)
        a.anim.once(move)
      }
      for (let i = framesOf(now, move); i > 0; i--) {
        for (const a of [now, before]) go(a, 0, 1)
        const was = pose(before)
        for (const [k, q] of pose(now).entries()) expect(deg(q, was[k]!), `${move}: ${now.bones[k]!.name}`).toBeLessThan(0.5)
      }
    }
  })

  it('chops with the whole body', async () => {
    const [going, standing] = [await bublik(), await bublik()]
    go(going, PACE, 90, undefined, false)
    go(standing, 0, 90, undefined, false)
    for (const a of [going, standing]) a.anim.once('chop')
    go(going, PACE, 22, undefined, false)
    go(standing, 0, 22, undefined, false)
    for (const bone of ['thighL', 'thighR', 'shinL', 'shinR']) expect(deg(going.bone(bone).quaternion, standing.bone(bone).quaternion), bone).toBeLessThan(0.5)
  })

  it('a wave from a seat taken out of a walk leaves the seat alone', async () => {
    const [now, before] = [await bublik(), await whole()]
    for (const a of [now, before]) {
      go(a, PACE, 60)
      a.anim.loop('seated')
      a.play(1)
      a.anim.once('wave')
    }
    for (let i = 0; i < 50; i++) {
      for (const a of [now, before]) a.play(DT)
      const was = pose(before)
      for (const [k, q] of pose(now).entries()) expect(deg(q, was[k]!), now.bones[k]!.name).toBeLessThan(0.5)
    }
  })
})
