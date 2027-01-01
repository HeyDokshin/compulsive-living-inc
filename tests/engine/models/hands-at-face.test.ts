/** Moves with the hands at the head, fitted to it (`headroom.ts`): kept out of it (`hands-off-head.test.ts`), they still do what the move is for. */
import { Vector3 } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { cast, deepInHead, EVERYONE, handOf, headOf, mixed, type Actor } from '../../helpers/cast'

/**
 * How far apart the middles of the hands are at most as they are breathed on or rubbed (blocks). Told in blocks and not against the
 * move as it is made: with a stand-in for `headroom.ts` that would depend on which file of tests came first, as they share their modules.
 */
const APART = 0.48
/** …and of those whose shoulders are so far apart that they hold them so whatever their face. */
const BROAD: Record<string, number> = { 'onboarding:osya': 0.56, 'villagers:kolyuchka': 0.56 }

let actors: Actor[] = []
beforeAll(async () => {
  actors = await cast(EVERYONE, true)
}, 60_000)
afterAll(() => void vi.unstubAllGlobals())
vi.setConfig({ testTimeout: 120_000 })

const STEP = 0.1
/** What `measure` gives in the middle of a move, moment by moment. */
function during(a: Actor, move: string, measure: () => number): number[] {
  a.anim.gait(0)
  a.play(0.5)
  a.anim.once(move)
  const seconds = a.anim.seconds(move)!
  a.play(seconds * 0.3)
  const out: number[] = []
  for (let t = seconds * 0.3; t < seconds * 0.65; t += STEP) {
    out.push(measure())
    a.play(STEP)
  }
  return out
}

const middle = (points: readonly Vector3[]) => points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length)
const mean = (list: readonly number[]) => list.reduce((sum, v) => sum + v, 0) / list.length

it('hands that are breathed on or rubbed are near each other before a wide face, too', () => {
  for (const move of ['warm', 'shiver'])
    for (const a of actors) {
      const apart = mean(during(a, move, () => middle(handOf(a, 'R')).distanceTo(middle(handOf(a, 'L')))))
      // (each to its own side of the face they were up to .69 apart)
      expect(apart, `${a.id}: ${move}`).toBeLessThan(BROAD[a.id] ?? APART)
    }
})

it('a hand that scratches, wipes or shades the eyes does it at the head, not in the air beside it', () => {
  for (const move of ['scratch', 'wipe', 'skyward'])
    for (const a of actors) {
      const gaps = during(a, move, () => {
        const head = headOf(a)
        let gap = Infinity
        for (const p of handOf(a, 'R')) for (const q of head) gap = Math.min(gap, p.distanceTo(q))
        return gap
      })
      expect(Math.min(...gaps), `${a.id}: ${move}`).toBeLessThan(0.1)
    }
})

describe('under the head of another', () => {
  /** Heads much wider or much narrower than the body's own, people's and animals'. */
  const PAIRS = [
    ['player:boy', 'player:curly'],
    ['player:curly', 'player:sailor'],
    ['player:professor', 'player:maggie'],
    ['villagers:klyaksa', 'villagers:bublik'],
    ['villagers:klever', 'villagers:gvozdik'],
    ['villagers:iriska', 'villagers:ponchik'],
    ['villagers:gvozdik', 'villagers:klever'],
    ['villagers:ponchik', 'villagers:zefirka'],
  ] as const
  const MOVES = ['wave', 'cheer', 'clap', 'scratch', 'wipe', 'skyward', 'warm', 'shiver']

  it.each([true, false])('hands go to that head and not into it (light file: %s)', async (light) => {
    const found: [string, number][] = []
    for (const a of await cast(
      PAIRS.map(([body, head]) => mixed(body, head)),
      light,
    )) {
      for (const move of MOVES) {
        a.anim.gait(0)
        a.play(0.5)
        expect(a.anim.once(move), move).toBe(true)
        for (let t = 0; t < a.anim.seconds(move)!; t += STEP) {
          a.play(STEP)
          found.push([`${a.id}: ${move} at ${t.toFixed(1)}`, deepInHead(a, [...handOf(a, 'R'), ...handOf(a, 'L')])])
        }
      }
      const gaps = during(a, 'scratch', () => {
        const head = headOf(a)
        return Math.min(...handOf(a, 'R').map((p) => Math.min(...head.map((q) => p.distanceTo(q)))))
      })
      expect(Math.min(...gaps), `${a.id}: scratch`).toBeLessThan(0.1)
    }
    const [who, deep] = found.sort((x, y) => y[1] - x[1])[0]!
    expect(deep, who).toBeLessThan(0.03)
  })
})
