/** Gestures made for one body do not sink the hands of another into its trunk (`trunkroom.ts`): measured by the skin itself. */
import { Vector3, type Quaternion } from 'three'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { cast, EVERYONE, type Actor } from '../../helpers/cast'
import { repoJson5 } from '../../helpers/content'
import { handsInTrunk } from '../../helpers/trunk'

/** Those whose hands sank deepest as the clap is made (.07 to .1). */
const DEEPEST = ['events:pip', 'shop:tosha', 'villagers:khlyastik', 'villagers:kolyuchka'] as const
/** One limit for everybody, in blocks: a palm's thickness is .06 to .1. */
const DEEP = 0.05
const GESTURES = ['clap', 'sad', 'shiver', 'warm', 'wave', 'cheer', 'nod', 'yawn', 'scratch', 'wipe'] as const
const STEP = 0.1
const FRAME = 1 / 60
/** The most a hand turns in a frame (degrees): short arms swing it out of the way as a clap ends, and an arm that lost its way turned it right over. */
const SPIN = 30

let actors: Actor[] = []
beforeAll(async () => {
  actors = [...(await cast(EVERYONE, true)), ...(await cast(DEEPEST, false))]
}, 120_000)
afterAll(() => void vi.unstubAllGlobals())
vi.setConfig({ testTimeout: 240_000 })

/** How deep the hands get, from the first moment of `move` to the last. */
function deepest(a: Actor, move: string, step = STEP): number {
  a.anim.gait(0)
  a.play(0.6)
  a.anim.once(move)
  let deep = 0
  for (let t = 0; t < a.anim.seconds(move)! + 0.2; t += step) {
    a.play(step)
    deep = Math.max(deep, handsInTrunk(a))
  }
  return deep
}

it.each(GESTURES)('keep the hands off the body, whoever makes them: %s', (move) => {
  for (const a of actors) expect(deepest(a, move, move === 'clap' ? STEP / 2 : STEP), `${a.id}: ${move}`).toBeLessThan(DEEP)
})

it('keep them off it in every frame of a clap, and turn no wrist right over', () => {
  for (const a of actors.filter(({ id }) => DEEPEST.some((one) => one === id))) {
    a.anim.gait(0)
    a.play(0.6)
    a.anim.once('clap')
    const hands = ['handR', 'handL'].map((name) => a.bone(name))
    let was: Quaternion[] | null = null
    for (let t = 0; t < a.anim.seconds('clap')! + 0.2; t += FRAME) {
      a.play(FRAME)
      const said = `${a.id} at ${t.toFixed(2)}`
      expect(handsInTrunk(a), said).toBeLessThan(DEEP)
      const now = hands.map((h) => h.quaternion.clone())
      now.forEach((q, i) => was && expect((q.angleTo(was[i]!) * 180) / Math.PI, said).toBeLessThan(SPIN))
      was = now
    }
  }
})

it('leave a move with something in the hands as it is made: the net comes down before a round body as before a thin one', () => {
  const pip = actors.find((a) => a.id === 'events:pip')!
  pip.anim.gait(0)
  pip.play(1)
  pip.anim.once('swing')
  pip.play(0.3)
  const hand = pip.bone('handR').quaternion
  const was = hand.clone()
  // (kept off the body the wrist turned by 9 degrees more)
  for (let i = 0; i < 12; i++, pip.play(0.025)) expect((hand.angleTo(was) * 180) / Math.PI).toBeLessThan(4)
  const { moves } = repoJson5<{ id: string; skinned: { moves: Record<string, { tool?: boolean }> } }[]>('content/player/models.json5').find(
    (m) => m.id === 'player:boy',
  )!.skinned
  expect(Object.keys(moves).filter((name) => moves[name]!.tool)).toEqual(['chop', 'dig', 'pickup', 'water', 'swing', 'draw', 'rowing', 'row'])
})

// (no stand-in for `trunkroom.ts`: the files of tests share their modules, and it would be there for some orders of them only)
it('is asked of a measure that sees a hand in anyone', () => {
  for (const a of actors) {
    a.anim.gait(0)
    a.play(0.6)
    const hand = a.bone('handR')
    const was = hand.position.clone()
    const trunk = a.points((b) => /^spine(00[123])?$/.test(b))
    const middle = trunk.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(trunk.length)
    const out = handsInTrunk(a)
    hand.position.copy(hand.parent!.worldToLocal(middle))
    a.view.updateMatrixWorld(true)
    const sunk = handsInTrunk(a)
    hand.position.copy(was)
    a.view.updateMatrixWorld(true)
    expect(out, a.id).toBeLessThan(DEEP)
    expect(sunk, a.id).toBeGreaterThan(DEEP)
  }
})
