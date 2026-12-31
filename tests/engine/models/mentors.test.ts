/** Those who teach a trade, posed as the game poses them: both hands work in front of the body, what they wear stays in its place. */
import { Group, Matrix4, Vector3 } from 'three'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { cast, deepIn, handInBody, handOf, headOf, MENTORS, type Actor } from '../../helpers/cast'

vi.setConfig({ testTimeout: 180_000 })
afterAll(() => void vi.unstubAllGlobals())

/** Everyone from both files, and at several moments of standing idle: what comes next starts from there. */
async function stages(ids: readonly string[]): Promise<[string, Actor][]> {
  const list: [string, Actor][] = []
  for (const light of [false, true])
    for (const seed of [1, 2, 3]) for (const a of await cast(ids, light, seed)) list.push([`${a.id}, ${light ? 'light' : 'full'}, ${seed}`, a])
  return list
}

describe('the hands of a mentor', () => {
  /** Deepest a hand may go into the head and the trunk (blocks), as with everyone else (`clipping.test.ts`). */
  const [HEAD, TRUNK] = [0.055, 0.065]

  it('is asked of those who are there', () => expect(MENTORS.length).toBeGreaterThan(0))

  it.each(MENTORS)('pass the head and the body in talk and at work, standing and walking: %s', async (id) => {
    for (const [who, a] of await stages([id])) {
      const look = (what: string, seconds: number) => {
        for (let t = 0; t < seconds; t += 0.05) {
          a.play(0.05)
          for (const side of ['R', 'L'] as const) {
            const said = `${who}: ${what}, hand ${side} at ${t.toFixed(2)}`
            expect(deepIn(headOf(a), handOf(a, side)), said).toBeLessThan(HEAD)
            expect(handInBody(a, side), said).toBeLessThan(TRUNK)
          }
        }
      }
      a.anim.gait(0)
      a.play(0.6)
      for (const move of ['nod', 'wave', 'cheer', 'clap', 'point']) {
        a.anim.once(move)
        look(move, a.anim.seconds(move)! + 0.2)
      }
      a.anim.grab(true)
      look('both hands forward', 0.8)
      a.anim.grab(false)
      a.anim.gait(1, 2.4)
      look('walk', 1.1)
    }
  })

  it('close round a thing', async () => {
    for (const [who, a] of await stages(MENTORS)) {
      const hand = a.bone('handR')
      const socket = a.bone('armR')
      const over = () => {
        const at = hand.worldToLocal(new Vector3(0, -3.4, 0.4).applyMatrix4(socket.matrixWorld))
        return Math.max(...a.points((b) => b === 'tipsR').map((p) => at.x - hand.worldToLocal(p).x)) * hand.getWorldScale(new Vector3()).x
      }
      a.anim.gait(0)
      a.play(0.6)
      const open = over()
      socket.add(new Group())
      a.play(0.6)
      expect(over(), who).toBeGreaterThan(Math.max(0.02, open + 0.015))
    }
  })
})

describe("Iya's belt", () => {
  /** How far the trousers under it may be from where it carries them (blocks): the tail behind swings them by 0.005, the legs moved them by 0.12. */
  const OFF = 0.01

  it('is not cut through by the trousers as she works and walks', async () => {
    for (const [who, a] of await stages(['workshops:iya'])) {
      const { position } = a.skin.geometry.attributes
      const rest = Array.from({ length: position!.count }, (_, i) => new Vector3().fromBufferAttribute(position!, i))
      const belt = rest.flatMap(({ x, y, z }, n) => (Math.abs(x) < 0.34 && y > 0.61 && y < 0.73 && z > -0.29 && z < 0.32 ? [n] : []))
      expect(belt.length, who).toBeGreaterThan(50)
      const { skeleton } = a.skin
      const hips = skeleton.bones.findIndex((b) => b.name === 'spine')
      const [onHips, p] = [new Matrix4(), new Vector3()]
      const off = (seconds: number) => {
        let most = 0
        for (let t = 0; t < seconds; t += 0.05) {
          a.play(0.05)
          onHips.multiplyMatrices(skeleton.bones[hips]!.matrixWorld, skeleton.boneInverses[hips]!).invert()
          for (const n of belt) most = Math.max(most, a.skin.localToWorld(a.skin.getVertexPosition(n, p)).applyMatrix4(onHips).distanceTo(rest[n]!))
        }
        return most
      }
      a.anim.gait(0)
      a.play(0.6)
      a.anim.once('pickup')
      expect.soft(off(0.8), `${who}: bent`).toBeLessThan(OFF)
      a.anim.gait(1, 2.4)
      expect.soft(off(1.1), `${who}: walking`).toBeLessThan(OFF)
    }
  })
})

describe("Lukyan's tail", () => {
  /**
   * How far under the ground it may be (blocks), and how near the legs and the boots come to it. A part held over the
   * ground is shortened on the way (softMotion.ts), so the flat end still dips by 0.076 in a step; not held it is 0.14 deep.
   */
  const [UNDER, NEAR] = [0.085, 0.01]

  it('reaches the ground and does not go into it, nor do the legs go through it', async () => {
    for (const [who, a] of await stages(['workshops:lukyan'])) {
      const { position } = a.skin.geometry.attributes
      const at: Vector3[] = []
      const [tail, legs]: [number[], number[]] = [[], []]
      for (let i = 0; i < position!.count; i++) {
        const p = new Vector3().fromBufferAttribute(position!, i)
        at.push(p)
        // (past its root; the seat of the trousers is in front of -0.1)
        if (p.z < -0.2) tail.push(i)
        else if (p.y < 0.35 && p.z < 0.15) legs.push(i)
      }
      expect(tail.length, who).toBeGreaterThan(30)
      const look = (what: string, seconds: number) => {
        let [low, near] = [Infinity, Infinity]
        for (let t = 0; t < seconds; t += 0.05) {
          a.play(0.05)
          const now = (i: number) => a.skin.localToWorld(a.skin.getVertexPosition(i, at[i]!))
          for (const i of tail) low = Math.min(low, now(i).y)
          for (const i of legs) {
            now(i)
            for (const k of tail) near = Math.min(near, at[i]!.distanceTo(at[k]!))
          }
        }
        expect.soft(low, `${who}: ${what}, over the ground`).toBeGreaterThan(-UNDER)
        expect.soft(low, `${who}: ${what}, over the ground`).toBeLessThan(0.1)
        expect.soft(near, `${who}: ${what}, from the legs`).toBeGreaterThan(NEAR)
      }
      a.anim.gait(0)
      a.play(0.6)
      look('stands', 1.5)
      a.anim.once('pickup')
      look('pickup', 0.8)
      a.anim.gait(1, 2.4)
      look('walks', 1.1)
      a.anim.gait(1.8, 5)
      look('runs', 1.1)
    }
  })
})
