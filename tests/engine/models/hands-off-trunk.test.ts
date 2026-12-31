/** Gestures made for one body do not sink the hands of another into its trunk (`trunkroom.ts`): measured by the skin itself. */
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import type * as Trunkroom from '../../../src/engine/models/trunkroom'
import { cast, EVERYONE, type Actor } from '../../helpers/cast'
import { handsInTrunk } from '../../helpers/trunk'

const fit = vi.hoisted(() => ({ on: true }))
vi.mock('../../../src/engine/models/trunkroom', async (original) => {
  const real = await original<typeof Trunkroom>()
  return { ...real, trunkroomOf: (...of: Parameters<typeof real.trunkroomOf>) => (fit.on ? real.trunkroomOf(...of) : null) }
})

/** Those whose hands sank deepest as the clap is made (.07 to .1). */
const DEEPEST = ['events:pip', 'shop:tosha', 'villagers:khlyastik', 'villagers:kolyuchka'] as const
/** One limit for everybody, in blocks: a palm's thickness is .06 to .1. */
const DEEP = 0.05
const GESTURES = ['clap', 'sad', 'shiver', 'warm', 'wave', 'cheer', 'nod', 'yawn', 'scratch', 'wipe'] as const
const STEP = 0.1

let fitted: Actor[] = []
let made: Actor[] = []
beforeAll(async () => {
  fitted = [...(await cast(EVERYONE, true)), ...(await cast(DEEPEST, false))]
  fit.on = false
  made = await cast(DEEPEST, false)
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
  for (const a of fitted) expect(deepest(a, move, move === 'clap' ? STEP / 2 : STEP), `${a.id}: ${move}`).toBeLessThan(DEEP)
})

it('is asked of a measure that sees them in it as the clap is made', () => {
  for (const a of made) expect(deepest(a, 'clap', STEP / 2), a.id).toBeGreaterThan(DEEP)
})
