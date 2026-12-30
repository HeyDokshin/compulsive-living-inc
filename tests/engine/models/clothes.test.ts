/** Clothes at the joints of a character fitted by `tools/models/rig_fit.py`: a leg stays in its boot, a pattern under the arm is not torn. */
import { Matrix4, Vector3 } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { cast, type Actor } from '../../helpers/cast'

/** Pip from both her files: stiff boots up to 0.18, a white stripe right under the sleeves (the numbers are those of her files). */
let pips: [string, Actor][] = []
beforeAll(async () => {
  pips = [
    ['full', (await cast(['events:pip']))[0]!],
    ['light', (await cast(['events:pip'], true))[0]!],
  ]
}, 60_000)
afterAll(() => void vi.unstubAllGlobals())

/** Where the skin's corners are in the file. */
const atRest = (a: Actor) => {
  const { position } = a.skin.geometry.attributes
  return Array.from({ length: position!.count }, (_, i) => new Vector3().fromBufferAttribute(position!, i))
}

describe('a trouser leg in a boot', () => {
  /** How far the leg just above the cuff may be from where it is in a boot that stands still (0.085 now; about an ankle at the sole it was 0.17–0.21). */
  const OFF = 0.11

  it('stays in it when the heel goes up, walking and running', () => {
    for (const [file, a] of pips) {
      const rest = atRest(a)
      const { skeleton } = a.skin
      const feet = ([-1, 1] as const).map((side) => {
        const i = skeleton.bones.findIndex((b) => b.name === (side > 0 ? 'footL' : 'footR'))
        const leg = rest.flatMap((p, n) => (p.x * side > 0 && p.y > 0.2 && p.y < 0.235 ? [n] : []))
        expect(leg.length, `${file}: corners above the cuff`).toBeGreaterThan(5)
        return { bone: skeleton.bones[i]!, inverse: skeleton.boneInverses[i]!, leg }
      })
      const inBoot = new Matrix4()
      const p = new Vector3()
      for (const [pace, ground] of [
        [1, 2.4],
        [1.375, 3.3],
      ] as const) {
        a.anim.gait(pace, ground)
        a.play(0.6)
        let off = 0
        for (let t = 0; t < 24; t++) {
          a.play(0.05)
          for (const { bone, inverse, leg } of feet) {
            inBoot.multiplyMatrices(bone.matrixWorld, inverse).invert()
            for (const n of leg) off = Math.max(off, a.skin.localToWorld(a.skin.getVertexPosition(n, p)).applyMatrix4(inBoot).distanceTo(rest[n]!))
          }
        }
        expect(off, `${file} at ${pace}`).toBeLessThan(OFF)
      }
    }
  })
})

describe('the side of the body under a sleeve', () => {
  /** How much longer an edge of the skin may get there, standing and in a move that raises the arms. */
  const STANDING = 0.03
  const MOVING = 0.06

  it('stays with the body: the stripe is not pulled up by the arm', () => {
    for (const [file, a] of pips) {
      const rest = atRest(a)
      const index = a.skin.geometry.index!
      const side = (n: number) => Math.abs(rest[n]!.x) > 0.18 && Math.abs(rest[n]!.x) < 0.36 && rest[n]!.y > 0.6 && rest[n]!.y < 0.78
      const edges: [number, number, number][] = []
      for (let i = 0; i < index.count; i++) {
        const [m, n] = [index.getX(i), index.getX(i % 3 === 2 ? i - 2 : i + 1)]
        if (side(m) && side(n)) edges.push([m, n, rest[m]!.distanceTo(rest[n]!)])
      }
      expect(edges.length, file).toBeGreaterThan(50)
      const [p, q] = [new Vector3(), new Vector3()]
      const longer = () => Math.max(...edges.map(([m, n, was]) => a.skin.getVertexPosition(m, p).distanceTo(a.skin.getVertexPosition(n, q)) - was))
      a.anim.gait(0)
      a.play(1)
      expect(longer(), `${file} standing`).toBeLessThan(STANDING)
      for (const move of ['clap', 'wave', 'cheer'] as const) {
        a.anim.once(move)
        let most = 0
        for (let t = 0; t < a.anim.seconds(move)!; t += 0.1) {
          a.play(0.1)
          most = Math.max(most, longer())
        }
        expect(most, `${file} ${move}`).toBeLessThan(MOVING)
        a.play(1)
      }
    }
  })
})
