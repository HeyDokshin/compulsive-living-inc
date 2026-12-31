/** Those who teach a trade, posed as the game poses them: both hands work in front of the body, what they wear stays in its place. */
import { Group, Matrix4, Vector3 } from 'three'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { cast, deepInHead, handInBody, handOf, MENTORS, type Actor } from '../../helpers/cast'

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
  /** Deepest a hand may go into the head and into the trunk (as with everyone else, `clipping.test.ts`; blocks)… */
  const [HEAD, TRUNK] = [0.03, 0.065]
  /** …but for these: Iya's skirts stand out so far that she brushes them on the way down from a clap. */
  const BRUSHED: Record<string, number> = { 'workshops:iya clap': 0.09 }

  it('is asked of those who are there', () => expect(MENTORS.length).toBeGreaterThan(0))

  it.each(MENTORS)('pass the head and the body in talk and at work, standing and walking: %s', async (id) => {
    for (const [who, a] of await stages([id])) {
      const look = (what: string, seconds: number) => {
        for (let t = 0; t < seconds; t += 0.05) {
          a.play(0.05)
          for (const side of ['R', 'L'] as const) {
            const said = `${who}: ${what}, hand ${side} at ${t.toFixed(2)}`
            expect(deepInHead(a, handOf(a, side)), said).toBeLessThan(HEAD)
            expect(handInBody(a, side), said).toBeLessThan(BRUSHED[`${id} ${what}`] ?? TRUNK)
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

/** The corners of the model that lie, as it was made, in a place on it. */
function cornersIn(a: Actor, inside: (at: Vector3) => boolean): [number, Vector3][] {
  const { position } = a.skin.geometry.attributes
  const all = Array.from({ length: position!.count }, (_, i): [number, Vector3] => [i, new Vector3().fromBufferAttribute(position!, i)])
  return all.filter(([, at]) => inside(at))
}

/** How far these corners get from where one bone alone would carry them (blocks), over so many seconds. */
function strays(a: Actor, name: string, corners: [number, Vector3][], seconds: number): number {
  const { skeleton } = a.skin
  const bone = skeleton.bones.findIndex((b) => b.name === name)
  const [onBone, p] = [new Matrix4(), new Vector3()]
  let most = 0
  for (let t = 0; t < seconds; t += 0.05) {
    a.play(0.05)
    onBone.multiplyMatrices(skeleton.bones[bone]!.matrixWorld, skeleton.boneInverses[bone]!).invert()
    for (const [n, rest] of corners) most = Math.max(most, a.skin.localToWorld(a.skin.getVertexPosition(n, p)).applyMatrix4(onBone).distanceTo(rest))
  }
  return most
}

describe("Iya's belt", () => {
  /** How far the trousers under it may be from where it carries them (blocks): the tail behind swings them by 0.005, the legs moved them by 0.12. */
  const OFF = 0.01

  it('is not cut through by the trousers as she works and walks', async () => {
    for (const [who, a] of await stages(['workshops:iya'])) {
      const belt = cornersIn(a, ({ x, y, z }) => Math.abs(x) < 0.34 && y > 0.61 && y < 0.73 && z > -0.29 && z < 0.32)
      expect(belt.length, who).toBeGreaterThan(50)
      a.anim.gait(0)
      a.play(0.6)
      a.anim.once('pickup')
      expect.soft(strays(a, 'spine', belt, 0.8), `${who}: bent`).toBeLessThan(OFF)
      a.anim.gait(1, 2.4)
      expect.soft(strays(a, 'spine', belt, 1.1), `${who}: walking`).toBeLessThan(OFF)
    }
  })
})

describe("Lukyan's chest pocket", () => {
  /** How far it may be from where the chest carries it (blocks). */
  const OFF = 0.01

  it('is not folded in the middle as he weaves, walks and runs', async () => {
    for (const [who, a] of await stages(['workshops:lukyan'])) {
      // (it stands out of the bib, whose cloth is behind 0.5)
      const pocket = cornersIn(a, ({ x, y, z }) => Math.abs(x) < 0.17 && y > 0.72 && y < 0.93 && z > 0.5)
      expect(pocket.length, who).toBeGreaterThan(20)
      a.anim.gait(0)
      a.play(0.6)
      a.anim.grab(true)
      expect.soft(strays(a, 'spine003', pocket, 0.8), `${who}: both hands forward`).toBeLessThan(OFF)
      a.anim.grab(false)
      a.anim.gait(1, 2.4)
      expect.soft(strays(a, 'spine003', pocket, 1.1), `${who}: walking`).toBeLessThan(OFF)
      a.anim.gait(1.8, 5)
      expect.soft(strays(a, 'spine003', pocket, 1.1), `${who}: running`).toBeLessThan(OFF)
    }
  })
})

describe("Lukyan's tail", () => {
  /**
   * How far under the ground it may be (blocks), and how near the legs and the boots come to it. A part held over the
   * ground is shortened on the way (softMotion.ts), so the flat end still dips a little in a step.
   */
  const [UNDER, NEAR] = [0.01, 0.01]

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
