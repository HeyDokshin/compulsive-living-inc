/** A skinned character's file made ready: its root bone, borrowed clips, the hand that holds things. */
import { AnimationClip, Bone, Group, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three'
import { describe, expect, it } from 'vitest'
import { addHandSocket } from '../../../src/engine/models/hands'
import { borrowClips, goodStride, handTurn, measureSteps, rootBone } from '../../../src/engine/models/skinnedTemplate'
import type { Template } from '../../../src/engine/models/skinnedTypes'

/** A body: hips (at `height`) → spine → right hand. */
function body(height: number, names = { hips: 'hips', hand: 'handR' }) {
  const scene = new Group()
  const hips = new Bone()
  hips.name = names.hips
  hips.position.y = height
  const spine = new Bone()
  spine.name = 'spine'
  const hand = new Bone()
  hand.name = names.hand
  scene.add(hips)
  hips.add(spine)
  spine.add(hand)
  return { scene, hips, spine, hand }
}
const template = (scene: Group, more: Partial<Template> = {}): Template =>
  ({ scene, scale: 1, clips: new Map(), roles: {}, hits: {}, grip: new Quaternion(), ...more }) as Template

describe('the root bone', () => {
  it('is the topmost bone, not the ones under it', () => {
    const { scene, hips } = body(1)
    expect(rootBone(scene)).toBe(hips)
  })

  it('is missing in a file without a skeleton', () => {
    expect(rootBone(new Group())).toBeNull()
  })
})

describe("another character's clips", () => {
  const from = body(2)
  const turns = new QuaternionKeyframeTrack('spine.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])
  const walk = new VectorKeyframeTrack('hips.position', [0, 1], [0, 2, 0, 0, 2.2, 0])
  const scale = new VectorKeyframeTrack('spine.scale', [0, 1], [1, 1, 1, 1, 1, 1])
  const lender = template(from.scene, { clips: new Map([['walk', new AnimationClip('walk', 1, [turns, walk, scale])]]) })

  it('keep the turns of the bones and move the root by this body\u2019s own measure', () => {
    const mine = body(1, { hips: 'pelvis', hand: 'handR' })
    const clip = borrowClips(lender, mine.hips).get('walk')!
    expect(clip.duration).toBe(1)
    expect(clip.tracks.map((t) => t.name)).toEqual(['spine.quaternion', 'pelvis.position'])
    expect(clip.tracks[0]).toBe(turns)
    // half as tall: the hips bob half as much, about their own height
    const y = Array.from(clip.tracks[1]!.values).filter((_, i) => i % 3 === 1)
    expect(y[0]).toBeCloseTo(1)
    expect(y[1]).toBeCloseTo(1.1)
  })

  it('are only turns for a body without a root bone', () => {
    const clip = borrowClips(lender, null).get('walk')!
    expect(clip.tracks.map((t) => t.name)).toEqual(['spine.quaternion'])
  })
})

describe('the hand that holds things', () => {
  it('is turned back upright, whatever the arm above it does', () => {
    const { scene, spine, hand } = body(1)
    spine.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), 0.7)
    hand.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), -0.4)
    const over = [{ bone: 'spine', turn: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.3) }]
    const grip = handTurn(scene, new Map(), over)
    scene.updateMatrixWorld(true)
    // the hand's turn in the world with the overlay on, then the grip: none left
    const world = new Quaternion().copy(spine.quaternion).multiply(over[0]!.turn)
    world.multiply(hand.quaternion).multiply(grip)
    expect(Math.abs(world.w)).toBeCloseTo(1, 5)
  })

  it('gets a part named armR for held things, in rig voxels whatever the file\u2019s scale', () => {
    const { scene, hand } = body(1, { hips: 'hips', hand: 'mixamorigRightHand' })
    addHandSocket(scene, template(scene, { scale: 4 }))
    const arm = scene.getObjectByName('armR')!
    expect(arm).toBeDefined()
    let under = false
    arm.traverseAncestors((o) => void (under ||= o === hand))
    expect(under).toBe(true)
    scene.updateMatrixWorld(true)
    expect(arm.getWorldScale(new Vector3()).x).toBeCloseTo(1 / 4 / 12)
  })

  it('is left alone on a body without a hand', () => {
    const scene = new Group()
    addHandSocket(scene, template(scene))
    expect(scene.getObjectByName('armR')).toBeUndefined()
  })
})

describe('a walk', () => {
  /** Two legs `long` under hips, swinging by turns, each foot lifted on its way forward. */
  const walker = (long: number, swing: number) => {
    const scene = new Group()
    const hips = new Bone()
    hips.position.y = long
    scene.add(hips)
    const times = Array.from({ length: 25 }, (_, i) => i / 24)
    const X = new Vector3(1, 0, 0)
    const tracks = [0, 0.5].flatMap((later, k) => {
      const [thigh, shin, foot] = [`thigh${'LR'[k]}`, `shin${'LR'[k]}`, `foot${'LR'[k]}`].map((name) => Object.assign(new Bone(), { name }))
      hips.add(thigh!.add(shin!.add(foot!)))
      shin!.position.y = foot!.position.y = -long / 2
      const turns = (name: string, of: (t: number) => number) =>
        new QuaternionKeyframeTrack(
          `${name}.quaternion`,
          times,
          times.flatMap((t) => new Quaternion().setFromAxisAngle(X, of((t + later) % 1)).toArray()),
        )
      return [turns(thigh!.name, (t) => -swing * Math.cos(t * 2 * Math.PI)), turns(shin!.name, (t) => (t < 0.5 ? 0 : Math.sin((t - 0.5) * 2 * Math.PI) * 0.8))]
    })
    return { scene, clip: new AnimationClip('walk', 1, tracks) }
  }
  const strideFor = (long: number, swing: number) => {
    const { scene, clip } = walker(long, swing)
    return measureSteps(scene, goodStride(scene, clip, undefined, 0, long), undefined, 0, 'walk').stride / long
  }

  it('goes as many leg lengths a loop whatever the legs and however far the clip swings them', () => {
    for (const [long, swing] of [
      [1, 0.35],
      [1, 0.6],
      [0.4, 0.45],
    ] as const)
      expect(strideFor(long, swing), `${long} ${swing}`).toBeCloseTo(3.2, 0)
  })

  it('is left alone when there is nothing to measure', () => {
    const { clip } = walker(1, 0.4)
    expect(goodStride(new Group(), clip, undefined, 0, 1)).toBe(clip)
  })
})
