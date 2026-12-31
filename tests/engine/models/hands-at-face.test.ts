/** Moves with the hands at the head, fitted to it (`headroom.ts`): kept out of it (`clipping.test.ts`), they still do what the move is for. */
import { Vector3 } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type * as Headroom from '../../../src/engine/models/headroom'
import { cast, deepInHead, EVERYONE, handOf, headOf, mixed, type Actor } from '../../helpers/cast'

const fit = vi.hoisted(() => ({ on: true }))
vi.mock('../../../src/engine/models/headroom', async (original) => {
  const real = await original<typeof Headroom>()
  return { ...real, headroomOf: (...of: Parameters<typeof real.headroomOf>) => (fit.on ? real.headroomOf(...of) : null) }
})

let fitted: Actor[] = []
/** The same with the moves as they are made, whatever the head. */
let made: Actor[] = []
beforeAll(async () => {
  fitted = await cast(EVERYONE, true)
  fit.on = false
  made = await cast(EVERYONE, true)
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

it('hands that are breathed on or rubbed are as near each other before a wide face as the move is made', () => {
  for (const move of ['warm', 'shiver'])
    fitted.forEach((a, i) => {
      const [now, asMade] = [a, made[i]!].map((o) => mean(during(o, move, () => middle(handOf(o, 'R')).distanceTo(middle(handOf(o, 'L'))))))
      // (parted to the sides of the face they were .3 further apart)
      expect(now! - asMade!, `${a.id}: ${move}, ${asMade!.toFixed(2)} as made`).toBeLessThan(0.12)
    })
})

it('a hand that scratches, wipes or shades the eyes does it at the head, not in the air beside it', () => {
  for (const move of ['scratch', 'wipe', 'skyward'])
    for (const a of fitted) {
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
    fit.on = true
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
